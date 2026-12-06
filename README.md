# Price Tracker – Chrome Extension

A local-first Chrome extension that compares a product's price across Indian shopping sites and lets you save products to track their price over time. Everything stays in your browser.

## Features

- **Compare prices** – on a product page (Amazon, Flipkart, etc.), search the same product on Amazon.in, Flipkart, Croma, Reliance Digital, Vijay Sales, JioMart, Poorvika, Tata CLiQ, Myntra, Ajio and Snapdeal. Results appear in a compact grid with a best-price badge and a savings summary.
- **Save & track** – save a product and its price history is recorded on every refresh (automatic background checks via alarms, or manual).
- **Dashboard** – collapsible cards with an animated price-history chart, a price ladder across stores, and stats such as drops, savings since tracking and potential savings elsewhere. Includes search and sort.
- **Optional AI matching** – configure a provider in Settings for better "same product" matching. Only product titles are sent, and keys are stored locally. Without it, smart fuzzy matching is used.
- **Private** – no accounts or servers; data lives in `chrome.storage.local`.

## Install locally

Requires Chrome 114 or newer. No Node.js or npm installation is needed to use the included build.

1. Download this repository using **Code → Download ZIP** and extract it, or clone it:
   ```bash
   git clone https://github.com/AshishSalaskar1/price-tracker-chrome-extension.git
   ```
2. Open `chrome://extensions` in Chrome.
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the repository's `dist/unpacked/` folder (the folder containing `manifest.json`).
5. Open a supported product page, such as Amazon or Flipkart, and click the extension icon to open the side panel. You can pin the extension from Chrome's Extensions menu for easier access.

Keep the unpacked folder on your computer: Chrome loads the extension from that location. After downloading an updated build, replace the files in the same folder and click **Reload** on the extension's card at `chrome://extensions`.

You can also extract `dist/price-compare-<version>.zip` into a permanent folder and load that folder using the same steps. Use **Load unpacked**, not the `.zip` or `.crx` file; Chrome may block direct installation of locally distributed `.crx` packages.

### Development install

To run directly from source, follow the steps above but select `src/` instead of `dist/unpacked/`. After editing source files, click **Reload** at `chrome://extensions` and refresh any open shopping pages. Run the build below to regenerate the distributable files.

## Build

```bash
npm install
npm run build
```

This regenerates the included files in `dist/`:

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
