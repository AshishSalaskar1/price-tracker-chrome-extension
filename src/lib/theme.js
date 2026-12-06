// Per-site accent colours: [accent, text on accent, accent used as text on light surfaces].
// Anything unlisted falls back to the default deep blue defined in style.css.
(() => {
  const SITES = {
    'amazon.in': ['#ff9900', '#111111', '#a65d00'],
    'amazon.com': ['#ff9900', '#111111', '#a65d00'],
    'flipkart.com': ['#fed100', '#1a1a1a', '#7a6400'],
    'croma.com': ['#12cfa6', '#06231c', '#0a7a63'],
    'reliancedigital.in': ['#e42529', '#ffffff', '#c01d21'],
    'vijaysales.com': ['#d71920', '#ffffff', '#b8141a'],
    'jiomart.com': ['#0b7bb5', '#ffffff', '#0b7bb5'],
    'poorvika.com': ['#f47a20', '#111111', '#a8510c'],
    'tatacliq.com': ['#c2185b', '#ffffff', '#c2185b'],
    'myntra.com': ['#ff3e6c', '#ffffff', '#d11f4d'],
    'ajio.com': ['#2c4152', '#ffffff', '#2c4152'],
    'snapdeal.com': ['#e40046', '#ffffff', '#c00039'],
  };

  window.applySiteTheme = (url) => {
    let host = '';
    try { host = new URL(url).hostname; } catch { /* not a page URL */ }
    const key = Object.keys(SITES).find((h) => host === h || host.endsWith('.' + h));
    const root = document.documentElement.style;
    ['--accent', '--accent-ink', '--accent-text'].forEach((v, i) => {
      if (key) root.setProperty(v, SITES[key][i]);
      else root.removeProperty(v);
    });
  };
})();
