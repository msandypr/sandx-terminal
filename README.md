<div align="center">

# ⚡ SANDX Terminal

### Institutional Crypto Intelligence & Quantitative Signal Engine

[![SvelteKit](https://img.shields.io/badge/SvelteKit-2.x-orange.svg?style=flat-square&logo=svelte)](https://kit.svelte.dev/)
[![Svelte 5](https://img.shields.io/badge/Svelte-5_Runes-FF3E00.svg?style=flat-square&logo=svelte)](https://svelte.dev/)
[![TailwindCSS v4](https://img.shields.io/badge/TailwindCSS-v4-38B2AC.svg?style=flat-square&logo=tailwind-css)](https://tailwindcss.com/)
[![TradingView Lightweight Charts](https://img.shields.io/badge/Lightweight_Charts-v5.2-blue.svg?style=flat-square)](https://tradingview.github.io/lightweight-charts/)
[![Bybit V5 API](https://img.shields.io/badge/Bybit-V5_Linear_Perp-yellow.svg?style=flat-square)](https://bybit-exchange.github.io/docs/v5/intro)
[![SQLite](https://img.shields.io/badge/Database-SQLite3-003B57.svg?style=flat-square&logo=sqlite)](https://www.sqlite.org/)

An institutional-grade crypto futures screener and quantitative trade execution engine built for high statistical edge. Powered by real-time Bybit V5 Linear WebSocket feeds, multi-factor confluence scoring, multi-timeframe consensus, and interactive TradingView charts.

[Features](#-key-features) • [Tech Stack](#-tech-stack) • [Quick Start](#-quick-start) • [Architecture](#-architecture) • [Quant Signal Engine](#-quant-signal-engine) • [Keyboard Shortcuts](#-keyboard-shortcuts)

---

</div>

## 🌟 Key Features

### 📈 High-Performance Price Charting

- **Lightweight Charts v5**: Ultra-fast candlestick and volume charting with zero lag.
- **Dual-Pane Layout**: Dedicated sub-pane for **RSI (14)** with overbought (70) and oversold (30) reference thresholds.
- **Indicator Overlays**: Instant toggles for **EMA 20** (Sky), **EMA 50** (Violet), and **EMA 200** (Amber).
- **Interactive Trade Execution Levels**: Automated dynamic plotting of Entry, Invalidation Stop-Loss (SL), and Target Take-Profit (TP) with calculated R-multiples directly on the chart.
- **Header Timeframe Switcher**: Integrated `15M`, `1H`, `4H`, and `1D` pills with real-time market regime badge.

### 🧠 Quantitative Signal Engine

- **Directional Bias**: Actionable `LONG`, `SHORT`, or `WAIT / NO TRADE` setups.
- **Confluence Scoring (0–100)**: Evaluates 5 quantitative dimensions:
  1. **Trend & Structure**: Price vs EMA 20/50/200 & swing highs/lows.
  2. **Momentum**: RSI & MACD histogram divergence/expansion.
  3. **Volatility & Risk**: ATR (14) based dynamic stop placement.
  4. **Volume Anomaly**: Relative Volume (RVol vs 20-period SMA).
  5. **Order Flow & Derivatives**: Open Interest expansion, Funding Rates, and CVD bias.
- **Mathematical Expected Value (EV)**: Calculates win rate probability, risk-to-reward ratio, and expected value per trade.
- **Precise Order Invalidation**: ATR-backed Stop-Loss to prevent arbitrary stop hunts.

### 🌐 Multi-Timeframe Consensus Matrix (MTF)

- Cross-evaluates trend, structure, and momentum across **15M**, **1H**, **4H**, and **1D**.
- Protects traders against counter-trend false breakouts on lower timeframes.

### 🏛️ Institutional Alpha & Order Flow

- **Open Interest (OI)** & 24h OI percentage delta.
- **Funding Rate & Annualized APR** with market crowding indicators.
- **Predicted Liquidation Clusters**: Highlighting where short squeezes and long cascades are likely to trigger.
- **Aggressive Taker Delta**: Volume delta tracking buy vs sell market aggression.

### ⚡ Rapid Coin Switcher & Fuzzy Search (`⌘K`)

- Instant search across all Bybit Linear USDT Perpetual pairs.
- Volume-ranked pairs (`Top Gainers`, `Top Losers`, `All Pairs`).
- Keyboard-accessible list navigation with full arrow key navigation and Enter selection.
- Personal persistent **Watchlist** with quick toggle stars.

### 📚 Interactive Playbook & Documentation (`/guide`)

- Built-in comprehensive trading manual explaining every indicator, EV formula, market regime, and risk mitigation rule.

---

## 🛠️ Tech Stack

| Layer                  | Technology                                                                                                                                      |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **Frontend Framework** | [SvelteKit 2](https://kit.svelte.dev/) + [Svelte 5](https://svelte.dev/) (Runes `$state`, `$derived`, `$effect`, `$bindable`)                   |
| **Styling & UI**       | [TailwindCSS v4](https://tailwindcss.com/) (`@tailwindcss/vite`), [Lucide Svelte](https://lucide.dev/)                                          |
| **Charting**           | [Lightweight Charts v5.2](https://tradingview.github.io/lightweight-charts/)                                                                    |
| **Market Data**        | [Bybit V5 Linear WebSocket](https://bybit-exchange.github.io/docs/v5/websocket/public/linear) + REST API                                        |
| **Database & ORM**     | [SQLite](https://www.sqlite.org/) via [`better-sqlite3`](https://github.com/WiseLibs/better-sqlite3) + [Drizzle ORM](https://orm.drizzle.team/) |
| **Testing**            | [Vitest](https://vitest.dev/) (Unit & Component tests)                                                                                          |
| **Runtime & Bundler**  | [Bun](https://bun.sh/) + [Vite 8](https://vitejs.dev/)                                                                                          |

---

## 🚀 Quick Start

### Prerequisites

- [Bun](https://bun.sh/) (version 1.1+ recommended) or Node.js 20+

### 1. Clone & Install

```bash
git clone https://github.com/msandypr/sandx-crypto-terminal.git
cd sandx-crypto-terminal
bun install
```

### 2. Environment Setup

Create a `.env` file from the example:

```bash
cp .env.example .env
```

Default `.env` values:

```env
DATABASE_URL="local.db"
PORT=5173
```

### 3. Initialize Database

Initialize the SQLite database schema with Drizzle:

```bash
bun run db:push
```

### 4. Start Development Server

```bash
bun run dev
```

Open your browser and navigate to `http://localhost:5173`.

---

## 💻 Available Scripts

| Command             | Description                                         |
| ------------------- | --------------------------------------------------- |
| `bun run dev`       | Starts the Vite development server with HMR         |
| `bun run build`     | Compiles production-ready client & SSR assets       |
| `bun run preview`   | Previews the production build locally               |
| `bun run check`     | Runs SvelteKit sync & TypeScript type validation    |
| `bun run test`      | Executes all Vitest unit tests                      |
| `bun run lint`      | Checks code formatting and ESLint rules             |
| `bun run format`    | Auto-formats code with Prettier                     |
| `bun run db:push`   | Pushes Drizzle schema directly to `local.db`        |
| `bun run db:studio` | Launches Drizzle Studio GUI for database inspection |

---

## 📂 Project Architecture

```text
├── src/
│   ├── app.html                     # HTML shell, favicon, fonts
│   ├── lib/
│   │   ├── api/
│   │   │   └── bybit-ws.ts          # Realtime Bybit V5 WebSocket linear stream
│   │   ├── components/
│   │   │   ├── charts/
│   │   │   │   └── PriceChart.svelte# Dual-pane Lightweight Chart with EMA & RSI
│   │   │   ├── layout/
│   │   │   │   ├── NavigationContent.svelte # Sidebar navigation & watchlist
│   │   │   │   ├── Sidebar.svelte   # Desktop collapsible navigation rail
│   │   │   │   └── Topbar.svelte    # Header ticker, price, status, drawer trigger
│   │   │   ├── market/
│   │   │   │   └── SymbolSearchModal.svelte # ⌘K Coin search & switcher modal
│   │   │   ├── signal/
│   │   │   │   ├── InstitutionalAlphaCard.svelte # OI, Funding & Liquidation clusters
│   │   │   │   ├── MultiTimeframeConsensus.svelte # 15m-1d matrix
│   │   │   │   ├── SignalCard.svelte # Direction, score, EV, Entry/SL/TP levels
│   │   │   │   └── SignalReasons.svelte # Confluence reasoning & risk factors
│   │   │   └── ui/                  # Reusable Shadcn-styled components
│   │   ├── indicators/              # Math calculations (EMA, RSI, MACD, ATR, Vol, Structure)
│   │   ├── server/                  # Server-only endpoints, Bybit REST client, DB schema
│   │   ├── stores/
│   │   │   └── market.svelte.ts     # Svelte 5 reactive market store
│   │   └── types/                   # Strongly-typed TypeScript interfaces
│   └── routes/
│       ├── +layout.svelte           # Root layout with responsive Topbar + Sidebar
│       ├── +page.svelte             # Main Terminal view
│       ├── guide/
│       │   └── +page.svelte         # Strategy guide & playbook
│       └── api/
│           └── market/
│               ├── [symbol]/+server.ts # Market candles, derivatives & signal generation
│               └── symbols/+server.ts  # Cached Bybit linear symbols list
└── static/
    └── sandx-logo.png               # Official SANDX brand logo
```

---

## 🎯 Quant Signal Engine

```mermaid
flowchart TD
    A["Bybit V5 REST & WS"] --> B["Candle & Ticker Pipeline"]
    B --> C["Technical Indicators Engine\n(EMA, RSI, MACD, ATR, RVol)"]
    B --> D["Order Flow & Derivatives\n(OI, Funding Rate, Taker Volume)"]
    C & D --> E["Confluence & Regime Classifier"]
    E --> F["Mathematical Expected Value (EV)\nEV = (P_win × R_gain) - (P_loss × R_risk)"]
    F --> G["Execution Levels\nEntry, ATR Invalidation SL, Target TP"]
    G --> H["Signal Output\n(LONG / SHORT / WAIT)"]
```

### Risk / Reward Rules

1. **Never Trade Without Invalidation**: Stop-Loss is placed outside structural swing highs/lows and buffered by ATR volatility.
2. **Minimum 1.5R Expected Reward**: Setups with less than 1.5R potential are classified as `WAIT`.
3. **Multi-Timeframe Protection**: If the 4H/1D trend opposes a 15M trigger, the signal score is penalized to prevent counter-trend traps.

---

## ⌨️ Keyboard Shortcuts

| Shortcut                                                     | Action                        |
| ------------------------------------------------------------ | ----------------------------- |
| <kbd>⌘</kbd> + <kbd>K</kbd> / <kbd>Ctrl</kbd> + <kbd>K</kbd> | Open Coin Search modal        |
| <kbd>↑</kbd> / <kbd>↓</kbd>                                  | Navigate search coin list     |
| <kbd>Enter</kbd>                                             | Select active coin            |
| <kbd>Esc</kbd>                                               | Close modal / dismiss overlay |

---

## 🔒 Disclaimer

SANDX is an analytical research and personal decision-support terminal. It does **not** provide financial advice. Cryptocurrency futures and derivatives trading involve substantial risk of financial loss. Always practice strict position sizing and capital preservation.

---

<div align="center">
  <sub>Built with ❤️ by Muhammad Sandy Putra • Designed for Institutional Precision</sub>
</div>
