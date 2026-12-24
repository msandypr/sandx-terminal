# SANDX Terminal

Web terminal for tracking crypto and gold markets, reading multi-factor signals, scanning high-volume pairs, and running walk-forward backtests. Built with SvelteKit 2, Svelte 5 Runes, TailwindCSS v4, Lightweight Charts v5, and SQLite.

## What it includes

- **Dashboard (`/`)**: Live 24-hour summaries for `BTCUSDT`, `ETHUSDT`, `SOLUSDT`, and `XAUUSDT`, the active signal snapshot, global market session status (Sydney, Tokyo, London, New York), and shortcuts to research tools.
- **Crypto Chart (`/chart`) & Gold Chart (`/gold`)**: Candlestick charts powered by Lightweight Charts v5 with live updates from Binance Perp (`wss://fstream.binance.com/market/stream`), Binance Spot, and Bybit Perp. Falls back to a server-side SSE relay (`/api/market/stream`) when a browser blocks direct WebSocket connections.
  - Gold Chart supports `XAUUSDT`, `PAXGUSDT`, and `XAUTUSDT`.
  - Timeframes: `1m`, `3m`, `5m`, `15m`, `30m`, `1h`, `4h`, `12h`, `1D`, `3D`, `1W`.
  - Scrolling or zooming left loads up to 500 older candles per request (`/api/market/[symbol]/history`).
  - Default overlays: `EMA 20`, `EMA 50`, global session bands, `PDH/PDL`, `PWH/PWL`, and volume.
  - Additional overlays inside the **Indikator** menu: `EMA 200`, `RSI (14)` sub-pane, ICT Bias and `EQ 50%` dealing range, unmitigated Fair Value Gaps (`FVG`), Order Blocks (`OB`), Daily/Weekly Open (`DO/WO`), and signal `Entry / SL / TP` lines.
  - Persistent drawing toolbar saved in `localStorage` per exchange and symbol: `Cursor`, `Trendline`, `Ray`, `H-Line`, `H-Ray`, `V-Line`, `Box`, `FIB` retracement, `FIBx` extension (3 clicks), `Long / Short R:R` position boxes (`1:1.5` to `1:4`), `Measure`, and `Magnet` snap to OHLC.
- **Signal (`/signals`)**: Decision summary (`LONG`, `SHORT`, `WAIT`, `NO_TRADE`), quality score (`0-100`) with expandable breakdown, multi-timeframe direction (`15m`, `1h`, `4h`, `1D`), ICT dealing range meter (`Discount`, `EQ`, `Premium`), nearby `FVG` and `Order Block` levels, Open Interest delta, RSI divergence, SFP sweep checks, and market context.
  - Includes **Position Size Calculator** and **Pre-Trade Checklist** modals.
  - Scoring incorporates ICT zone alignment, nearby unmitigated `FVG` / `OB` distance, candle confirmation, minimum `0.35%` stop-loss distance, low-volume gating (`RVol < 0.7x`), and counter-signal blocks (`SFP`, regular divergence, fragile OI flushes).
- **Scanner (`/scanner`)**: Scans the top 35 USDT pairs by turnover on the active exchange, with filters for direction and score, sorting controls, and optional 30-second auto-refresh. Cancels in-flight requests when you navigate away.
- **Backtest (`/backtest`)**: Walk-forward simulator across `300`, `500`, or `1000` candles for crypto pairs and `XAUUSDT`, with selectable exchange (`Binance Perp`, `Binance Spot`, `Bybit Perp`). Resamples 4x higher-timeframe candles to test HTF conflict filtering, enforces a 3-candle cooldown after a loss, and deducts an estimated `0.08%` round-trip fee and slippage.
- **Guide (`/guide`)**: Tabbed documentation covering **Chart**, **Signal**, **Scanner**, and **Backtest** in plain Indonesian.
- **Mobile navigation**: Responsive bottom tab bar (`Home`, `Crypto`, `Signal`, `Gold`, `Lainnya` sheet) for screens below `lg`.

## Tech stack

| Layer             | Technology                                                                 |
| ----------------- | -------------------------------------------------------------------------- |
| Framework         | SvelteKit 2 + Svelte 5 (Runes)                                             |
| Styling           | TailwindCSS v4 + Lucide Svelte                                             |
| Charts            | Lightweight Charts v5.2                                                    |
| Market Data       | Binance Futures/Spot & Bybit V5 REST + WebSocket (with SSE relay fallback) |
| Database          | SQLite (`better-sqlite3`) + Drizzle ORM                                    |
| Tests             | Vitest                                                                     |
| Runtime & Bundler | Bun + Vite 8                                                               |

## Getting started

### Prerequisites

- Bun (or Node.js 20+)

### Setup

```bash
git clone https://github.com/msandypr/sandx-crypto-terminal.git
cd sandx-crypto-terminal
bun install
```

Create `.env` (or copy `.env.example`):

```env
DATABASE_URL="local.db"
PORT=5173
```

SQLite tables (`candles`, `signals`, `settings`) and their indexes are created automatically on first database access in `src/lib/server/db/index.ts`. You can also push the Drizzle schema manually with `bun run db:push`.

Start the dev server:

```bash
bun run dev
```

Open `http://localhost:5173`.

## Scripts

| Command             | Purpose                                    |
| ------------------- | ------------------------------------------ |
| `bun run dev`       | Start Vite dev server                      |
| `bun run build`     | Build production output                    |
| `bun run preview`   | Preview production build locally           |
| `bun run check`     | Run `svelte-kit sync` and `svelte-check`   |
| `bun run test`      | Run server unit tests with Vitest          |
| `bun run lint`      | Check Prettier formatting and ESLint rules |
| `bun run format`    | Format files with Prettier                 |
| `bun run db:push`   | Push Drizzle schema to `local.db`          |
| `bun run db:studio` | Open Drizzle Studio                        |

## Project layout

```text
src/
├── app.html
├── lib/
│   ├── analysis/        # ICT dealing range, delta OI, regime, trading sessions
│   ├── api/             # Browser WebSocket client with SSE relay fallback
│   ├── components/
│   │   ├── charts/      # PriceChart, session shading, FVG/OB & drawing primitives
│   │   ├── layout/      # Topbar, Sidebar, BottomNav, SandxLogo
│   │   ├── market/      # Symbol search modal (Cmd/Ctrl+K)
│   │   ├── signal/      # Signal card, MTF direction, order flow, reasons
│   │   ├── trade/       # Position size calculator and trade checklist modals
│   │   └── ui/          # Shared card, badge, and sheet primitives
│   ├── indicators/      # EMA, RSI, MACD, ATR, volume, structure, FVG, OB, SFP, divergence
│   ├── server/          # Exchange REST clients, SQLite lazy init, backtest engine
│   ├── signal/          # Signal generator, scorer, and risk filters
│   ├── stores/          # Svelte 5 market state store
│   ├── strategies/      # Trend continuation and breakout detectors
│   └── types/           # Shared market and signal types
└── routes/
    ├── +page.svelte     # Dashboard
    ├── chart/           # Crypto Chart
    ├── gold/            # Gold Chart (XAUUSDT, PAXGUSDT, XAUTUSDT)
    ├── signals/         # Signal view
    ├── scanner/         # Multi-pair scanner
    ├── backtest/        # Walk-forward simulator
    ├── guide/           # Tabbed user guide
    └── api/             # Market, history, SSE stream, symbols, scanner, backtest endpoints
static/
├── favicon.png
├── sandx-logo.png
└── sandx-terminal-logo.png
```

## Keyboard shortcuts

| Shortcut               | Action                                            |
| ---------------------- | ------------------------------------------------- |
| `Cmd+K` / `Ctrl+K`     | Open symbol search modal                          |
| `Esc`                  | Cancel active drawing tool or close modal/popover |
| `Ctrl+Z` / `Cmd+Z`     | Undo last chart drawing                           |
| `Delete` / `Backspace` | Delete selected chart drawing                     |

## Notes & limitations

- In some networks (for example Telkomsel DNS), `api.bybit.com` may be blocked. Binance Perp is the default data source.
- Signal probabilities shown in the UI are heuristic estimates derived from confluence scores, not guaranteed win rates.
- Backtests deduct an estimated `0.08%` round-trip fee and slippage, but do not model funding fees, extreme liquidation cascades, or historical derivatives OI data.

## Disclaimer

SANDX Terminal is a personal research and charting tool. It does not provide financial advice. Trading crypto or gold derivatives carries significant risk of loss.
