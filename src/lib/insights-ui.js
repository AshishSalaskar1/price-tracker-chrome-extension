// DOM pieces for the insights features, shared by the side panel and the dashboard.
(function () {
  const { inr, discountCheck, historyFacts, localSummary, describeAlert } = window.Insights;
  const el = (tag, props = {}, ...kids) => {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...kids);
    return e;
  };
  const send = (msg) => chrome.runtime.sendMessage(msg);

  function rating(p) {
    if (!p?.rating) return null;
    const tone = p.rating >= 4 ? 'hi' : p.rating >= 3 ? 'mid' : 'lo';
    const n = p.ratingCount?.toLocaleString('en-IN');
    return el('span', { className: 'rating ' + tone, title: `${p.rating} out of 5${n ? ` · ${n} ratings` : ''}` },
      el('span', { className: 'star', textContent: '★' }),
      el('b', { textContent: p.rating.toFixed(1) }),
      n ? el('span', { className: 'cnt', textContent: n }) : '');
  }

  // v: { id, price, mrp, history, comparisons, summary, title }
  function insights(v) {
    const wrap = el('div', { className: 'insights' });
    const d = discountCheck({ price: v.price, mrp: v.mrp, history: v.history });
    if (d) {
      const icon = { inflated: '⚠', genuine: '✓', partial: '≈', unknown: 'ⓘ' }[d.verdict];
      wrap.append(el('div', { className: 'deal ' + d.verdict, textContent: `${icon} ${d.text}` }));
    }
    const facts = historyFacts(v.history, v.comparisons || []);
    if (facts && facts.checks >= 2) {
      const text = el('div', { className: 'sum-text', textContent: v.summary?.text || localSummary(facts) });
      wrap.append(el('div', { className: 'sum' }, el('span', { className: 'sum-l', textContent: 'Summary' }), text));
      if (!v.summary?.ai && v.id) {
        send({ type: 'summarize', id: v.id }).then((r) => {
          if (r?.ok && r.data.text) text.textContent = r.data.text;
        }).catch(() => {});
      }
    }
    return wrap.children.length ? wrap : null;
  }

  // Chat-style box for natural-language price alerts. ensureId() resolves the saved product id (saving it if needed).
  function alertsChat({ ensureId, alerts = [] }) {
    const box = el('div', { className: 'box alerts' });
    const list = el('div', { className: 'alert-list' });
    const log = el('div', { className: 'chat-log' });
    const input = el('input', { placeholder: 'e.g. remind me in 3 days if it goes under ₹20k', maxLength: 200 });
    const go = el('button', { className: 'primary', textContent: 'Set', type: 'submit' });
    const form = el('form', { className: 'chat-form' }, input, go);
    const title = el('div', { className: 'section-t' });
    title.innerHTML = window.Charts.icon('bell', 15);
    title.append('Price alerts');
    box.append(title, list, log, form);
    let items = alerts;

    const bubble = (cls, text) => {
      log.append(el('div', { className: 'bubble ' + cls, textContent: text }));
      log.scrollTop = log.scrollHeight;
    };
    const renderList = () => {
      list.replaceChildren();
      items.filter((a) => a.status !== 'expired').forEach((a) => {
        const rm = el('button', { className: 'x', title: 'Remove alert', ariaLabel: 'Remove alert', textContent: '×' });
        rm.onclick = async () => {
          items = items.filter((x) => x.id !== a.id);
          renderList();
          const id = await ensureId();
          send({ type: 'remove-alert', id, alertId: a.id });
        };
        list.append(el('div', { className: 'alert-item ' + a.status },
          el('span', { className: 'alert-t', textContent: describeAlert(a) }),
          a.status === 'fired' ? el('span', { className: 'badge good', textContent: 'Triggered' }) : '', rm));
      });
    };
    renderList();

    form.onsubmit = async (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      go.disabled = input.disabled = true;
      bubble('me', text);
      try {
        const id = await ensureId();
        const r = await send({ type: 'add-alert', id, text });
        if (!r.ok) throw new Error(r.error);
        items = [...items, r.data.alert];
        renderList();
        bubble('bot', `Done. ${r.data.description}.`);
      } catch (err) {
        bubble('bot err', String(err.message || err));
      }
      go.disabled = input.disabled = false;
      input.focus();
    };
    return box;
  }

  window.InsightsUI = { rating, insights, alertsChat };
})();
