// HTML search-result scrapers used inside the offscreen document.

function parsePriceNum(v) {
  if (typeof v === 'number') return isFinite(v) && v > 0 ? v : null;
  if (v == null) return null;
  const m = String(v).replace(/,/g, '').match(/\d+(?:\.\d+)?/);
  const n = m ? parseFloat(m[0]) : NaN;
  return isFinite(n) && n > 0 ? n : null;
}

function scrapeAmazonDoc(doc) {
  const out = [];
  const seen = new Set();
  doc.querySelectorAll('[data-component-type="s-search-result"][data-asin]').forEach((el) => {
    const asin = el.getAttribute('data-asin')?.trim();
    if (!asin || seen.has(asin)) return;
    const h2s = [...el.querySelectorAll('h2')]
      .map((h) => (h.getAttribute('aria-label') || h.textContent || '').replace(/^Sponsored Ad\s*-\s*/i, '').replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    if (!h2s.length) return;
    const brand = h2s.length > 1 ? h2s[0] : '';
    const main = h2s.at(-1);
    const title = brand && !main.toLowerCase().startsWith(brand.toLowerCase()) ? `${brand} ${main}` : main;
    const price = parsePriceNum(
      el.querySelector('.a-price .a-offscreen')?.textContent ||
      el.querySelector('.a-price .a-price-whole')?.textContent
    );
    if (!title || !price) return;
    seen.add(asin);
    const rating = parseFloat(el.querySelector('[class*="a-icon-star"] .a-icon-alt, .a-icon-star-small .a-icon-alt')?.textContent) || null;
    const countTxt = el.querySelector('a[href*="#customerReviews"] span, [data-csa-c-func-deps="aui-da-a-popover"] + span, span.s-underline-text')?.textContent || '';
    const cm = countTxt.replace(/[,()\s]/g, '').match(/^(\d+(?:\.\d+)?)([kKmM])?$/);
    const ratingCount = cm ? Math.round(parseFloat(cm[1]) * ({ k: 1e3, m: 1e6 }[(cm[2] || '').toLowerCase()] || 1)) : null;
    out.push({ title: title.slice(0, 220), url: `https://www.amazon.in/dp/${asin}`, price, ...(rating ? { rating, ratingCount } : {}) });
  });
  return out;
}

function scrapeDocument(doc, pattern, base) {
  const priceRe = /(?:\u20B9|Rs\.?|INR)\s?([\d,]+(?:\.\d+)?)/;
  const re = pattern ? new RegExp(pattern) : null;
  const abs = (a) => { try { return new URL(a.getAttribute('href'), base).href; } catch { return ''; } };
  const keyOf = (h) => { try { const u = new URL(h); return u.origin + u.pathname; } catch { return ''; } };
  const lines = (el) => {
    const out = [];
    const w = doc.createTreeWalker(el, 4);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const p = n.parentElement?.tagName;
      if (p === 'SCRIPT' || p === 'STYLE' || p === 'NOSCRIPT') continue;
      const t = n.nodeValue.trim();
      if (t) out.push(t);
    }
    return out;
  };

  const out = [];
  const seen = new Set();
  const anchors = [...doc.querySelectorAll('a[href]')]
    .map((a) => ({ a, url: abs(a) }))
    .filter(({ url }) => url && !/sponsored|\/sspa\/|aax-|\/gp\/slredirect/i.test(url));

  const pick = (list) => {
    for (const { a, url } of list) {
      const key = keyOf(url);
      if (!key || seen.has(key)) continue;
      let box = a, found = null, text = '', ls = [];
      for (let i = 0; i < 7 && box; i++, box = box.parentElement) {
        ls = lines(box);
        text = ls.join(' | ');
        if (priceRe.test(text)) { found = box; break; }
      }
      if (!found) continue;
      const links = new Set([...found.querySelectorAll('a[href]')].map(abs).filter((u) => !re || re.test(u)).map(keyOf));
      if (links.size > 2) continue;
      const price = parseFloat(text.match(priceRe)[1].replace(/,/g, ''));
      let title = a.getAttribute('title') || a.getAttribute('aria-label') || found.querySelector('img')?.getAttribute('alt') || '';
      if (title.length < 8) title = ls.filter((x) => x.length > 12 && !priceRe.test(x)).sort((x, y) => y.length - x.length)[0] || '';
      title = title.replace(/\s+/g, ' ').trim();
      if (!title || !price || !/\s/.test(title) || title.length < 12) continue;
      seen.add(key);
      out.push({ title: title.slice(0, 220), url, price });
      if (out.length >= 24) break;
    }
  };
  if (re) pick(anchors.filter(({ url }) => re.test(url)));
  if (!out.length) pick(anchors.filter(({ a }) => a.querySelector('img')));
  const head = lines(doc.body || doc.documentElement).join(' ').slice(0, 1500);
  const blocked = /captcha|access denied|robot check|unusual traffic/i.test(head);
  return { results: out, blocked };
}
