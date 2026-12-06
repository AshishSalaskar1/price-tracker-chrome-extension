const $ = (id) => document.getElementById(id);
const { fmt, lineChart, countUp, icon } = window.Charts;

// Each tab owns its own set of result elements, swapped into the panel on activation.
const slots = ['product', 'insights', 'summary', 'results', 'hist', 'impulse-panel', 'alerts', 'status'];
const states = new Map();
let S = null;

const newState = (tabId, url) => {
  const el = {};
  slots.forEach((k) => { el[k] = Object.assign(document.createElement('div'), { id: k }); });
  return { tabId, url, el, product: null, comparison: null, progress: 0, busy: false, canAct: false, saved: false };
};

const sync = (st) => {
  if (S !== st) return;
  $('compare').disabled = !st.canAct || st.busy;
  $('save').disabled = !st.canAct;
  $('save').textContent = st.saved ? 'Saved' : 'Save';
  $('impulse').disabled = !st.canAct;
  const left = st.impulse?.status === 'active' ? Math.max(0, Math.ceil((st.impulse.until - Date.now()) / 86400000)) : null;
  $('impulse').textContent = left == null ? 'Impulse buy' : `Impulse · ${left}d`;
  $('impulse').classList.toggle('on', left != null);
  $('progress').classList.toggle('on', st.progress > 0 && st.progress < 1);
  $('progress').firstElementChild.style.width = st.progress * 100 + '%';
};

const activate = (st) => {
  slots.forEach((k) => (S ? S.el[k] : $(k)).replaceWith(st.el[k]));
  S = st;
  window.applySiteTheme(st.url);
  sync(st);
};

$('dash').innerHTML = icon('dashboard', 17);
$('settings').innerHTML = icon('settings', 17);
const setBtn = (id, ic, text) => { $(id).textContent = text; };
setBtn('compare', 'scale', 'Compare prices');
setBtn('save', 'bookmark', 'Save');
$('settings').onclick = () => chrome.runtime.openOptionsPage();
$('dash').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('dashboard/dashboard.html') });

const productId = (u) => {
  const x = new URL(u);
  return x.origin + x.pathname;
};

const setProgress = (st, k) => { st.progress = k; sync(st); };

async function init(st) {
  st.el.product.innerHTML = '<div class="card"><div class="skeleton" style="width:64px;height:64px"></div><div class="grow"><div class="skeleton" style="height:14px;margin-bottom:8px"></div><div class="skeleton" style="height:14px;width:40%"></div></div></div>';
  let product;
  try {
    await chrome.scripting.executeScript({ target: { tabId: st.tabId }, files: ['lib/extract.js'] });
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: st.tabId },
      func: () => window.extractProduct(document, location.href),
    });
    product = result;
  } catch {
    st.el.product.innerHTML = '<div class="empty-note"><b>No product on this page</b>Open a product page to compare prices.</div>';
    return;
  }
  st.product = product;
  renderProduct(st, null);
  st.canAct = true;
  const { products = {} } = await chrome.storage.local.get('products');
  const saved = products[productId(product.url)];
  if (saved) {
    st.saved = true;
    st.impulse = saved.impulse || null;
    renderProduct(st, saved);
    showHistory(st, saved.history);
  }
  st.el.alerts.replaceChildren(InsightsUI.alertsChat({ ensureId: () => ensureSaved(st), alerts: saved?.alerts || [] }));
  sync(st);
}

function renderProduct(st, saved) {
  const { product } = st;
  const hist = saved?.history || [];
  const prices = hist.map((h) => h.price);
  const delta = prices.length > 1 ? prices.at(-1) - prices[0] : 0;
  const pct = prices[0] ? Math.abs((delta / prices[0]) * 100).toFixed(1) : 0;
  const card = document.createElement('div');
  card.className = 'pcard static';
  card.innerHTML = `<div class="head">${product.image ? '<img alt="">' : ''}<div class="grow"><div class="title"></div><div class="now"><div class="price" id="pprice">${fmt(product.price)}</div>${delta ? `<span class="badge ${delta < 0 ? 'good' : 'bad'}">${delta < 0 ? '−' : '+'}${fmt(Math.abs(delta))} (${pct}%)</span>` : ''}</div></div></div>`;
  card.querySelector('.title').textContent = product.title;
  const stars = InsightsUI.rating(product);
  if (stars) card.querySelector('.now').append(stars);
  if (product.image) card.querySelector('img').src = product.image;
  if (prices.length > 1) {
    const mini = Object.assign(document.createElement('div'), { className: 'mini' });
    mini.append(lineChart(hist, { width: 90, height: 34, pad: 3 }));
    card.querySelector('.head').append(mini);
  }
  st.el.product.innerHTML = '';
  st.el.product.append(card);
  if (!saved && product.price != null) countUp(card.querySelector('.price'), product.price);

  const history = hist.slice();
  if (product.price != null && history.at(-1)?.price !== product.price) history.push({ t: Date.now(), price: product.price });
  st.el.insights.replaceChildren();
  const ins = InsightsUI.insights({ id: saved?.id, price: product.price, mrp: product.mrp, history, comparisons: saved?.comparisons, summary: saved?.summary });
  if (ins) st.el.insights.append(ins);
}

function showHistory(st, history) {
  st.el.hist.innerHTML = '';
  if (!history || history.length < 2) return;
  const prices = history.map((h) => h.price);
  const box = document.createElement('div');
  box.className = 'mini-hist';
  box.innerHTML = `<div class="top"><span class="section-t" style="margin:0">Price history</span><span class="sub">Low ${fmt(Math.min(...prices))}</span></div>`;
  box.append(lineChart(history, { width: 340, height: 80 }));
  st.el.hist.append(box);
}

const siteRow = (st, id, name, href, i) => {
  const div = document.createElement('div');
  div.className = 'result';
  div.style.animationDelay = i * 60 + 'ms';
  const top = Object.assign(document.createElement('div'), { className: 'top' });
  const a = Object.assign(document.createElement('a'), { target: '_blank', textContent: name, href, className: 'store' });
  div.append(Object.assign(document.createElement('img'), { className: 'tile', src: `../icons/sites/${id}.png`, alt: '' }));
  const info = Object.assign(document.createElement('div'), { className: 'info loading', innerHTML: '<span class="spinner"></span>Searching…' });
  const badges = Object.assign(document.createElement('div'), { className: 'badges' });
  top.append(a);
  div.append(top, info, badges);
  st.el.results.append(div);
  return { div, a, top, info, badges };
};

$('compare').onclick = async () => {
  const st = S;
  const { product } = st;
  const { results, summary, status } = st.el;
  status.innerHTML = '<span class="spinner"></span>Analyzing product…';
  results.innerHTML = '';
  summary.innerHTML = '';
  st.busy = true;
  setProgress(st, 0.08);
  const planned = await chrome.runtime.sendMessage({ type: 'plan', product });
  if (!planned.ok) { status.textContent = 'Error: ' + planned.error; st.busy = false; setProgress(st, 0); return; }
  const { query, spec, usedAI, sites } = planned.data;
  status.textContent = `Query: "${query}" · ${usedAI ? 'AI matching' : 'Smart matching (add an AI provider in Settings for better matches)'}`;
  const collected = [];
  st.comparison = { query, results: collected };
  let done = 0;
  const rows = [];
  await Promise.all(sites.map(async (s, i) => {
    const row = siteRow(st, s.id, s.name, s.searchUrl, i);
    const res = await chrome.runtime.sendMessage({ type: 'compare-site', siteId: s.id, spec, product });
    const r = res.ok ? res.data : { site: s.name, searchUrl: s.searchUrl, error: res.error };
    setProgress(st, 0.1 + (0.9 * ++done) / sites.length);
    row.a.href = r.url || r.searchUrl || s.searchUrl;
    row.info.textContent = '';
    if (r.error) {
      row.div.classList.add('failed');
      row.info.className = 'info fail';
      row.info.textContent = r.error;
      row.info.title = r.error;
      row.div.dataset.price = '';
      return;
    }
    collected.push({ ...r });
    rows.push({ row, r });
    row.div.dataset.price = r.price;
    row.info.className = 'info';
    row.info.title = r.title;
    const stars = InsightsUI.rating(r);
    row.info.append(
      Object.assign(document.createElement('div'), { className: 'price', textContent: fmt(r.price) }),
      Object.assign(document.createElement('div'), { className: 'sub', textContent: r.note || r.title }),
      ...(stars ? [stars] : [])
    );
  }));
  [...results.children]
    .sort((a, b) => (Number(a.dataset.price) || 1e12) - (Number(b.dataset.price) || 1e12))
    .forEach((n) => results.append(n));

  if (rows.length) {
    const best = Math.min(...rows.map((x) => x.r.price));
    const max = Math.max(...rows.map((x) => x.r.price), product.price || 0);
    rows.forEach(({ row, r }) => {
      if (r.price === best) {
        row.div.classList.add('best');
        row.badges.append(Object.assign(document.createElement('span'), { className: 'badge good', textContent: 'Best' }));
      }
      if (product.price) {
        const diff = r.price - product.price;
        if (diff !== 0) {
          row.badges.append(Object.assign(document.createElement('span'), {
            className: 'badge ' + (diff < 0 ? 'good' : 'bad'),
            textContent: (diff < 0 ? '−' : '+') + fmt(Math.abs(diff)),
          }));
        }
      }
    });
    const save = product.price ? product.price - best : 0;
    summary.innerHTML = save > 0
      ? `<div class="summary"><span>Save up to</span><b>${fmt(0)}</b><small>at ${rows.find((x) => x.r.price === best).r.site}</small></div>`
      : `<div class="summary even"><span>${product.price ? 'This page has the best price' : 'Best price found'}</span></div>`;
    if (save > 0) countUp(summary.querySelector('b'), save);
  }
  setProgress(st, 1);
  setTimeout(() => setProgress(st, 0), 500);
  status.textContent = `Query: "${query}" · Found ${collected.length} of ${sites.length} stores.`;
  st.busy = false;
  sync(st);
};

// Saves (or updates) the product from the current page and returns its id.
async function saveProduct(st) {
  const { product, comparison } = st;
  const { products = {} } = await chrome.storage.local.get('products');
  const id = productId(product.url);
  const now = Date.now();
  const existing = products[id];
  products[id] = {
    ...existing,
    id,
    url: product.url,
    title: product.title,
    image: product.image,
    site: new URL(product.url).hostname,
    savedAt: existing?.savedAt || now,
    history: existing?.history || (product.price != null ? [{ t: now, price: product.price }] : []),
    comparisons: comparison ? comparison.results.filter((r) => !r.error).map((r) => ({ ...r, t: now })) : existing?.comparisons || [],
    mrp: product.mrp || existing?.mrp,
    rating: product.rating ?? existing?.rating,
    ratingCount: product.ratingCount ?? existing?.ratingCount,
  };
  await chrome.storage.local.set({ products });
  st.saved = true;
  sync(st);
  return id;
}

const ensureSaved = async (st) => (st.saved ? productId(st.product.url) : saveProduct(st));

function impulsePanel(st) {
  const slot = st.el['impulse-panel'];
  slot.replaceChildren();
  const active = st.impulse?.status === 'active';
  const box = document.createElement('div');
  box.className = 'box impulse';
  let days = active ? st.impulse.days : 7;
  box.innerHTML = `<div class="section-t">🛍️ Impulse buy</div><div class="sub">${active ? `Cooling off until ${new Date(st.impulse.until).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}. Change the wait or remove the mark.` : 'Remind me to rethink this after how many days?'}</div><div class="day-row"></div><div class="actions"></div>`;
  const row = box.querySelector('.day-row');
  const custom = Object.assign(document.createElement('input'), { type: 'number', min: 1, max: 365, placeholder: 'days' });
  const chips = [3, 7, 14, 30].map((d) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: d + 'd', className: 'day' });
    b.onclick = () => { days = d; custom.value = ''; mark(); };
    return b;
  });
  const mark = () => chips.forEach((b) => b.classList.toggle('sel', b.textContent === days + 'd' && !custom.value));
  custom.oninput = () => { days = parseInt(custom.value, 10) || days; mark(); };
  row.append(...chips, custom);
  mark();

  const go = Object.assign(document.createElement('button'), { className: 'primary', textContent: active ? 'Update' : 'Start cooling-off' });
  const cancel = Object.assign(document.createElement('button'), { textContent: 'Cancel' });
  const acts = box.querySelector('.actions');
  acts.append(go, cancel);
  cancel.onclick = () => slot.replaceChildren();
  go.onclick = async () => {
    go.disabled = true;
    const id = await ensureSaved(st);
    const r = await chrome.runtime.sendMessage({ type: 'set-impulse', id, days });
    if (!r.ok) { go.disabled = false; alert(r.error); return; }
    st.impulse = r.data;
    sync(st);
    slot.replaceChildren(Object.assign(document.createElement('div'), { className: 'deal impulse-ok', textContent: `🛍️ Marked as impulse buy. I'll remind you in ${r.data.days} day${r.data.days === 1 ? '' : 's'}.` }));
  };
  if (active) {
    const rm = Object.assign(document.createElement('button'), { className: 'danger', textContent: 'Remove mark' });
    rm.onclick = async () => {
      await chrome.runtime.sendMessage({ type: 'resolve-impulse', id: await ensureSaved(st), status: 'cleared' });
      st.impulse = null;
      sync(st);
      slot.replaceChildren();
    };
    acts.append(rm);
  }
  slot.append(box);
}

$('impulse').onclick = () => (S.el['impulse-panel'].firstChild ? S.el['impulse-panel'].replaceChildren() : impulsePanel(S));

$('save').onclick = async () => {
  const st = S;
  await saveProduct(st);
  if (S === st) $('save').animate([{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { duration: 300 });
};

// Switching back to a tab restores its state; only a URL change starts fresh.
async function show() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  const cached = states.get(tab.id);
  if (cached && cached.url === tab.url) { if (S !== cached) activate(cached); return; }
  const st = newState(tab.id, tab.url);
  states.set(tab.id, st);
  activate(st);
  await init(st);
}

let timer;
const reshow = () => { clearTimeout(timer); timer = setTimeout(show, 150); };
chrome.tabs.onActivated.addListener(reshow);
chrome.tabs.onUpdated.addListener((_id, info, tab) => { if (info.status === 'complete' && tab.active) reshow(); });
chrome.tabs.onRemoved?.addListener((id) => states.delete(id));

show();
