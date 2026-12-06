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

function renderStats(items) {
  const s = items.map(stats);
  const drops = s.filter((x) => x.change < 0).length;
  const saved = s.reduce((a, x) => a + Math.max(0, -x.change), 0);
  const potential = s.reduce((a, x) => a + (x.cheapestElsewhere != null && x.cur != null ? Math.max(0, x.cur - x.cheapestElsewhere) : 0), 0);
  const tiles = [
    ['Products tracked', items.length, (n) => n, ''],
    ['Price drops', drops, (n) => n, 'good'],
    ['Saved since tracking', saved, fmt, 'good'],
    ['Potential savings elsewhere', potential, fmt, 'good'],
  ];
  $('stats').innerHTML = '';
  tiles.forEach(([label, val, f, cls], i) => {
    const num = el('div', { className: 'num ' + cls, textContent: f(0) });
    $('stats').append(el('div', { className: 'stat', style: `animation-delay:${i * 70}ms` }, el('div', { className: 'lbl', textContent: label }), num));
    countUp(num, val, f);
  });
}

function card(p, i, rerender) {
  const st = stats(p);
  const pc = el('div', { className: 'pcard', style: `animation-delay:${Math.min(i, 10) * 60}ms` });

  const trend = st.change === 0
    ? el('span', { className: 'badge', textContent: '– no change' })
    : el('span', { className: 'badge ' + (st.change < 0 ? 'good' : 'bad'), textContent: `${st.change < 0 ? '▼' : '▲'} ${fmt(Math.abs(st.change))} (${Math.abs((st.change / st.first) * 100).toFixed(1)}%)` });
  const isLow = st.cur != null && st.cur === st.best && st.prices.length > 1;

  const toggle = el('div', { className: 'toggle' });
  toggle.innerHTML = icon('chevron', 18);
  const head = el('div', { className: 'head' },
    p.image ? el('img', { src: p.image }) : '',
    el('div', { className: 'grow' },
      el('div', { className: 'title', textContent: p.title }),
      el('div', { className: 'now' }, el('div', { className: 'price', textContent: fmt(st.cur) }), trend, isLow ? el('span', { className: 'badge good', textContent: '★ All-time low' }) : ''),
    ),
    st.prices.length > 1 ? el('div', { className: 'mini' }, lineChart(p.history, { width: 90, height: 34, pad: 3 })) : '',
    toggle);
  pc.append(head);

  const bodyPad = el('div', { className: 'body-pad' });
  pc.append(el('div', { className: 'body' }, el('div', { className: 'body-in' }, bodyPad)));

  let built = false;
  const build = () => {
    built = true;
    bodyPad.append(el('div', { className: 'chips' },
      el('a', { className: 'chip', href: p.url, target: '_blank', innerHTML: icon('external', 11) + ' ' + p.site }),
      el('span', { className: 'chip', textContent: 'Saved ' + new Date(p.savedAt).toLocaleDateString() }),
      el('span', { className: 'chip' }, 'Lowest ', el('b', { textContent: fmt(st.best) })),
      el('span', { className: 'chip' }, 'Highest ', el('b', { textContent: fmt(st.high) })),
      el('span', { className: 'chip' }, el('b', { textContent: st.prices.length }), ' checks')));

    if (st.prices.length) {
      bodyPad.append(el('div', {}, el('div', { className: 'section-t', textContent: 'Price history' }), lineChart(p.history, { width: 420, height: 130, detailed: true })));
    }

    const bars = [];
    if (st.cur != null) bars.push({ label: p.site.replace(/^www\./, ''), price: st.cur, current: true });
    (p.comparisons || []).forEach((c) => c.price != null && bars.push({ label: c.site, price: c.price, href: c.url }));
    if (bars.length > 1) {
      bars.sort((a, b) => a.price - b.price);
      bodyPad.append(el('div', {}, el('div', { className: 'section-t', textContent: 'Store comparison' }), priceLadder(bars)));
    }

    const refresh = el('button', { innerHTML: icon('refresh', 14) + 'Refresh' });
    refresh.onclick = async () => {
      refresh.innerHTML = '<span class="spinner"></span>Checking';
      refresh.disabled = true;
      const r = await chrome.runtime.sendMessage({ type: 'refresh', id: p.id });
      if (!r.ok) alert('Could not fetch price: ' + r.error);
      openIds.add(p.id);
      rerender();
    };
    const del = el('button', { innerHTML: icon('trash', 14) + 'Delete', className: 'danger' });
    del.onclick = async () => {
      const { products: all = {} } = await chrome.storage.local.get('products');
      delete all[p.id];
      await chrome.storage.local.set({ products: all });
      pc.style.transition = 'opacity .25s, transform .25s';
      pc.style.opacity = 0;
      pc.style.transform = 'scale(.95)';
      setTimeout(rerender, 250);
    };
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
  renderStats(all);
  const q = $('q').value.trim().toLowerCase();
  const items = all.filter((p) => !q || (p.title + p.site).toLowerCase().includes(q)).sort(sorters[$('sort').value]);
  const list = $('list');
  list.innerHTML = '';
  if (!items.length) {
    list.style.display = 'block';
    list.append(el('div', { className: 'empty' }, el('div', { className: 'big', textContent: all.length ? '🔍' : '🛒' }), el('p', { textContent: all.length ? 'No matches.' : 'Nothing saved yet. Open a product page and hit Save.' })));
    return;
  }
  list.style.display = '';
  items.forEach((p, i) => list.append(card(p, i, render)));
}

$('refresh-all').innerHTML = icon('refresh', 14) + 'Refresh all';
$('q').oninput = render;
$('sort').onchange = render;
$('refresh-all').onclick = async () => {
  const b = $('refresh-all');
  b.disabled = true;
  b.innerHTML = '<span class="spinner"></span>Refreshing';
  const { products = {} } = await chrome.storage.local.get('products');
  await Promise.all(Object.keys(products).map((id) => chrome.runtime.sendMessage({ type: 'refresh', id }).catch(() => {})));
  b.disabled = false;
  b.innerHTML = icon('refresh', 14) + 'Refresh all';
  render();
};
render();
