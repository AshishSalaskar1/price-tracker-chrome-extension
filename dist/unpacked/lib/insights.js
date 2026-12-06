// Pure helpers shared by the service worker and the UI pages (no DOM / chrome.* access).
(function (root) {
  const DAY = 86400000;
  const inr = (n) => (n == null ? '–' : '₹' + Math.round(n).toLocaleString('en-IN'));
  const median = (a) => {
    const s = [...a].sort((x, y) => x - y);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };

  // Compares the advertised MRP discount with what the product has actually sold for while tracked.
  function discountCheck({ price, mrp, history = [] }) {
    if (!price || !mrp || mrp <= price) return null;
    const claimed = Math.round(((mrp - price) / mrp) * 100);
    const prior = history.slice(0, -1).map((h) => h.price);
    const span = history.length > 1 ? history.at(-1).t - history[0].t : 0;
    if (prior.length < 2 || span < DAY) {
      return { verdict: 'unknown', claimed, text: `Listed ${claimed}% off MRP ${inr(mrp)}. Not enough tracked history yet to verify.` };
    }
    const typical = median(prior);
    const real = Math.max(0, Math.round(((typical - price) / typical) * 100));
    if (claimed >= 10 && real <= claimed * 0.3) {
      return { verdict: 'inflated', claimed, real, typical, text: `Claims ${claimed}% off, but it usually costs ${inr(typical)}. Real saving: ${real}%.` };
    }
    if (real >= claimed * 0.7 || real >= 15) {
      return { verdict: 'genuine', claimed, real, typical, text: `Genuine deal: ${real}% below its usual ${inr(typical)} (listed ${claimed}% off MRP).` };
    }
    return { verdict: 'partial', claimed, real, typical, text: `Claims ${claimed}% off; real saving vs usual ${inr(typical)} is ${real}%.` };
  }

  // Compact numbers the LLM (or the local fallback) summarises.
  function historyFacts(history = [], comparisons = []) {
    const prices = history.map((h) => h.price);
    if (!prices.length) return null;
    const cur = prices.at(-1);
    const lo = Math.min(...prices);
    const hi = Math.max(...prices);
    const avg = prices.reduce((a, b) => a + b, 0) / prices.length;
    const days = Math.max(1, Math.round((history.at(-1).t - history[0].t) / DAY));
    const last7 = history.filter((h) => h.t >= history.at(-1).t - 7 * DAY).map((h) => h.price);
    const elsewhere = comparisons.map((c) => c.price).filter((x) => x != null);
    return {
      current: cur, lowest: lo, highest: hi, average: Math.round(avg), checks: prices.length, daysTracked: days,
      changeSinceFirst: cur - prices[0], change7d: last7.length > 1 ? last7.at(-1) - last7[0] : 0,
      cheapestElsewhere: elsewhere.length ? Math.min(...elsewhere) : null,
      recent: history.slice(-12).map((h) => ({ daysAgo: Math.round((history.at(-1).t - h.t) / DAY), price: h.price })),
    };
  }

  function localSummary(f) {
    if (!f) return '';
    if (f.checks < 2) return `Only one price recorded so far (${inr(f.current)}). Check back after a few refreshes.`;
    const parts = [];
    if (f.current <= f.lowest) parts.push(`At its lowest price in ${f.daysTracked} days`);
    else parts.push(`${inr(f.current)} now, ${Math.round(((f.current - f.lowest) / f.lowest) * 100)}% above the low of ${inr(f.lowest)}`);
    parts.push(f.current < f.average ? `below the ${inr(f.average)} average` : `at or above the ${inr(f.average)} average`);
    if (f.change7d) parts.push(`${f.change7d < 0 ? 'down' : 'up'} ${inr(Math.abs(f.change7d))} this week`);
    if (f.cheapestElsewhere != null && f.cheapestElsewhere < f.current) parts.push(`${inr(f.current - f.cheapestElsewhere)} cheaper elsewhere`);
    return parts.join(', ') + '.';
  }

  const num = (s, unit) => {
    const n = parseFloat(String(s).replace(/,/g, ''));
    if (!isFinite(n)) return null;
    const u = (unit || '').toLowerCase();
    return u === 'k' ? n * 1e3 : u === 'l' || u.startsWith('lakh') || u.startsWith('lac') ? n * 1e5 : n;
  };

  // Offline fallback for the alert chat when no LLM is configured.
  function parseAlertLocal(text, now = Date.now()) {
    const t = String(text || '').toLowerCase();
    const out = { condition: null, afterDays: 0, forDays: null };
    let m = t.match(/(?:under|below|less than|<=?|at or below|reaches|drops? to|falls? to)\s*(?:rs\.?|inr|₹)?\s*([\d,.]+)\s*(k|lakhs?|lacs?|l)?\b/);
    if (m) out.condition = { type: 'below', value: num(m[1], m[2]) };
    else if ((m = t.match(/(\d+(?:\.\d+)?)\s*%\s*(?:off|drop|cheaper|lower|down)/) || t.match(/(?:drops?|falls?|reduces?)\s*(?:by\s*)?(\d+(?:\.\d+)?)\s*%/))) out.condition = { type: 'drop_pct', value: parseFloat(m[1]) };
    else if (/all[- ]time low|lowest (?:price|ever)|new low/.test(t)) out.condition = { type: 'all_time_low' };
    if ((m = t.match(/in\s+(\d+)\s*(day|week|hour)s?/))) out.afterDays = parseInt(m[1], 10) * { day: 1, week: 7, hour: 1 / 24 }[m[2]];
    if ((m = t.match(/(?:for|within|next)\s+(\d+)\s*(day|week)s?/))) out.forDays = parseInt(m[1], 10) * { day: 1, week: 7 }[m[2]];
    return out;
  }

  // Turns a parsed rule into a stored alert. Returns null if the rule is unusable.
  function buildAlert(text, parsed, price, now = Date.now()) {
    const c = parsed?.condition;
    if (!c || !['below', 'drop_pct', 'all_time_low'].includes(c.type)) return null;
    if (c.type !== 'all_time_low' && !(c.value > 0)) return null;
    const afterDays = Math.max(0, Number(parsed.afterDays) || 0);
    const forDays = Number(parsed.forDays) > 0 ? Number(parsed.forDays) : null;
    const notBefore = now + afterDays * DAY;
    return {
      id: now.toString(36) + Math.random().toString(36).slice(2, 6),
      text, status: 'active', createdAt: now,
      condition: c.type === 'drop_pct' ? { type: 'drop_pct', value: c.value, base: price } : { ...c },
      notBefore,
      expiresAt: forDays ? notBefore + forDays * DAY : null,
    };
  }

  function describeAlert(a) {
    const c = a.condition;
    const cond = c.type === 'below' ? `price is ${inr(c.value)} or less` : c.type === 'drop_pct' ? `price drops ${c.value}% from ${inr(c.base)}` : 'price hits a new all-time low';
    const when = a.notBefore > a.createdAt + 60000 ? ` from ${new Date(a.notBefore).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : '';
    const until = a.expiresAt ? ` until ${new Date(a.expiresAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : '';
    return `Notify when ${cond}${when}${until}`;
  }

  // Returns 'fired' | 'expired' | null for the alert given the product history.
  function checkAlert(a, history, now = Date.now()) {
    if (a.status !== 'active') return null;
    if (a.expiresAt && now > a.expiresAt) return 'expired';
    if (now < a.notBefore || !history.length) return null;
    const cur = history.at(-1).price;
    const c = a.condition;
    if (c.type === 'below') return cur <= c.value ? 'fired' : null;
    if (c.type === 'drop_pct') return cur <= c.base * (1 - c.value / 100) ? 'fired' : null;
    const prior = history.slice(0, -1).map((h) => h.price);
    return prior.length && cur < Math.min(...prior) ? 'fired' : null;
  }

  root.Insights = { inr, discountCheck, historyFacts, localSummary, parseAlertLocal, buildAlert, describeAlert, checkAlert };
})(typeof self !== 'undefined' ? self : window);
