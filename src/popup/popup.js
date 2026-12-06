const $ = (id) => document.getElementById(id);
const { fmt, lineChart, countUp, icon } = window.Charts;
let product = null;
let comparison = null;

$('dash').innerHTML = icon('dashboard', 17);
$('settings').innerHTML = icon('settings', 17);
const setBtn = (id, ic, text) => { $(id).innerHTML = icon(ic) + text; };
setBtn('compare', 'scale', 'Compare prices');
setBtn('save', 'bookmark', 'Save');
$('settings').onclick = () => chrome.runtime.openOptionsPage();
$('dash').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('dashboard/dashboard.html') });

const productId = (u) => {
  const x = new URL(u);
  return x.origin + x.pathname;
};

const setProgress = (k) => {
  $('progress').classList.toggle('on', k > 0 && k < 1);
  $('progress').firstElementChild.style.width = k * 100 + '%';
};

async function init() {
  product = null;
  comparison = null;
  $('results').innerHTML = '';
  $('summary').innerHTML = '';
  $('hist').innerHTML = '';
  $('status').textContent = '';
  setProgress(0);
  $('compare').disabled = true;
  $('save').disabled = true;
  setBtn('save', 'bookmark', 'Save');
  $('product').innerHTML = '<div class="card"><div class="skeleton" style="width:64px;height:64px"></div><div class="grow"><div class="skeleton" style="height:14px;margin-bottom:8px"></div><div class="skeleton" style="height:14px;width:40%"></div></div></div>';
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['lib/extract.js'] });
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => window.extractProduct(document, location.href),
    });
    product = result;
  } catch {
    $('product').innerHTML = '<div class="card"><span style="font-size:28px">🛍️</span><div class="sub">Open a product page to use this extension.</div></div>';
    return;
  }
  $('product').innerHTML = `<div class="card">${product.image ? `<img src="${product.image}">` : ''}<div class="grow"><div class="title"></div><div class="price" id="pprice">${fmt(product.price)}</div></div></div>`;
  $('product').querySelector('.title').textContent = product.title;
  if (product.price != null) countUp($('pprice'), product.price);
  $('compare').disabled = false;
  $('save').disabled = false;
  const { products = {} } = await chrome.storage.local.get('products');
  const saved = products[productId(product.url)];
  if (saved) {
    setBtn('save', 'check', 'Saved');
    showHistory(saved.history);
  }
}

function showHistory(history) {
  $('hist').innerHTML = '';
  if (!history || history.length < 2) return;
  const prices = history.map((h) => h.price);
  const box = document.createElement('div');
  box.className = 'mini-hist';
  const delta = prices.at(-1) - prices[0];
  const pct = prices[0] ? Math.abs(delta / prices[0] * 100).toFixed(1) : 0;
  box.innerHTML = `<div class="top" style="display:flex;justify-content:space-between;margin-bottom:6px"><span class="sub"><b>Price history</b> · low ${fmt(Math.min(...prices))}</span><span class="badge ${delta <= 0 ? 'good' : 'bad'}">${delta <= 0 ? '▼' : '▲'} ${pct}%</span></div>`;
  box.append(lineChart(history, { width: 340, height: 80 }));
  $('hist').append(box);
}

const siteRow = (name, href, i) => {
  const div = document.createElement('div');
  div.className = 'result';
  div.style.animationDelay = i * 60 + 'ms';
  const top = Object.assign(document.createElement('div'), { className: 'top' });
  const a = Object.assign(document.createElement('a'), { target: '_blank', textContent: name, href, className: 'store' });
  const info = Object.assign(document.createElement('div'), { className: 'sub', innerHTML: '<span class="spinner"></span>Searching…' });
  const badges = Object.assign(document.createElement('div'), { className: 'badges' });
  top.append(a);
  div.append(top, info, badges);
  $('results').append(div);
  return { div, a, top, info, badges };
};

$('compare').onclick = async () => {
  $('status').innerHTML = '<span class="spinner"></span>Analyzing product…';
  $('results').innerHTML = '';
  $('summary').innerHTML = '';
  setProgress(0.08);
  $('compare').disabled = true;
  const planned = await chrome.runtime.sendMessage({ type: 'plan', product });
  if (!planned.ok) { $('status').textContent = 'Error: ' + planned.error; $('compare').disabled = false; setProgress(0); return; }
  const { query, spec, usedAI, sites } = planned.data;
  $('status').textContent = `Query: "${query}" · ${usedAI ? 'AI matching' : 'Smart matching (configure AI in ⚙️ for best accuracy)'}`;
  const collected = [];
  comparison = { query, results: collected };
  let done = 0;
  const rows = [];
  await Promise.all(sites.map(async (s, i) => {
    const row = siteRow(s.name, s.searchUrl, i);
    const res = await chrome.runtime.sendMessage({ type: 'compare-site', siteId: s.id, spec, product });
    const r = res.ok ? res.data : { site: s.name, searchUrl: s.searchUrl, error: res.error };
    setProgress(0.1 + (0.9 * ++done) / sites.length);
    row.a.href = r.url || r.searchUrl || s.searchUrl;
    row.info.textContent = '';
    if (r.error) {
      row.div.classList.add('failed');
      row.info.className = 'sub';
      row.info.textContent = r.error;
      row.info.title = r.error;
      row.div.dataset.price = '';
      return;
    }
    collected.push({ ...r });
    rows.push({ row, r });
    row.div.dataset.price = r.price;
    row.info.className = '';
    row.info.title = r.title;
    row.info.append(
      Object.assign(document.createElement('div'), { className: 'price', textContent: fmt(r.price) }),
      Object.assign(document.createElement('div'), { className: 'sub', textContent: r.note || r.title })
    );
  }));
  [...$('results').children]
    .sort((a, b) => (Number(a.dataset.price) || 1e12) - (Number(b.dataset.price) || 1e12))
    .forEach((n) => $('results').append(n));

  if (rows.length) {
    const best = Math.min(...rows.map((x) => x.r.price));
    const max = Math.max(...rows.map((x) => x.r.price), product.price || 0);
    rows.forEach(({ row, r }) => {
      const meter = document.createElement('div');
      meter.className = 'meter';
      meter.innerHTML = '<i></i>';
      row.div.insertBefore(meter, row.badges);
      requestAnimationFrame(() => requestAnimationFrame(() => { meter.firstChild.style.width = Math.max(6, (r.price / max) * 100) + '%'; }));
      if (r.price === best) {
        row.div.classList.add('best');
        row.badges.append(Object.assign(document.createElement('span'), { className: 'badge good', textContent: '★ Best' }));
      }
      if (product.price) {
        const diff = r.price - product.price;
        if (diff !== 0) {
          row.badges.append(Object.assign(document.createElement('span'), {
            className: 'badge ' + (diff < 0 ? 'good' : 'bad'),
            textContent: (diff < 0 ? '▼ ' : '▲ ') + fmt(Math.abs(diff)),
          }));
        }
      }
    });
    const save = product.price ? product.price - best : 0;
    $('summary').innerHTML = save > 0
      ? `<div class="summary">🎉 You could save <b id="sv">${fmt(0)}</b><div style="opacity:.85;font-size:12px">by buying from ${rows.find((x) => x.r.price === best).r.site}</div></div>`
      : `<div class="summary" style="background:linear-gradient(135deg,#0fa968,#4fd1a5)">✅ This page already has the best price${product.price ? '' : ' we found'}!</div>`;
    if (save > 0) countUp($('sv'), save);
  }
  setProgress(1);
  setTimeout(() => setProgress(0), 500);
  $('status').textContent = `Query: "${query}" · Found ${collected.length} of ${sites.length} stores.`;
  $('compare').disabled = false;
};

$('save').onclick = async () => {
  const { products = {} } = await chrome.storage.local.get('products');
  const id = productId(product.url);
  const now = Date.now();
  const existing = products[id];
  products[id] = {
    id,
    url: product.url,
    title: product.title,
    image: product.image,
    site: new URL(product.url).hostname,
    savedAt: existing?.savedAt || now,
    history: existing?.history || (product.price != null ? [{ t: now, price: product.price }] : []),
    comparisons: comparison ? comparison.results.filter((r) => !r.error).map((r) => ({ ...r, t: now })) : existing?.comparisons || [],
  };
  await chrome.storage.local.set({ products });
  setBtn('save', 'check', 'Saved');
  $('save').animate([{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { duration: 300 });
};

let timer;
const reinit = () => { clearTimeout(timer); timer = setTimeout(init, 400); };
chrome.tabs.onActivated.addListener(reinit);
chrome.tabs.onUpdated.addListener((_id, info, tab) => { if (info.status === 'complete' && tab.active) reinit(); });

init();
