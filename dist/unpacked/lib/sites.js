// Indian e-commerce site adapters.
// All fetches run silently in the background (no tabs, windows, or iframes), using each site's search JSON API or server-rendered HTML.

const DEFAULT_JIO_LOCATION = JSON.stringify({
  country: 'INDIA',
  country_iso_code: 'IN',
  city: 'MUMBAI',
  pincode: '400001',
  state: 'MAHARASHTRA',
});

const joinBrand = (brand, name) => {
  const rawBrand = Array.isArray(brand) ? brand[0] : brand;
  const b = String(rawBrand ?? '').trim();
  const n = String(name ?? '').replace(/\s+/g, ' ').trim();
  if (!b || !n) return n;
  return n.toLowerCase().startsWith(b.toLowerCase()) ? n : `${b} ${n}`;
};

const cleanList = (items) => {
  const seen = new Set();
  const out = [];
  for (const it of items) {
    const title = (it.title || '').replace(/\s+/g, ' ').trim();
    const price = typeof parsePriceNum === 'function' ? parsePriceNum(it.price) : Number(it.price);
    if (!title || !price || !it.url || seen.has(it.url)) continue;
    seen.add(it.url);
    out.push({ title: title.slice(0, 220), url: it.url, price });
    if (out.length >= 24) break;
  }
  return out;
};

async function fetchJson(url, headers = {}) {
  const res = await fetch(url, {
    credentials: 'include',
    headers: { Accept: 'application/json', ...headers },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) return { ok: false, status: res.status, data: null };
  const data = await res.json();
  return { ok: true, status: res.status, data };
}

async function fetchHtml(url, parseHtml) {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-IN,en-GB;q=0.9,en-US;q=0.8,en;q=0.7',
    },
    signal: AbortSignal.timeout(18000),
  });
  const html = await res.text();
  if (!res.ok && res.status !== 404) return { ok: false, status: res.status, html, doc: null };
  return { ok: true, status: res.status, url: res.url || url, html, doc: parseHtml(html) };
}

const SITES = [
  {
    id: 'amazon',
    name: 'Amazon.in',
    host: 'amazon.in',
    searchUrl: (q) => `https://www.amazon.in/s?k=${encodeURIComponent(q)}`,
    async search(q, parseHtml) {
      let r = await fetchHtml(this.searchUrl(q), parseHtml);
      if (r.ok && r.html.length < 8000 && /http-equiv=["']?refresh/i.test(r.html)) {
        r = await fetchHtml(this.searchUrl(q), parseHtml);
      }
      if (!r.ok) return { results: [], blocked: true, status: r.status };
      let results = scrapeAmazonDoc(r.doc);
      if (!results.length) results = scrapeDocument(r.doc, '/(dp|gp/product)/', r.url).results;
      const blocked = !results.length && (r.html.length < 8000 || /captcha|robot check/i.test(r.html.slice(0, 6000)));
      return { results, blocked, status: r.status };
    },
  },
  {
    id: 'flipkart',
    name: 'Flipkart',
    host: 'flipkart.com',
    searchUrl: (q) => `https://www.flipkart.com/search?q=${encodeURIComponent(q)}`,
    async search(q, parseHtml) {
      const r = await fetchHtml(this.searchUrl(q), parseHtml);
      if (!r.ok) return { results: [], blocked: true, status: r.status };
      const parsed = scrapeDocument(r.doc, '/p/', r.url);
      return { results: parsed.results, blocked: parsed.blocked || (!parsed.results.length && r.html.length < 8000), status: r.status };
    },
  },
  {
    id: 'croma',
    name: 'Croma',
    host: 'croma.com',
    searchUrl: (q) => `https://www.croma.com/searchB?q=${encodeURIComponent(q)}%3Arelevance&text=${encodeURIComponent(q)}`,
    async search(q) {
      const api = `https://api.croma.com/searchservices/v1/search?currentPage=0&query=${encodeURIComponent(q)}%3Arelevance&fields=FULL&channel=WEB&channelCode=400049&spellOpt=DEFAULT`;
      const r = await fetchJson(api);
      if (!r.ok) return { results: [], blocked: true, status: r.status };
      const results = cleanList(
        (r.data?.products || []).map((p) => ({
          title: p.name,
          price: p.price?.value ?? p.price?.formattedValue,
          url: p.url ? new URL(p.url, 'https://www.croma.com').href : '',
        }))
      );
      return { results, blocked: false, status: r.status };
    },
  },
  {
    id: 'reliance',
    name: 'Reliance Digital',
    host: 'reliancedigital.in',
    searchUrl: (q) => `https://www.reliancedigital.in/products?q=${encodeURIComponent(q)}`,
    async search(q, parseHtml) {
      const api = `https://www.reliancedigital.in/ext/raven-api/catalog/v1.0/products?q=${encodeURIComponent(q)}&page_size=24`;
      const r = await fetchJson(api);
      if (r.ok && Array.isArray(r.data?.items)) {
        const results = cleanList(
          r.data.items.map((it) => ({
            title: joinBrand(it.brand?.name, it.name),
            price: it.price?.effective?.min ?? it.price?.marked?.min,
            url: it.slug ? `https://www.reliancedigital.in/product/${it.slug}` : '',
          }))
        );
        return { results, blocked: false, status: r.status };
      }
      const h = await fetchHtml(this.searchUrl(q), parseHtml);
      if (!h.ok) return { results: [], blocked: true, status: h.status };
      const parsed = scrapeDocument(h.doc, '/product', h.url);
      return { results: parsed.results, blocked: parsed.blocked, status: h.status };
    },
  },
  {
    id: 'vijaysales',
    name: 'Vijay Sales',
    host: 'vijaysales.com',
    searchUrl: (q) => `https://www.vijaysales.com/search-listing?q=${encodeURIComponent(q)}`,
    async search(q) {
      const api = `https://mdm.vijaysales.com/web/api/search/unbxd-search/v1?q=${encodeURIComponent(q)}%26page%3D1%26rows%3D24&fq=`;
      const r = await fetchJson(api);
      if (!r.ok) return { results: [], blocked: true, status: r.status };
      const items = r.data?.response?.products || r.data?.products || [];
      const results = cleanList(
        items.map((p) => ({
          title: joinBrand(p.brand, p.title),
          price: p.vsp ?? p.cityId_1_sellingPrice_unx_d ?? p.price,
          url: p.productUrl ? new URL(p.productUrl, 'https://www.vijaysales.com').href : '',
        }))
      );
      return { results, blocked: false, status: r.status };
    },
  },
  {
    id: 'jiomart',
    name: 'JioMart',
    host: 'jiomart.com',
    searchUrl: (q) => `https://www.jiomart.com/search?q=${encodeURIComponent(q)}`,
    async search(q) {
      const api = `https://www.jiomart.com/api/service/application/catalog/v1.0/products?q=${encodeURIComponent(q)}&page_size=24`;
      const r = await fetchJson(api, { 'x-currency-code': 'INR', 'x-location-detail': DEFAULT_JIO_LOCATION });
      if (!r.ok) return { results: [], blocked: true, status: r.status };
      const results = cleanList(
        (r.data?.items || []).map((it) => ({
          title: joinBrand(it.brand?.name, it.name),
          price: it.price?.effective?.min ?? it.price?.marked?.min,
          url: it.slug ? `https://www.jiomart.com/product/${it.slug}` : '',
        }))
      );
      return { results, blocked: false, status: r.status };
    },
  },
  {
    id: 'poorvika',
    name: 'Poorvika',
    host: 'poorvika.com',
    searchUrl: (q) => `https://www.poorvika.com/s?q=${encodeURIComponent(q)}`,
    async search(q) {
      const res = await fetch(this.searchUrl(q), { credentials: 'include', signal: AbortSignal.timeout(15000) });
      const html = await res.text();
      if (!res.ok) return { results: [], blocked: true, status: res.status };
      const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
      if (!m) return { results: [], blocked: false, status: res.status };
      const json = JSON.parse(m[1]);
      const hits = json?.props?.pageProps?.data?.results?.[0]?.hits || [];
      const results = cleanList(
        hits.map(({ document: d = {} }) => ({
          title: joinBrand(d.brand_name, d.name),
          price: d.special_price ?? d.selling_price ?? d.price,
          url: d.slug ? `https://www.poorvika.com/${d.slug}/p` : '',
        }))
      );
      return { results, blocked: false, status: res.status };
    },
  },
  {
    id: 'tatacliq',
    name: 'Tata CLiQ',
    host: 'tatacliq.com',
    searchUrl: (q) => `https://www.tatacliq.com/search/?searchCategory=all&text=${encodeURIComponent(q)}`,
    async search(q) {
      const api = `https://searchbff.tatacliq.com/products/mpl/search?searchText=${encodeURIComponent(q)}%3Arelevance%3AinStockFlag%3Atrue&isKeywordRedirect=false&isKeywordRedirectEnabled=false&channel=WEB&isMDE=true&isTextSearch=false&isFilter=false&qc=false&page=0&isSuggested=false&isFilterDataRequired=false&isPwa=true&pageSize=24&typeID=all`;
      const r = await fetchJson(api);
      if (!r.ok) return { results: [], blocked: true, status: r.status };
      const results = cleanList(
        (r.data?.searchresult || []).map((p) => ({
          title: joinBrand(p.brandname, p.productname),
          price: p.price?.sellingPrice?.doubleValue ?? p.price?.sellingPrice?.formattedValue,
          url: p.webURL ? new URL(p.webURL, 'https://www.tatacliq.com').href : '',
        }))
      );
      return { results, blocked: false, status: r.status };
    },
  },
  {
    id: 'myntra',
    name: 'Myntra',
    host: 'myntra.com',
    searchUrl: (q) => `https://www.myntra.com/${encodeURIComponent(q.trim().replace(/\s+/g, '-'))}`,
    async search(q, parseHtml) {
      const res = await fetch(this.searchUrl(q), { credentials: 'include', signal: AbortSignal.timeout(15000) });
      const html = await res.text();
      if (!res.ok && res.status !== 404) return { results: [], blocked: true, status: res.status };
      const m = html.match(/window\.__myx\s*=\s*(\{[\s\S]*?\})<\/script>/);
      if (m) {
        try {
          const mj = JSON.parse(m[1]);
          const items = mj?.searchData?.results?.products || [];
          const results = cleanList(
            items.map((p) => ({
              title: p.product || joinBrand(p.brand, p.productName),
              price: p.discountedPrice ?? p.price,
              url: p.landingPageUrl ? `https://www.myntra.com/${String(p.landingPageUrl).replace(/^\/+/, '')}` : '',
            }))
          );
          return { results, blocked: false, status: res.status };
        } catch {}
      }
      const parsed = scrapeDocument(parseHtml(html), '/\\d+/buy', res.url || this.searchUrl(q));
      return { results: parsed.results, blocked: parsed.blocked, status: res.status };
    },
  },
  {
    id: 'ajio',
    name: 'Ajio',
    host: 'ajio.com',
    searchUrl: (q) => `https://www.ajio.com/search/?text=${encodeURIComponent(q)}`,
    async search(q) {
      const api = `https://www.ajio.com/api/search?fields=SITE&currentPage=0&pageSize=24&format=json&query=${encodeURIComponent(q)}%3Arelevance&sortBy=relevance&text=${encodeURIComponent(q)}&gridColumns=3&advfilter=true&platform=Desktop`;
      const r = await fetchJson(api);
      if (!r.ok) return { results: [], blocked: true, status: r.status };
      const results = cleanList(
        (r.data?.products || []).map((p) => ({
          title: joinBrand(p.fnlColorVariantData?.brandName, p.name),
          price: p.offerPrice?.value ?? p.price?.value,
          url: p.url ? new URL(p.url, 'https://www.ajio.com').href : '',
        }))
      );
      return { results, blocked: false, status: r.status };
    },
  },
  {
    id: 'snapdeal',
    name: 'Snapdeal',
    host: 'snapdeal.com',
    searchUrl: (q) => `https://www.snapdeal.com/search?keyword=${encodeURIComponent(q)}`,
    async search(q, parseHtml) {
      const r = await fetchHtml(this.searchUrl(q), parseHtml);
      if (!r.ok) return { results: [], blocked: true, status: r.status };
      const parsed = scrapeDocument(r.doc, '/product/', r.url);
      return { results: parsed.results, blocked: parsed.blocked, status: r.status };
    },
  },
];
