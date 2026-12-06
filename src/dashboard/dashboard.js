const { fmt, lineChart, barChart, priceLadder, countUp, icon } = window.Charts;
const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
const $ = (id) => document.getElementById(id);

const stats = (p) => {
  const prices = p.history.map((h) => h.price);
  const cur = prices.at(-1);
  const first = prices[0];
  const best = prices.length ? Math.min(...prices) : null;
  const other = (p.comparisons || []).map((c) => c.price).filter((x) => x != null);
  const cheapestElsewhere = other.length ? Math.min(...other) : null;
  return { prices, cur, first, best, high: prices.length ? Math.max(...prices) : null, change: cur != null && first ? cur - first : 0, cheapestElsewhere };
};

function impulseBadge(im) {
  const left = Math.ceil((im.until - Date.now()) / 86400000);
  const [text, cls] = im.status === 'needed' ? ['Decided: needed', 'badge good'] : im.status === 'skipped' ? ['Skipped ✓', 'badge good'] : left > 0 ? [`🛍️ Impulse · ${left}d left`, 'badge imp'] : ['🛍️ Decide now', 'badge imp due'];
  return el('span', { className: cls, textContent: text });
}

let tab = 'all';

function card(p, i, rerender) {
  const st = stats(p);
  const pc = el('div', { className: 'pcard', style: `animation-delay:${Math.min(i, 10) * 60}ms` });

  const trend = st.change === 0
    ? el('span', { className: 'badge', textContent: 'No change' })
    : el('span', { className: 'badge ' + (st.change < 0 ? 'good' : 'bad'), textContent: `${st.change < 0 ? '−' : '+'}${fmt(Math.abs(st.change))} (${Math.abs((st.change / st.first) * 100).toFixed(1)}%)` });
  const isLow = st.cur != null && st.cur === st.best && st.prices.length > 1;

  const toggle = el('div', { className: 'toggle' });
  toggle.innerHTML = icon('chevron', 18);
  const quick = el('button', { className: 'quick', title: 'Fetch latest price', ariaLabel: 'Fetch latest price' });
  quick.innerHTML = icon('refresh', 15);
  const doRefresh = async () => {
    quick.classList.add('spin');
    quick.disabled = true;
    const r = await chrome.runtime.sendMessage({ type: 'refresh', id: p.id });
    if (!r.ok) alert('Could not fetch price: ' + r.error);
    openIds.add(p.id);
    rerender();
  };
  quick.onclick = (e) => { e.stopPropagation(); doRefresh(); };
  const remove = async () => {
    const { products: all = {} } = await chrome.storage.local.get('products');
    delete all[p.id];
    await chrome.storage.local.set({ products: all });
    pc.style.transition = 'opacity .25s, transform .25s';
    pc.style.opacity = 0;
    pc.style.transform = 'scale(.95)';
    setTimeout(rerender, 250);
  };
  const trash = el('button', { className: 'quick del', title: 'Delete', ariaLabel: 'Delete' });
  trash.innerHTML = icon('trash', 15);
  trash.onclick = (e) => { e.stopPropagation(); if (confirm('Delete this tracked product?')) remove(); };
  const head = el('div', { className: 'head' },
    p.image ? el('img', { src: p.image }) : '',
    el('div', { className: 'grow' },
      el('div', { className: 'title', textContent: p.title }),
      el('div', { className: 'now' }, el('div', { className: 'price', textContent: fmt(st.cur) }), trend, isLow ? el('span', { className: 'badge good', textContent: 'All-time low' }) : '',
      p.impulse ? impulseBadge(p.impulse) : '', InsightsUI.rating(p) || ''),
    ),
    st.prices.length > 1 ? el('div', { className: 'mini' }, lineChart(p.history, { width: 90, height: 34, pad: 3 })) : '',
    quick, trash, toggle);
  pc.append(head);

  const bodyPad = el('div', { className: 'body-pad' });
  pc.append(el('div', { className: 'body' }, el('div', { className: 'body-in' }, bodyPad)));

  let built = false;
  const build = () => {
    built = true;
    bodyPad.append(el('div', { className: 'chips' },
      el('a', { className: 'chip', href: p.url, target: '_blank', textContent: p.site }),
      el('span', { className: 'chip', textContent: 'Saved ' + new Date(p.savedAt).toLocaleDateString() }),
      el('span', { className: 'chip' }, 'Lowest ', el('b', { textContent: fmt(st.best) })),
      el('span', { className: 'chip' }, 'Highest ', el('b', { textContent: fmt(st.high) })),
      el('span', { className: 'chip' }, el('b', { textContent: st.prices.length }), ' checks')));

    const ins = InsightsUI.insights({ id: p.id, price: st.cur, mrp: p.mrp, history: p.history, comparisons: p.comparisons, summary: p.summary });
    if (ins) bodyPad.append(ins);

    if (st.prices.length) {
      bodyPad.append(el('div', { className: 'box' }, el('div', { className: 'section-t', textContent: 'Price history' }), lineChart(p.history, { width: 420, height: 130, detailed: true })));
    }

    const bars = [];
    if (st.cur != null) bars.push({ label: p.site.replace(/^www\./, ''), price: st.cur, current: true, rating: p.rating, ratingCount: p.ratingCount });
    (p.comparisons || []).forEach((c) => c.price != null && bars.push({ label: c.site, price: c.price, href: c.url, rating: c.rating, ratingCount: c.ratingCount }));
    if (bars.length > 1) {
      bars.sort((a, b) => a.price - b.price);
      bodyPad.append(el('div', { className: 'box flush' }, el('div', { className: 'section-t', textContent: 'Store comparison' }), priceLadder(bars)));
    }

    bodyPad.append(InsightsUI.alertsChat({ ensureId: async () => p.id, alerts: p.alerts || [] }));

    const refresh = el('button', { textContent: 'Fetch latest price' });
    refresh.onclick = () => { refresh.innerHTML = '<span class="spinner"></span>Fetching'; refresh.disabled = true; doRefresh(); };
    const del = el('button', { textContent: 'Delete', className: 'danger' });
    del.onclick = remove;
    bodyPad.append(el('div', { className: 'actions' }, refresh, del));
  };

  const setOpen = (open) => {
    if (open && !built) build();
    pc.classList.toggle('open', open);
    open ? openIds.add(p.id) : openIds.delete(p.id);
  };
  head.onclick = (e) => { if (e.target.closest('a')) return; setOpen(!pc.classList.contains('open')); };
  if (openIds.has(p.id)) { build(); pc.classList.add('open'); }
  return pc;
}

const openIds = new Set();

const sorters = {
  recent: (a, b) => b.savedAt - a.savedAt,
  drop: (a, b) => stats(a).change - stats(b).change,
  low: (a, b) => (stats(a).cur ?? 1e12) - (stats(b).cur ?? 1e12),
  high: (a, b) => (stats(b).cur ?? 0) - (stats(a).cur ?? 0),
};

async function render() {
  const { products = {} } = await chrome.storage.local.get('products');
  const all = Object.values(products);
  const q = $('q').value.trim().toLowerCase();
  const impulses = all.filter((p) => p.impulse);
  $('imp-count').textContent = impulses.length ? `(${impulses.length})` : '';
  const pool = tab === 'impulse' ? impulses : all;
  const items = pool.filter((p) => !q || (p.title + p.site).toLowerCase().includes(q)).sort(sorters[$('sort').value]);
  const list = $('list');
  list.innerHTML = '';
  if (!items.length) {
    list.style.display = 'block';
    list.append(el('div', { className: 'empty' }, el('p', { textContent: pool.length ? 'No matches.' : tab === 'impulse' ? 'No impulse buys yet. Use "Impulse buy" in the side panel on a product page.' : 'Nothing saved yet. Open a product page and hit Save.' })));
    return;
  }
  list.style.display = '';
  items.forEach((p, i) => list.append(card(p, i, render)));
}

$('refresh-all').innerHTML = icon('refresh', 15) + 'Fetch latest prices';
document.querySelectorAll('.tab').forEach((b) => {
  b.onclick = () => {
    tab = b.dataset.tab;
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('on', x === b));
    render();
  };
});
$('q').oninput = render;
$('sort').onchange = render;
$('refresh-all').onclick = async () => {
  const b = $('refresh-all');
  b.disabled = true;
  b.innerHTML = icon('refresh', 15) + 'Fetching…';
  b.classList.add('spin');
  const { products = {} } = await chrome.storage.local.get('products');
  await Promise.all(Object.keys(products).map((id) => chrome.runtime.sendMessage({ type: 'refresh', id }).catch(() => {})));
  b.disabled = false;
  b.classList.remove('spin');
  b.innerHTML = icon('refresh', 15) + 'Fetch latest prices';
  render();
};
render();
