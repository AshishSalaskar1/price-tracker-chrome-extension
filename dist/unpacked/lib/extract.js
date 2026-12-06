function parsePrice(p) {
  if (p == null) return null;
  const n = parseFloat(String(p).replace(/[^\d.]/g, ''));
  return isFinite(n) && n > 0 ? n : null;
}

function parseCount(v) {
  if (v == null) return null;
  const m = String(v).replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*([kKmM])?/);
  if (!m) return null;
  const n = parseFloat(m[1]) * ({ k: 1e3, m: 1e6 }[(m[2] || '').toLowerCase()] || 1);
  return n > 0 ? Math.round(n) : null;
}

function extractProduct(doc, url) {
  const out = { url, title: '', price: null, currency: '', image: '', brand: '', gtin: '', model: '', mrp: null, rating: null, ratingCount: null };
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
    const ar = prod.aggregateRating;
    if (ar) {
      out.rating = parseFloat(ar.ratingValue) || null;
      out.ratingCount = parseCount(ar.ratingCount ?? ar.reviewCount);
    }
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
  if (out.rating == null) {
    const r = doc.querySelector('#acrPopover')?.getAttribute('title') || doc.querySelector('#averageCustomerReviews .a-icon-alt')?.textContent || '';
    out.rating = parseFloat(r) || null;
  }
  if (out.ratingCount == null) {
    out.ratingCount = parseCount(doc.querySelector('#acrCustomerReviewText')?.textContent);
  }
  if (out.rating != null && !(out.rating > 0 && out.rating <= 5)) out.rating = null;

  // List price (MRP): only trusted when strictly above the selling price.
  const mrpSel = '#corePriceDisplay_desktop_feature_div .basisPrice .a-offscreen, #corePrice_feature_div .a-text-price .a-offscreen, .a-price.a-text-price .a-offscreen, [data-a-strike="true"] .a-offscreen, del, s, strike';
  for (const n of doc.querySelectorAll(mrpSel)) {
    const v = parsePrice(n.textContent);
    if (v && out.price && v > out.price && v < out.price * 4) { out.mrp = v; break; }
  }
  if (out.mrp == null) {
    const hi = parsePrice(prod && [].concat(prod.offers || [])[0]?.highPrice);
    if (hi && out.price && hi > out.price) out.mrp = hi;
  }

  if (!out.currency && out.price != null) out.currency = 'INR';
  out.title = out.title.replace(/\s+/g, ' ').trim();
  return out;
}

if (typeof window !== 'undefined') window.extractProduct = extractProduct;
