# Price Tracker – Chrome Extension

A local-first Chrome extension that compares a product's price across Indian shopping sites and lets you save products to track their price over time. Everything stays in your browser.

## Features

- **Compare prices** – on a product page (Amazon, Flipkart, etc.), search the same product on Amazon.in, Flipkart, Croma, Reliance Digital, Vijay Sales, JioMart, Poorvika, Tata CLiQ, Myntra, Ajio and Snapdeal. Results appear in a compact grid with a best-price badge and a savings summary.
- **Save & track** – save a product and its price history is recorded on every refresh (automatic background checks via alarms, or manual).
- **Dashboard** – collapsible cards with an animated price-history chart, a price ladder across stores, and stats such as drops, savings since tracking and potential savings elsewhere. Includes search and sort.
- **Optional AI matching** – configure a provider in Settings for better "same product" matching. Only product titles are sent, and keys are stored locally. Without it, smart fuzzy matching is used.
- **Private** – no accounts or servers; data lives in `chrome.storage.local`.

## Install (development)

1. Clone the repo and run `npm install`.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the `src/` folder (or `dist/unpacked` after a build).
4. Open a product page and click the extension icon to open the side panel.

Requires Chrome 114 or newer.

## Build

```bash
npm install
npm run build
```

This produces, in `dist/`:

- `price-compare-<version>.zip`
- `price-compare-<version>.crx`
- `unpacked/`

The build signs the `.crx` with `key.pem`. If the file doesn't exist it is generated on first run and reused, so the extension ID stays stable. **`key.pem` is git-ignored – keep it private and back it up.**

## Project structure

```
src/
  manifest.json         MV3 manifest
  background/           service worker: planning, per-site compare, scheduled refresh
  popup/                side panel UI (compare + save)
  dashboard/            saved products & price tracker page
  options/              settings (AI provider)
  offscreen/            offscreen document for HTML parsing
  lib/
    sites.js            per-store search adapters
    extract.js          product extraction from the current page
    scrape.js           shared scraping helpers
    providers.js        optional AI provider registry
    charts.js           dependency-free SVG charts and icons
  styles/style.css      shared styles
  icons/                extension icons (SVG source + PNGs)
scripts/build.js        zip / crx packaging
```

## Notes

- Store adapters rely on each site's public search pages or JSON endpoints, which can change. If a store stops returning results, its adapter in `src/lib/sites.js` probably needs updating.
- Charts are plain SVG and CSS, so no third-party scripts are used.
