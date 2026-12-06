// Shows a cooling-off reminder on product pages that match an item marked as an impulse buy.
(() => {
  if (window.__impulseGuard) return;
  window.__impulseGuard = true;

  const DAY = 86400000;
  const HOST_ID = 'lpc-impulse-host';
  let lastUrl = '';
  let pending = '';

  const css = `
    :host { all: initial; }
    .scrim { position: fixed; inset: 0; z-index: 2147483647; display: grid; place-items: center; padding: 20px; box-sizing: border-box; background: rgba(18,12,32,.72); backdrop-filter: blur(14px) saturate(.8); animation: fade .35s ease both; }
    .scrim.out { animation: fade .3s ease reverse both; }
    .card { width: min(540px, 100%); box-sizing: border-box; font: 14px/1.45 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; color: #1a1a1f; background: #fff; border-radius: 18px; overflow: hidden; box-shadow: 0 24px 60px -12px rgba(30,10,60,.45), 0 0 0 1px rgba(0,0,0,.06); animation: in .6s cubic-bezier(.2,1.2,.3,1) both; }
    .top { position: relative; overflow: hidden; text-align: center; padding: 18px 26px 20px; color: #fff; background: linear-gradient(120deg, #ff5f6d, #ff9966 55%, #ffc371); background-size: 200% 200%; animation: flow 6s ease-in-out infinite; }
    .card.done .top { background: linear-gradient(120deg, #6a5af9, #8e6bff 55%, #c471ed); }
    .stage { position: relative; width: 260px; height: 195px; margin: 0 auto 4px; }
    .stage svg { width: 100%; height: 100%; overflow: visible; }
    .stage svg * { transform-box: fill-box; transform-origin: center; }
    .char { animation: bounce 1.2s ease-in-out infinite; }
    .bag { animation: sway 1.2s ease-in-out infinite; transform-origin: 50% 20%; }
    .eye { animation: blink 3.4s infinite; }
    .sweat { animation: drip 1.8s ease-in infinite; }
    .think { animation: floaty 2.6s ease-in-out infinite; }
    .think text { animation: pulse 1.3s ease-in-out infinite; }
    .shadow { animation: shadow 1.2s ease-in-out infinite; }
    .coin { position: absolute; bottom: 0; font-size: 20px; opacity: 0; animation: rise 3.2s ease-in infinite; }
    .coin.c1 { left: 6%; animation-delay: 0s; } .coin.c2 { left: 88%; animation-delay: 1.1s; } .coin.c3 { left: 22%; animation-delay: 2.1s; }
    h2 { margin: 0; font-size: 24px; line-height: 1.2; font-weight: 800; letter-spacing: -.01em; }
    .tag { margin-top: 4px; font-size: 13.5px; opacity: .95; }
    .x { position: absolute; top: 8px; right: 10px; width: 26px; height: 26px; border: 0; border-radius: 50%; background: rgba(255,255,255,.22); color: #fff; font-size: 16px; line-height: 1; cursor: pointer; }
    .x:hover { background: rgba(255,255,255,.38); }
    .body { padding: 18px 22px 20px; }
    .item { display: flex; gap: 10px; align-items: center; padding: 8px 10px; margin-bottom: 12px; border-radius: 12px; background: #f6f5fa; }
    .item img { width: 38px; height: 38px; object-fit: contain; border-radius: 8px; background: #fff; flex: none; }
    .item span { font-size: 12.5px; font-weight: 600; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    p { margin: 0 0 12px; color: #3b3b46; }
    p b { color: #1a1a1f; }
    .bar { height: 8px; border-radius: 99px; background: #eceaf4; overflow: hidden; }
    .bar i { display: block; height: 100%; width: 0; border-radius: 99px; background: linear-gradient(90deg, #ff5f6d, #ffc371); animation: fill 1.2s .4s cubic-bezier(.2,.8,.2,1) forwards; }
    .card.done .bar i { background: linear-gradient(90deg, #6a5af9, #c471ed); }
    .meta { display: flex; justify-content: space-between; margin: 6px 0 14px; font-size: 11.5px; color: #6b6b78; }
    .btns { display: flex; gap: 8px; }
    button.b { flex: 1; padding: 11px 10px; border: 0; border-radius: 10px; font: inherit; font-weight: 700; cursor: pointer; transition: transform .12s, filter .15s; }
    button.b:disabled { opacity: .55; cursor: not-allowed; transform: none; }
    button.b:hover:not(:disabled) { transform: translateY(-1px); filter: brightness(.96); }
    .pri { color: #fff; background: #1a1a1f; }
    .sec { color: #1a1a1f; background: #eceaf4; }
    .link { display: block; margin: 22px auto 0; padding: 2px 4px; border: 0; background: none; color: #b4b4bd; font: inherit; font-size: 9px; cursor: pointer; }
    .link:hover { color: #8a8a96; }
    @keyframes in { from { opacity: 0; transform: translateY(-30px) scale(.92); } to { opacity: 1; transform: none; } }
    @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
    @keyframes bounce { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-7px); } }
    @keyframes sway { 0%,100% { transform: rotate(-3deg); } 50% { transform: rotate(3deg); } }
    @keyframes blink { 0%,92%,100% { transform: scaleY(1); } 95% { transform: scaleY(.1); } }
    @keyframes drip { 0% { transform: translateY(-4px); opacity: 0; } 25% { opacity: 1; } 100% { transform: translateY(16px); opacity: 0; } }
    @keyframes floaty { 0%,100% { transform: translateY(0) rotate(-2deg); } 50% { transform: translateY(-6px) rotate(2deg); } }
    @keyframes pulse { 0%,100% { transform: scale(1); } 50% { transform: scale(1.25); } }
    @keyframes shadow { 0%,100% { transform: scaleX(1); opacity: .9; } 50% { transform: scaleX(.8); opacity: .6; } }
    @keyframes rise { 0% { transform: translateY(0) rotate(0); opacity: 0; } 15% { opacity: .9; } 100% { transform: translateY(-150px) rotate(25deg); opacity: 0; } }
    @keyframes wob { 0%,100% { transform: rotate(-8deg); } 50% { transform: rotate(10deg) scale(1.08); } }
    @keyframes flow { 0%,100% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } }
    @keyframes fill { to { width: var(--w); } }
    @media (prefers-reduced-motion: reduce) { * { animation-duration: .01s !important; animation-iteration-count: 1 !important; } }
  `;

  const h = (tag, props = {}, ...kids) => {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...kids);
    return e;
  };
  const send = (msg) => chrome.runtime.sendMessage(msg).then((r) => (r?.ok ? r.data : null)).catch(() => null);

  // A worried little shopper hugging a bag; `done` swaps the worry for a flat, thinking face.
  function character(done) {
    const brows = done ? 'M83 41 l12 -1 M117 41 l-12 -1' : 'M83 42 l12 -4 M117 42 l-12 -4';
    const mouth = done ? 'M94 63 h12' : 'M93 64 q7 -6 14 0';
    return `<svg viewBox="0 0 220 165" aria-hidden="true">
      <ellipse class="shadow" cx="100" cy="158" rx="40" ry="6" fill="rgba(0,0,0,.2)"/>
      <g class="char">
        <rect x="82" y="118" width="13" height="32" rx="6.5" fill="#34345a"/><rect x="105" y="118" width="13" height="32" rx="6.5" fill="#34345a"/>
        <rect x="72" y="76" width="56" height="52" rx="22" fill="#fff"/>
        <circle cx="100" cy="50" r="29" fill="#ffd9b8"/>
        <path d="M71 47 a29 29 0 0 1 58 0 q-15 -11 -29 -9 q-14 -2 -29 9z" fill="#3b2a20"/>
        <ellipse class="eye" cx="90" cy="52" rx="3.5" ry="4.6" fill="#222"/><ellipse class="eye" cx="110" cy="52" rx="3.5" ry="4.6" fill="#222"/>
        <path d="${brows}" stroke="#3b2a20" stroke-width="2.6" stroke-linecap="round" fill="none"/>
        <path d="${mouth}" stroke="#222" stroke-width="2.6" stroke-linecap="round" fill="none"/>
        ${done ? '' : '<path class="sweat" d="M130 40 q5 8 0 12 q-5 -4 0 -12z" fill="#6cc3ff"/>'}
        <g class="bag">
          <rect x="77" y="94" width="46" height="42" rx="7" fill="#ff5f6d"/>
          <path d="M89 94 q0 -15 11 -15 q11 0 11 15" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round"/>
          <text x="100" y="124" text-anchor="middle" font-size="20" font-weight="800" fill="#fff" font-family="system-ui,sans-serif">₹</text>
        </g>
        <path d="M74 88 q-12 20 14 34" stroke="#ffd9b8" stroke-width="9" stroke-linecap="round" fill="none"/>
        <path d="M126 88 q12 20 -14 34" stroke="#ffd9b8" stroke-width="9" stroke-linecap="round" fill="none"/>
      </g>
      <g class="think">
        <circle cx="146" cy="52" r="3" fill="#fff"/><circle cx="156" cy="40" r="5" fill="#fff"/>
        <ellipse cx="180" cy="18" rx="36" ry="19" fill="#fff"/>
        <text x="180" y="24" text-anchor="middle" font-size="${done ? 15 : 17}" font-weight="800" fill="#ff5f6d" font-family="system-ui,sans-serif">${done ? 'Still?' : 'Need?'}</text>
      </g>
    </svg>`;
  }

  function close(host, scrim) {
    scrim.classList.add('out');
    document.documentElement.style.overflow = prevOverflow;
    document.body.inert = false;
    setTimeout(() => host.remove(), 300);
  }
  let prevOverflow = '';

  function show(m) {
    document.getElementById(HOST_ID)?.remove();
    document.body.inert = false;
    const now = Date.now();
    const done = now >= m.until;
    const elapsed = Math.min(m.days, Math.max(0, Math.floor((now - m.startedAt) / DAY) + 1));
    const left = Math.max(0, Math.ceil((m.until - now) / DAY));
    const pct = done ? 100 : Math.min(100, Math.max(4, ((now - m.startedAt) / (m.until - m.startedAt)) * 100));

    const host = h('div', { id: HOST_ID });
    const root = host.attachShadow({ mode: 'open' });
    const card = h('div', { className: 'card' + (done ? ' done' : ''), role: 'alertdialog', ariaLabel: 'Impulse buy reminder' });

    const stage = h('div', { className: 'stage' });
    stage.innerHTML = character(done) + '<span class="coin c1">💸</span><span class="coin c2">💸</span><span class="coin c3">💸</span>';
    const top = h('div', { className: 'top' }, stage,
      h('h2', { textContent: done ? 'Cooling-off is over' : 'Hold on — impulse buy!' }),
      h('div', { className: 'tag', textContent: done ? 'Time to decide honestly.' : 'You flagged this as an impulse purchase.' }));

    const item = h('div', { className: 'item' }, m.image ? h('img', { src: m.image, alt: '' }) : '', h('span', { textContent: m.title }));
    const text = h('p', {});
    text.innerHTML = done
      ? `Your <b>${m.days}-day</b> wait has ended. <b>Do you really still need this?</b>`
      : `You marked this on <b>${new Date(m.startedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</b>. Give it ${m.days} days, then <b>check if you really need it</b>.`;
    const bar = h('div', { className: 'bar' }, h('i'));
    bar.firstChild.style.setProperty('--w', pct + '%');
    const meta = h('div', { className: 'meta' },
      h('span', { textContent: done ? `${m.days} of ${m.days} days` : `Day ${elapsed} of ${m.days}` }),
      h('span', { textContent: done ? 'Decide now' : `${left} day${left === 1 ? '' : 's'} left` }));

    const resolve = (status) => { send({ type: 'resolve-impulse', id: m.id, status }); close(host, scrim); };
    const btns = h('div', { className: 'btns' });
    if (done) {
      const yes = h('button', { className: 'b sec', textContent: 'Yes, I need it' });
      const no = h('button', { className: 'b pri', textContent: 'No, skip it' });
      yes.onclick = () => resolve('needed');
      no.onclick = () => resolve('skipped');
      btns.append(yes, no);
    } else {
      const wait = h('button', { className: 'b pri', textContent: 'I\'ll wait', disabled: true });
      let n = 3;
      wait.textContent = `I'll wait (${n})`;
      const tick = setInterval(() => {
        if (--n > 0) wait.textContent = `I'll wait (${n})`;
        else { wait.textContent = 'I\'ll wait'; wait.disabled = false; clearInterval(tick); }
      }, 1000);
      wait.onclick = () => close(host, scrim);
      btns.append(wait);
    }
    const body = h('div', { className: 'body' }, item, text, bar, meta, btns);
    if (!done) {
      const need = h('button', { className: 'link', textContent: 'actually i need it now' });
      need.onclick = () => resolve('needed');
      body.append(need);
    }
    card.append(top, body);
    const scrim = h('div', { className: 'scrim' }, card);
    root.append(h('style', { textContent: css }), scrim);
    prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.body.inert = true;
    document.documentElement.append(host);
  }

  async function check() {
    pending = '';
    if (location.href === lastUrl) return;
    lastUrl = location.href;
    if (document.getElementById(HOST_ID)) { document.getElementById(HOST_ID).remove(); document.body.inert = false; document.documentElement.style.overflow = prevOverflow; }
    if (/\/(search|searchB|s)(\/|\?|$)|[?&](q|k|keyword|text)=/i.test(location.pathname + location.search)) return;
    let product;
    try { product = window.extractProduct(document, location.href); } catch { return; }
    if (!product?.title || product.price == null) return;
    const m = await send({ type: 'impulse-check', url: location.href, title: product.title, price: product.price });
    if (m && lastUrl === location.href) show(m);
  }

  // Store sites are SPAs: re-check whenever the URL changes, after the page has had time to render.
  const run = () => { pending = location.href; setTimeout(check, 1200); };
  run();
  setInterval(() => { if (location.href !== lastUrl && location.href !== pending) run(); }, 1000);
})();
