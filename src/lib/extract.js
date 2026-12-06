function parsePrice(p) {
  if (p == null) return null;
  const n = parseFloat(String(p).replace(/[^\d.]/g, ''));
  return isFinite(n) && n > 0 ? n : null;
}

function extractProduct(doc, url) {
  const out = { url, title: '', price: null, currency: '', image: '', brand: '', gtin: '', model: '' };
  const meta = (sel) => doc.querySelector(sel)?.getAttribute('content') || '';

  const nodes = [];
  const walk = (x) => {
    if (!x) return;
    if (Array.isArray(x)) return x.forEach(walk);
    if (typeof x === 'object') {
      nodes.push(x);
      if (x['@graph']) walk(x['@graph']);
    }
  };
  doc.querySelectorAll('script[type="application/ld+json"]').forEach((s) => {
    try { walk(JSON.parse(s.textContent)); } catch {}
  });
  const prod = nodes.find((n) => [].concat(n['@type'] || []).includes('Product'));
  if (prod) {
    out.title = prod.name || '';
    out.image = [].concat(prod.image || [])[0]?.url || [].concat(prod.image || [])[0] || '';
    out.brand = prod.brand?.name || (typeof prod.brand === 'string' ? prod.brand : '');
    out.gtin = prod.gtin13 || prod.gtin || prod.gtin12 || prod.gtin14 || '';
    out.model = prod.model?.name || (typeof prod.model === 'string' ? prod.model : '') || prod.mpn || '';
    const offer = [].concat(prod.offers || [])[0];
    if (offer) {
      out.price = parsePrice(offer.price ?? offer.lowPrice);
      out.currency = offer.priceCurrency || '';
    }
  }

  if (!out.title) out.title = doc.querySelector('#productTitle')?.textContent.trim() || meta('meta[property="og:title"]') || doc.querySelector('h1')?.textContent.trim() || doc.title;
  if (!out.image) out.image = doc.querySelector('#landingImage')?.src || meta('meta[property="og:image"]');
  if (out.price == null) {
    out.price =
      parsePrice(doc.querySelector('#corePrice_feature_div .a-offscreen, .a-price .a-offscreen')?.textContent) ||
      parsePrice(meta('meta[property="product:price:amount"]')) ||
      parsePrice(meta('meta[itemprop="price"]'));
  }
  if (out.price == null && /flipkart/.test(url)) {
    const m = doc.body?.innerText?.match(/₹\s?[\d,]+/);
    out.price = m ? parsePrice(m[0]) : null;
  }
  if (!out.currency && out.price != null) out.currency = 'INR';
  out.title = out.title.replace(/\s+/g, ' ').trim();
  return out;
}

if (typeof window !== 'undefined') window.extractProduct = extractProduct;
