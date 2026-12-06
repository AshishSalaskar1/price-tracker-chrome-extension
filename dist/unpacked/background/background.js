importScripts('../lib/providers.js', '../lib/sites.js', '../lib/insights.js');

const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/(\d+)\s+(gb|tb|mb|mm|cm|inch|kg|ml|w|mah)\b/g, '$1$2')
    .match(/[a-z0-9]+/g) || [];

const ACCESSORY_RE = /\b(case|cases|cover|covers|back\s*cover|flip\s*cover|charger|cable|cord|protector|screen\s*guard|tempered|lens\s*protector|adapter|skin|strap|band|stand|holder|mount|pouch|sleeve|stylus\s*tip|ear\s*tips)\b/i;
const REFURB_RE = /\b(refurbished|renewed|unboxed|pre-owned|used|open\s*box|store\s*display|demo\s*unit)\b/i;
const BUNDLE_RE = /\b(with\s+apple\s*care|with\s+protect\+|combo\s+of|pack\s+of\s+[2-9])\b/i;
const SUBMODEL_TOKENS = ['pro', 'max', 'plus', 'ultra', 'air', 'mini', 'lite', 'fe', 'edge', 'neo', 'se', 'fold', 'flip'];

let creating = null;
function ensureOffscreen() {
  return (creating ??= (async () => {
    if (!(await chrome.offscreen.hasDocument())) {
      await chrome.offscreen.createDocument({
        url: 'offscreen/offscreen.html',
        reasons: ['DOM_PARSER'],
        justification: 'Fetch and parse shopping search results',
      });
    }
  })().finally(() => {
    creating = null;
  }));
}

async function callOffscreen(msg) {
  await ensureOffscreen();
  let res;
  for (let i = 0; i < 4; i++) {
    try {
      res = await chrome.runtime.sendMessage({ target: 'offscreen', ...msg });
      break;
    } catch (e) {
      if (i === 3 || !/Receiving end does not exist/i.test(String(e))) throw e;
      await new Promise((r) => setTimeout(r, 150));
    }
  }
  if (!res?.ok) throw new Error(res?.error || 'offscreen call failed');
  return res;
}

function makeLimiter(max) {
  let active = 0;
  const queue = [];
  return async (fn) => {
    if (active >= max) await new Promise((r) => queue.push(r));
    active++;
    try {
      return await fn();
    } finally {
      active--;
      queue.shift()?.();
    }
  };
}

const fetchLimit = makeLimiter(5);
const llmLimit = makeLimiter(4);

async function getLLM() {
  const { settings } = await chrome.storage.local.get('settings');
  if (!settings?.provider) return null;
  const cfg = settings[settings.provider];
  const p = PROVIDERS[settings.provider];
  if (!p || !cfg || p.fields.some((f) => f.key !== 'apiVersion' && !cfg[f.key])) return null;
  return (system, user) => llmLimit(() => p.chat(cfg, system, user));
}

function extractStorageTokens(text) {
  const m = String(text || '').toLowerCase().match(/\b(\d+)\s*(gb|tb)\b/g) || [];
  return m
    .map((x) => x.replace(/\s+/g, ''))
    .filter((x) => {
      const n = parseInt(x, 10);
      return x.endsWith('tb') || n >= 32;
    });
}

function scoreCandidate(targetTitle, candTitle, targetPrice, candPrice) {
  if (ACCESSORY_RE.test(candTitle) && !ACCESSORY_RE.test(targetTitle)) return 0;
  if (REFURB_RE.test(candTitle) && !REFURB_RE.test(targetTitle)) return 0;
  if (targetPrice && candPrice) {
    if (!ACCESSORY_RE.test(targetTitle) && targetPrice >= 3000 && candPrice < targetPrice * 0.3) return 0;
    if (candPrice > targetPrice * 3) return 0;
  }

  const ta = new Set(norm(targetTitle));
  const tb = new Set(norm(candTitle));

  // Sub-model guard (e.g. iPhone 17 vs 17 Pro / 17 Air / 17e; Pixel 9 vs 9a; S25 vs S25 Ultra / S25 FE)
  for (const sm of SUBMODEL_TOKENS) {
    if (ta.has(sm) !== tb.has(sm)) return 0.15;
  }
  const modelSuffixRe = /^\d+[aei]$/;
  const numLetterA = [...ta].filter((t) => modelSuffixRe.test(t));
  const numLetterB = [...tb].filter((t) => modelSuffixRe.test(t));
  if (numLetterA.join(',') !== numLetterB.join(',')) return 0.15;

  // Storage capacity guard (e.g. 256gb vs 128gb / 512gb)
  const sa = extractStorageTokens(targetTitle);
  const sb = extractStorageTokens(candTitle);
  if (sa.length && sb.length && !sa.some((x) => sb.includes(x))) return 0.2;

  const inter = [...ta].filter((t) => tb.has(t)).length;
  const overlap = inter / (Math.min(ta.size, tb.size) || 1);
  if (overlap < 0.45) return overlap * 0.4;
  const jac = inter / (ta.size + tb.size - inter || 1);
  const nums = [...ta].filter((t) => /\d/.test(t) && !/^[2345]g$|^\d+x$/.test(t));
  const numRecall = nums.length ? nums.filter((t) => tb.has(t)).length / nums.length : 1;
  const bundlePenalty = BUNDLE_RE.test(candTitle) && !BUNDLE_RE.test(targetTitle) ? 0.25 : 0;
  return Math.max(0, 0.35 * overlap + 0.2 * jac + 0.45 * numRecall - bundlePenalty);
}

function fallbackSpec(product) {
  const clean = product.title
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\|.*$/, ' ')
    .replace(/\b5g\b/gi, ' ');
  const storage = extractStorageTokens(product.title)[0] || '';
  const baseWords = norm(clean).slice(0, 5);
  if (storage && !baseWords.includes(storage)) baseWords.push(storage);
  const query = baseWords.join(' ') || norm(product.title).slice(0, 6).join(' ');
  const fallbackQuery = norm(clean).slice(0, 3).join(' ') || query;
  return {
    brand: product.brand || '',
    model: product.model || '',
    specs: storage ? [storage.toUpperCase()] : [],
    color: '',
    isAccessory: ACCESSORY_RE.test(product.title),
    query,
    fallbackQuery,
  };
}

async function buildSpec(product, llm) {
  const fb = fallbackSpec(product);
  if (!llm) return fb;
  try {
    const r = await llm(
      `Extract structured product identity for searching and matching across Indian e-commerce sites.
Reply as JSON:
{
  "brand": string,
  "model": string,
  "specs": string[],
  "color": string,
  "isAccessory": boolean,
  "query": string,
  "fallbackQuery": string
}
Rules:
- "model" must preserve exact model & sub-model suffix (e.g. "iPhone 17", "iPhone 17 Pro", "iPhone 17e", "Galaxy S25 Ultra").
- "specs" lists variant-defining specs only (e.g. ["256GB"], ["12GB RAM", "256GB"], ["44mm"], ["UK 9"], ["55 inch"]). Omit camera/chip/battery marketing specs.
- "query" MUST be 3-6 plain words: brand + exact model + primary variant spec (e.g. "Apple iPhone 17 256GB", "Samsung Galaxy S25 Ultra 256GB", "Sony WH-1000XM5"). Never include color, screen size, processor, camera MP, quotes, or punctuation.
- "fallbackQuery" is a broader 2-4 word brand + model query (e.g. "Apple iPhone 17").`,
      JSON.stringify({ title: product.title, brand: product.brand, model: product.model, price: product.price })
    );
    const cleanQ = (s) =>
      String(s || '')
        .replace(/[^\w\s.-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .split(' ')
        .slice(0, 7)
        .join(' ');
    return {
      brand: r.brand || fb.brand,
      model: r.model || fb.model,
      specs: Array.isArray(r.specs) ? r.specs : fb.specs,
      color: r.color || '',
      isAccessory: typeof r.isAccessory === 'boolean' ? r.isAccessory : fb.isAccessory,
      query: cleanQ(r.query) || fb.query,
      fallbackQuery: cleanQ(r.fallbackQuery) || fb.fallbackQuery,
    };
  } catch {
    return fb;
  }
}

async function searchSiteWithFallback(site, spec) {
  let res = await fetchLimit(() => callOffscreen({ type: 'search-site', siteId: site.id, query: spec.query }));
  let usedQuery = spec.query;
  if (!res.results.length && !res.blocked && spec.fallbackQuery && spec.fallbackQuery.toLowerCase() !== spec.query.toLowerCase()) {
    const res2 = await fetchLimit(() => callOffscreen({ type: 'search-site', siteId: site.id, query: spec.fallbackQuery }));
    if (res2.results.length) {
      res = res2;
      usedQuery = spec.fallbackQuery;
    }
  }
  return { searchUrl: site.searchUrl(usedQuery), ...res };
}

async function plan(product) {
  const llm = await getLLM();
  const spec = await buildSpec(product, llm);
  const host = new URL(product.url).hostname;
  const sites = SITES.filter((s) => !host.endsWith(s.host)).map((s) => ({
    id: s.id,
    name: s.name,
    searchUrl: s.searchUrl(spec.query),
  }));
  return { query: spec.query, spec, usedAI: !!llm, sites };
}

// Adds rating info to a matched listing by reading its product page (search results rarely include it).
async function withRating(r) {
  if (r.error || !r.url || r.rating) return r;
  try {
    const res = await fetchLimit(() => fetch(r.url, { credentials: 'include', signal: AbortSignal.timeout(10000) }));
    if (!res.ok) return r;
    const { product } = await callOffscreen({ type: 'parse-product', html: await res.text(), url: r.url });
    if (product.rating) return { ...r, rating: product.rating, ratingCount: product.ratingCount };
  } catch {}
  return r;
}

const compareSite = async (siteId, spec, product) => withRating(await compareSiteListing(siteId, spec, product));

async function compareSiteListing(siteId, spec, product) {
  const site = SITES.find((s) => s.id === siteId);
  const llm = await getLLM();
  const effectiveSpec = spec || fallbackSpec(product);
  const scraped = await searchSiteWithFallback(site, effectiveSpec);
  const base = { site: site.name, searchUrl: scraped.searchUrl };

  if (!scraped.results.length) {
    return {
      ...base,
      error: scraped.blocked ? `Blocked by site (HTTP ${scraped.status})` : 'No listings returned by site',
    };
  }

  // Pre-filter obvious accessories / extreme price outliers and rank top 15 candidates.
  const prefiltered = scraped.results
    .filter((r) => {
      if (!effectiveSpec.isAccessory && ACCESSORY_RE.test(r.title)) return false;
      if (REFURB_RE.test(r.title) && !REFURB_RE.test(product.title)) return false;
      if (product.price && !effectiveSpec.isAccessory && product.price >= 3000 && r.price < product.price * 0.28) return false;
      if (product.price && r.price > product.price * 3.2) return false;
      return true;
    })
    .map((r) => ({ ...r, score: scoreCandidate(product.title, r.title, product.price, r.price) }))
    .sort((a, b) => b.score - a.score || a.price - b.price)
    .slice(0, 15);

  if (!prefiltered.length) {
    return { ...base, error: `No matching product (${scraped.results.length} accessories/other items skipped)` };
  }

  if (llm) {
    try {
      const r = await llm(
        `You match e-commerce candidate listings against a target product.
Rules:
1. Brand and exact model/sub-model MUST match. Suffixes like Pro, Max, Plus, Ultra, Air, Mini, Lite, FE, Edge, Neo, SE, or letter suffixes like "17e" vs "17" are DIFFERENT models -> "none".
2. Variant-defining specs (storage like 128GB vs 256GB vs 512GB, RAM when specified, screen/apparel/shoe size, Wi-Fi vs Cellular) MUST match -> otherwise "none". Treat "256 GB" and "256GB" as identical.
3. Reject cases, covers, chargers, protectors, refurbished/renewed/demo units, and paid add-on bundles (e.g. "with AppleCare" / "with Protect+") -> "none".
4. Classify each candidate:
   - "exact": same product, same key specs, and same color (or color unspecified).
   - "variant": same product and same key specs, only color/finish differs.
   - "none": different model, different spec, bundle, or accessory.
Reply as JSON: {"matches":[{"index":number,"match":"exact"|"variant"|"none"}]}`,
        JSON.stringify({
          target: {
            title: product.title,
            brand: effectiveSpec.brand,
            model: effectiveSpec.model,
            specs: effectiveSpec.specs,
            color: effectiveSpec.color,
            referencePrice: product.price,
          },
          candidates: prefiltered.map((c, i) => ({ index: i, title: c.title, price: c.price })),
        })
      );

      const byKind = (kind) => {
        const idx = new Set((r.matches || []).filter((m) => m.match === kind || (kind === 'exact' && m.same === true)).map((m) => m.index));
        return prefiltered.filter((_, i) => idx.has(i)).sort((a, b) => a.price - b.price);
      };
      const exact = byKind('exact')[0];
      const variant = !exact ? byKind('variant')[0] : null;
      const pick = exact || variant;
      if (!pick) {
        return { ...base, error: `Not sold / no exact match (${scraped.results.length} checked)`, via: 'ai' };
      }
      return {
        ...base,
        title: pick.title,
        url: pick.url,
        price: pick.price,
        rating: pick.rating,
        ratingCount: pick.ratingCount,
        via: 'ai',
        note: variant ? 'Closest color variant' : '',
      };
    } catch (e) {
      // Fall through to strict deterministic matching if AI call fails, but record fallback reason.
    }
  }

  const best = prefiltered[0];
  if (!best || best.score < 0.58) {
    return { ...base, error: `No confident match (${scraped.results.length} checked)`, via: 'fuzzy' };
  }
  return { ...base, title: best.title, url: best.url, price: best.price, rating: best.rating, ratingCount: best.ratingCount, via: 'fuzzy' };
}

async function refreshAll() {
  const { products = {} } = await chrome.storage.local.get('products');
  for (const id of Object.keys(products)) await refreshOne(id).catch(() => {});
}

async function refreshOne(id) {
  const { products = {} } = await chrome.storage.local.get('products');
  const p = products[id];
  if (!p) return;
  const res = await fetch(p.url);
  const html = await res.text();
  const { product } = await callOffscreen({ type: 'parse-product', html, url: p.url });
  if (product.price == null) throw new Error('Price not found');
  const fresh = (await chrome.storage.local.get('products')).products;
  if (!fresh[id]) return;
  const now = Date.now();
  const cur = fresh[id];
  cur.history.push({ t: now, price: product.price });
  if (product.mrp) cur.mrp = product.mrp;
  else delete cur.mrp;
  if (product.rating != null) Object.assign(cur, { rating: product.rating, ratingCount: product.ratingCount });
  await chrome.storage.local.set({ products: fresh });
  await runAlerts(id);
  return product.price;
}

// Evaluates active alerts for one product and raises a notification for each that fires.
async function runAlerts(id) {
  const { products = {} } = await chrome.storage.local.get('products');
  const p = products[id];
  if (!p?.alerts?.some((a) => a.status === 'active')) return;
  const now = Date.now();
  const fired = [];
  for (const a of p.alerts) {
    const res = Insights.checkAlert(a, p.history, now);
    if (!res) continue;
    a.status = res;
    if (res === 'fired') {
      a.firedAt = now;
      fired.push(a);
    }
  }
  await chrome.storage.local.set({ products });
  const cur = p.history.at(-1)?.price;
  for (const a of fired) {
    chrome.notifications.create(`alert-${id}-${a.id}`, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title: 'Price alert: ' + p.title.slice(0, 70),
      message: `Now ${Insights.inr(cur)}. ${Insights.describeAlert(a)}.`,
      priority: 2,
    });
  }
}

const DAY_MS = 86400000;

async function setImpulse(id, days) {
  const { products = {} } = await chrome.storage.local.get('products');
  const p = products[id];
  if (!p) throw new Error('Save the product first');
  days = Math.min(365, Math.max(1, Math.round(Number(days)) || 7));
  const now = Date.now();
  p.impulse = { startedAt: now, days, until: now + days * DAY_MS, status: 'active', price: p.history.at(-1)?.price ?? null };
  await chrome.storage.local.set({ products });
  chrome.alarms.create('impulse|' + id, { when: p.impulse.until });
  return p.impulse;
}

// status: 'cleared' removes the mark; 'needed' / 'skipped' record the decision and stop the reminders.
async function resolveImpulse(id, status) {
  const { products = {} } = await chrome.storage.local.get('products');
  const p = products[id];
  if (!p?.impulse) return;
  if (status === 'cleared') delete p.impulse;
  else p.impulse.status = status;
  await chrome.storage.local.set({ products });
  chrome.alarms.clear('impulse|' + id);
}

async function impulseDue(id) {
  const { products = {} } = await chrome.storage.local.get('products');
  const p = products[id];
  if (p?.impulse?.status !== 'active') return;
  chrome.notifications.create('impulse|' + id, {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icons/icon128.png'),
    title: 'Cooling-off over: do you still want it?',
    message: `${p.title.slice(0, 90)} was an impulse buy ${p.impulse.days} days ago.`,
    priority: 2,
  });
}

// Finds an active impulse product matching the page: exact URL (saved page or a compared store listing), else a very close title.
async function impulseCheck({ url, title, price }) {
  const { products = {} } = await chrome.storage.local.get('products');
  const key = (u) => {
    try {
      const x = new URL(u);
      const pid = x.searchParams.get('pid'); // Flipkart distinguishes variants by ?pid=
      return x.hostname.replace(/^www\./, '') + x.pathname.replace(/\/$/, '') + (pid ? '?pid=' + pid : '');
    } catch { return ''; }
  };
  const k = key(url);
  for (const p of Object.values(products)) {
    if (p.impulse?.status !== 'active') continue;
    const comps = p.comparisons || [];
    const urls = [p.id, p.url, ...comps.map((c) => c.url)].filter(Boolean).map(key);
    // Titles differ per store, so also compare against saved listings from other stores (they were already matched to this product).
    const hit = urls.includes(k) || (title && (
      scoreCandidate(p.title, title, p.price, price) >= 0.75 ||
      comps.some((c) => c.title && scoreCandidate(c.title, title, c.price, price) >= 0.75)
    ));
    if (hit) return { id: p.id, title: p.title, image: p.image, ...p.impulse };
  }
  return null;
}

async function addAlert(id, text) {
  const { products = {} } = await chrome.storage.local.get('products');
  const p = products[id];
  if (!p) throw new Error('Save the product first');
  const price = p.history.at(-1)?.price;
  const now = Date.now();
  let parsed = null;
  const llm = await getLLM();
  if (llm) {
    try {
      const r = await llm(
        `Parse a shopper's price-alert request into a rule. Reply as JSON:
{"condition": {"type": "below"|"drop_pct"|"all_time_low", "value": number}, "afterDays": number, "forDays": number|null}
- "below": notify when price <= value, value in rupees (20k = 20000, 1.5 lakh = 150000).
- "drop_pct": notify when price falls by value percent from the current price.
- "all_time_low": notify at a new lowest price (omit value).
- "afterDays": do not notify before this many days from now ("remind me in 3 days" = 3, otherwise 0).
- "forDays": stop watching after this many days from the first notify date ("for the next 2 weeks" = 14), else null.
If the request is not a price alert, reply {"condition": null}.`,
        JSON.stringify({ request: text, currentPrice: price })
      );
      parsed = r;
    } catch {}
  }
  if (!parsed?.condition) parsed = Insights.parseAlertLocal(text, now);
  const alert = Insights.buildAlert(text, parsed, price, now);
  if (!alert) throw new Error('I couldn\'t find a price rule. Try "alert me if it goes under 20k" or "tell me when it drops 10%".');
  (p.alerts ||= []).push(alert);
  await chrome.storage.local.set({ products });
  return { alert, description: Insights.describeAlert(alert), usedAI: !!llm };
}

async function removeAlert(id, alertId) {
  const { products = {} } = await chrome.storage.local.get('products');
  const p = products[id];
  if (!p?.alerts) return;
  p.alerts = p.alerts.filter((a) => a.id !== alertId);
  await chrome.storage.local.set({ products });
}

// LLM-written history summary, cached on the product until its history changes.
async function summarize(id) {
  const { products = {} } = await chrome.storage.local.get('products');
  const p = products[id];
  const facts = p && Insights.historyFacts(p.history, p.comparisons);
  if (!facts || facts.checks < 2) return { text: null };
  const key = `${p.history.length}:${facts.current}`;
  if (p.summary?.key === key) return { text: p.summary.text, ai: p.summary.ai };
  const llm = await getLLM();
  if (!llm) return { text: null };
  const r = await llm(
    `You are a concise shopping assistant. Summarise this product's price history in at most 2 short sentences (max 40 words) for a buyer in India: where the price stands vs its range, the recent trend, and whether to buy now or wait. Use only the given numbers (rupees), never invent sales or dates. Reply as JSON {"summary": string}.`,
    JSON.stringify({ title: p.title, mrp: p.mrp ?? null, ...facts })
  );
  const text = String(r.summary || '').trim();
  if (!text) return { text: null };
  const fresh = (await chrome.storage.local.get('products')).products;
  if (fresh[id]) {
    fresh[id].summary = { key, text, ai: true };
    await chrome.storage.local.set({ products: fresh });
  }
  return { text, ai: true };
}

chrome.runtime.onInstalled.addListener(() => chrome.alarms.create('track', { periodInMinutes: 360 }));
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === 'track') refreshAll();
  else if (a.name.startsWith('impulse|')) impulseDue(a.name.slice(8));
});
chrome.notifications.onClicked.addListener(async (nid) => {
  if (!nid.startsWith('impulse|')) return;
  const { products = {} } = await chrome.storage.local.get('products');
  const url = products[nid.slice(8)]?.url;
  if (url) chrome.tabs.create({ url });
});

chrome.runtime.onMessage.addListener((msg, _s, sendResponse) => {
  if (msg.target) return;
  (async () => {
    if (msg.type === 'plan') return plan(msg.product);
    if (msg.type === 'compare-site') return compareSite(msg.siteId, msg.spec, msg.product);
    if (msg.type === 'set-impulse') return setImpulse(msg.id, msg.days);
    if (msg.type === 'resolve-impulse') return resolveImpulse(msg.id, msg.status);
    if (msg.type === 'impulse-check') return impulseCheck(msg);
    if (msg.type === 'add-alert') return addAlert(msg.id, msg.text);
    if (msg.type === 'remove-alert') return removeAlert(msg.id, msg.alertId);
    if (msg.type === 'summarize') return summarize(msg.id);
    if (msg.type === 'refresh') return { price: await refreshOne(msg.id) };
    if (msg.type === 'test-llm') {
      const llm = await getLLM();
      if (!llm) {
        const { settings } = await chrome.storage.local.get('settings');
        const p = PROVIDERS[settings?.provider];
        if (!p) throw new Error('No provider selected');
        const missing = p.fields.filter((f) => f.key !== 'apiVersion' && !settings[settings.provider]?.[f.key]).map((f) => f.label);
        throw new Error('Provider not fully configured. Missing: ' + missing.join(', '));
      }
      return llm('Reply as JSON {"ok": true}', 'ping');
    }
  })()
    .then((data) => sendResponse({ ok: true, data }))
    .catch((e) => sendResponse({ ok: false, error: String(e.message || e) }));
  return true;
});
