<div align="center">
  <img src="src/icons/icon128.png" width="72" height="72" alt="Local Price Compare Icon" />
  <h1>Local Price Compare – Chrome Extension</h1>
  <p><strong>Compare 10 Indian stores in one click, verify MRP discounts, set plain-English price alerts, and block impulse buys — 100% locally in your browser.</strong></p>

  <p>
    <a href="https://www.youtube.com/watch?v=qFu4Zt9FafM">
      <img src="https://img.shields.io/badge/%E2%96%B6%20Watch%20Demo%20Video-FF0000?style=for-the-badge&logo=youtube&logoColor=white" alt="Watch Demo on YouTube" />
    </a>
    <img src="https://img.shields.io/badge/Manifest-V3-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Manifest V3" />
    <img src="https://img.shields.io/badge/Privacy-100%25%20Local-22c55e?style=for-the-badge" alt="100% Local Privacy" />
  </p>
</div>

---

## 🎬 Video Demo

[![Watch the Local Price Compare Demo on YouTube](docs/screenshots/demo-banner.png)](https://www.youtube.com/watch?v=qFu4Zt9FafM)

> ▶️ **[Watch the full product walkthrough on YouTube](https://www.youtube.com/watch?v=qFu4Zt9FafM)**

---

## ✨ Features

- **⚡ Live 10-Store Price Comparison** – On any product page (Amazon, Flipkart, Myntra, etc.), search the exact item simultaneously across **Amazon.in, Flipkart, Croma, Reliance Digital, Vijay Sales, JioMart, Poorvika, Tata CLiQ, Myntra, AJIO, and Snapdeal** with a best-price badge and instant savings summary.
- **🏷️ MRP & Discount Authenticity Check** – Verifies listed `% off` claims against MRP and your tracked price history so inflated discounts stand out immediately.
- **🔔 Plain-English Price Alerts** – Skip complicated forms; type natural rules like *"remind me anytime the price drops below 90k"* right in the side panel.
- **📈 Price Tracker Dashboard & Buy/Wait Summary** – Collapsible product cards with dependency-free SVG price-history charts, cross-store comparison ladders, and a smart summary recommending whether to buy now or wait.
- **🛡️ Impulse-Buy Cooling-Off Guard** – Flag tempting items for a **3d, 7d, 14d, or 30d** pause. Revisiting the product page early triggers a mindful full-page reminder before you splurge.
- **🤖 Optional AI Matching** – Configure your own provider key in Settings for sharper cross-store product matching (only product titles are sent; keys stay local), or rely on built-in fuzzy matching out of the box.
- **🔒 100% Local & Private** – Zero accounts, zero cloud sync, zero tracking servers. Everything lives in `chrome.storage.local`.

---

## 📸 Screenshots

| **1. Live 10-Store Price Comparison** | **2. Natural-Language Price Alerts** |
| :---: | :---: |
| ![Live 10-Store Compare](docs/screenshots/01-live-compare.png) | ![Plain-English Price Alerts](docs/screenshots/02-price-alerts.png) |
| *Automatically finds ₹2,800 savings on Flipkart right from an Amazon page.* | *Type `"remind me anytime the price drops below 90k"` to create an active alert.* |

| **3. Price Tracker Dashboard & Buy/Wait Verdict** | **4. Cross-Store Comparison Ladder** |
| :---: | :---: |
| ![Smart Summary & Price History](docs/screenshots/04-smart-summary.png) | ![Store Comparison Ladder](docs/screenshots/03-dashboard-history.png) |
| *Local price history chart + clear buy-or-wait summary.* | *Ranked store ladder highlighting the lowest price across retailers.* |

| **5. Impulse-Buy Cooling-Off Timer** | **6. Full-Page Impulse Blocker** |
| :---: | :---: |
| ![Impulse Timer in Side Panel](docs/screenshots/05-impulse-timer.png) | ![Hold On Impulse Buy Modal](docs/screenshots/06-impulse-blocker.png) |
| *Set a 3d, 7d, 14d, or 30d rethink window in one click.* | *Gentle full-page reminder pauses hasty checkouts when revisiting early.* |

---

## 🚀 Install Locally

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
