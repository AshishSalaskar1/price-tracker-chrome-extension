(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (tag, attrs = {}, ...kids) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    e.append(...kids);
    return e;
  };
  const fmt = (n) => (n == null ? '—' : '₹' + Number(n).toLocaleString('en-IN'));

  // Animated area/line chart with hover tooltip. points: [{t, price}]
  function lineChart(points, { width = 300, height = 90, pad = 8, detailed = false } = {}) {
    const wrap = document.createElement('div');
    wrap.className = 'chart';
    if (!points.length) { wrap.textContent = 'No data'; return wrap; }
    const padL = detailed ? 44 : pad, padB = detailed ? 18 : pad;
    const prices = points.map((p) => p.price);
    let min = Math.min(...prices), max = Math.max(...prices);
    if (min === max) { min -= 1; max += 1; }
    const span = max - min;
    const t0 = points[0].t, t1 = points.at(-1).t || t0 + 1;
    const x = (t) => padL + (points.length === 1 ? (width - padL - pad) / 2 : ((t - t0) / ((t1 - t0) || 1)) * (width - padL - pad));
    const y = (v) => pad + (1 - (v - min) / span) * (height - pad - padB);
    const xy = points.map((p) => [x(p.t), y(p.price)]);
    // step line: prices are flat between observations
    let d = `M${xy[0][0]},${xy[0][1]}`;
    for (let i = 1; i < xy.length; i++) d += ` L${xy[i][0]},${xy[i - 1][1]} L${xy[i][0]},${xy[i][1]}`;
    const last = xy.at(-1);
    const area = `${d} L${last[0]},${height - padB} L${xy[0][0]},${height - padB} Z`;
    const falling = prices.at(-1) <= prices[0];

    const root = svg('svg', { viewBox: `0 0 ${width} ${height}`, class: 'chart-svg ' + (falling ? 'down' : 'up'), preserveAspectRatio: 'none' });
    if (detailed) {
      for (let i = 0; i <= 3; i++) {
        const v = min + (span * i) / 3, yy = y(v);
        root.append(svg('line', { x1: padL, x2: width - pad, y1: yy, y2: yy, class: 'grid' }));
        const lbl = svg('text', { x: padL - 6, y: yy + 3, class: 'axis', 'text-anchor': 'end' });
        lbl.textContent = fmt(Math.round(v));
        root.append(lbl);
      }
    }
    root.append(svg('path', { d: area, class: 'area' }));
    const line = svg('path', { d, class: 'line', fill: 'none', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' });
    root.append(line);
    root.append(svg('line', { x1: padL, x2: width - pad, y1: y(Math.min(...prices)), y2: y(Math.min(...prices)), class: 'lowline' }));
    wrap.append(root);

    const dot = document.createElement('span');
    dot.className = 'dot pulse';
    const place = (el, [px, py]) => { el.style.left = (px / width) * 100 + '%'; el.style.top = (py / height) * 100 + '%'; };
    place(dot, last);
    wrap.append(dot);

    const tip = document.createElement('div');
    tip.className = 'tip';
    wrap.append(tip);
    wrap.onmousemove = (e) => {
      const r = wrap.getBoundingClientRect();
      const px = ((e.clientX - r.left) / r.width) * width;
      let bi = 0;
      xy.forEach((p, i) => { if (Math.abs(p[0] - px) < Math.abs(xy[bi][0] - px)) bi = i; });
      place(dot, xy[bi]);
      dot.classList.remove('pulse');
      tip.textContent = `${fmt(points[bi].price)} · ${new Date(points[bi].t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
      tip.style.left = Math.min(Math.max((xy[bi][0] / width) * 100, 18), 82) + '%';
      tip.classList.add('show');
    };
    wrap.onmouseleave = () => { tip.classList.remove('show'); place(dot, last); dot.classList.add('pulse'); };

    requestAnimationFrame(() => {
      const len = line.getTotalLength?.() || 0;
      line.style.strokeDasharray = len;
      line.style.strokeDashoffset = len;
      line.getBoundingClientRect();
      line.style.transition = 'stroke-dashoffset 1s cubic-bezier(.2,.7,.2,1)';
      line.style.strokeDashoffset = 0;
    });
    return wrap;
  }

  // Horizontal bars; items: [{label, price, href?, best?, current?}]
  function barChart(items) {
    const box = document.createElement('div');
    box.className = 'bars';
    const max = Math.max(...items.map((i) => i.price));
    const min = Math.min(...items.map((i) => i.price));
    items.forEach((it, i) => {
      const row = document.createElement('div');
      row.className = 'bar-row';
      const name = document.createElement(it.href ? 'a' : 'span');
      name.className = 'bar-name';
      name.textContent = it.label;
      if (it.href) Object.assign(name, { href: it.href, target: '_blank' });
      const track = document.createElement('div');
      track.className = 'bar-track';
      const fill = document.createElement('div');
      fill.className = 'bar-fill' + (it.price === min ? ' best' : '') + (it.current ? ' current' : '');
      fill.style.transitionDelay = i * 80 + 'ms';
      track.append(fill);
      const val = document.createElement('span');
      val.className = 'bar-val';
      val.textContent = fmt(it.price);
      row.append(name, track, val);
      box.append(row);
      requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = Math.max(8, (it.price / max) * 100) + '%'; }));
    });
    return box;
  }

  // Range strip (one dot per store) + ranked list with delta vs current store
  function priceLadder(items) {
    const box = document.createElement('div');
    box.className = 'ladder';
    const prices = items.map((i) => i.price);
    const min = Math.min(...prices), max = Math.max(...prices);
    const cur = items.find((i) => i.current);
    const pos = (v) => (max === min ? 50 : 6 + ((v - min) / (max - min)) * 88);

    const strip = document.createElement('div');
    strip.className = 'strip';
    strip.innerHTML = `<div class="strip-line"></div><span class="strip-end l">${fmt(min)}</span><span class="strip-end r">${fmt(max)}</span>`;
    items.forEach((it, k) => {
      const d = document.createElement('span');
      d.className = 'strip-dot' + (it.price === min ? ' best' : '') + (it.current ? ' current' : '');
      d.title = `${it.label} · ${fmt(it.price)}`;
      d.style.left = '50%';
      d.style.transitionDelay = k * 70 + 'ms';
      strip.append(d);
      requestAnimationFrame(() => requestAnimationFrame(() => { d.style.left = pos(it.price) + '%'; d.style.opacity = 1; }));
    });
    box.append(strip);

    const list = document.createElement('div');
    list.className = 'ladder-list';
    items.forEach((it, k) => {
      const row = document.createElement('div');
      row.className = 'ladder-row' + (it.price === min ? ' best' : '') + (it.current ? ' current' : '');
      row.style.animationDelay = k * 50 + 'ms';
      const av = document.createElement('span');
      av.className = 'av';
      av.textContent = String(k + 1);
      const name = document.createElement(it.href ? 'a' : 'span');
      name.className = 'ladder-name';
      name.textContent = it.label.replace(/^www\./, '');
      if (it.href) Object.assign(name, { href: it.href, target: '_blank' });
      const tags = document.createElement('span');
      tags.className = 'ladder-tags';
      if (it.price === min) tags.innerHTML += '<span class="badge good">Lowest</span>';
      if (it.current) tags.innerHTML += '<span class="badge">Saved at</span>';
      else if (cur && it.price !== cur.price) {
        const diff = it.price - cur.price;
        tags.innerHTML += `<span class="badge ${diff < 0 ? 'good' : 'bad'}">${diff < 0 ? '−' : '+'}${fmt(Math.abs(diff))}</span>`;
      }
      const val = document.createElement('span');
      val.className = 'ladder-val';
      val.textContent = fmt(it.price);
      const stars = window.InsightsUI?.rating(it);
      row.append(av, name, ...(stars ? [stars] : []), tags, val);
      list.append(row);
    });
    box.append(list);
    return box;
  }

  // Animated number
  function countUp(el, to, format = fmt, ms = 900) {
    const start = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - start) / ms);
      el.textContent = format(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  const PATHS = {
    dashboard: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="m19 9-5 5-4-4-3 3"/>',
    settings: '<path d="M12.220 2h-.440a2 2 0 0 0-2 2v.180a2 2 0 0 1-1 1.730l-.430.250a2 2 0 0 1-2 0l-.150-.080a2 2 0 0 0-2.730.730l-.220.380a2 2 0 0 0 .730 2.730l.150.100a2 2 0 0 1 1 1.720v.510a2 2 0 0 1-1 1.740l-.150.090a2 2 0 0 0-.730 2.730l.220.380a2 2 0 0 0 2.730.730l.150-.080a2 2 0 0 1 2 0l.430.250a2 2 0 0 1 1 1.730V20a2 2 0 0 0 2 2h.440a2 2 0 0 0 2-2v-.180a2 2 0 0 1 1-1.730l.430-.250a2 2 0 0 1 2 0l.150.080a2 2 0 0 0 2.730-.730l.220-.390a2 2 0 0 0-.730-2.730l-.150-.080a2 2 0 0 1-1-1.740v-.500a2 2 0 0 1 1-1.740l.150-.090a2 2 0 0 0 .730-2.730l-.220-.380a2 2 0 0 0-2.730-.730l-.150.080a2 2 0 0 1-2 0l-.430-.250a2 2 0 0 1-1-1.730V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.5-4M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.5 4M20 20v-4h-4"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.500-3.500"/>',
    chevron: '<path d="M6 9l6 6 6-6"/>',
    trash: '<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1L5 6M10 11v6M14 11v6"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.300 21a1.940 1.940 0 0 0 3.400 0"/>',
    bookmark: '<path d="M6 4h12v17l-6-4-6 4z"/>',
    check: '<path d="M5 12l5 5 9-10"/>',
    scale: '<path d="M12 4v16M7 20h10M5 8h14M5 8l-3 7a3.500 3.500 0 0 0 6 0zM19 8l-3 7a3.500 3.500 0 0 0 6 0z"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  };
  const icon = (name, size = 16) => `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${PATHS[name]}</svg>`;

  window.Charts = { lineChart, barChart, priceLadder, countUp, fmt, icon };
})();
