const parseHtml = (html) =>
  new DOMParser().parseFromString(
    html.replace(/([\s"'/])on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '$1'),
    'text/html'
  );

chrome.runtime.onMessage.addListener((msg, _s, sendResponse) => {
  if (msg.target !== 'offscreen') return;
  (async () => {
    if (msg.type === 'search-site') {
      const site = SITES.find((s) => s.id === msg.siteId);
      if (!site) throw new Error(`Unknown site: ${msg.siteId}`);
      const out = await site.search(msg.query, parseHtml);
      return { ok: true, ...out };
    }
    if (msg.type === 'parse-product') {
      const doc = parseHtml(msg.html);
      return { ok: true, product: extractProduct(doc, msg.url) };
    }
  })()
    .then(sendResponse)
    .catch((e) => sendResponse({ ok: false, error: String(e.message || e) }));
  return true;
});
