# Crypto Signal Terminal

## Personal Futures Screening & Signal Dashboard

> Personal-use trading analysis tool.  
> Frontend and data logic live in a single Svelte + Vite application.

---

# 1. Purpose

Aplikasi ini dibuat untuk **pemakaian pribadi**, bukan SaaS, bukan platform trading publik, dan bukan sistem multi-user.

Tujuan utama:

> Membantu screening crypto futures dan menemukan setup LONG/SHORT yang memiliki kondisi statistik dan teknikal sebaik mungkin.

Aplikasi **tidak melakukan auto-trading** pada tahap awal.

Output:

```text
LONG
SHORT
WAIT
NO TRADE
```

Dengan informasi:

```text
Probability
Signal Score
Expected Value
Risk / Reward
Entry
Stop Loss
Take Profit
Reasons
Risk Factors
```

---

# 2. Simplified Architecture

Karena ini hanya untuk penggunaan pribadi, **tidak perlu memisahkan frontend dan backend menjadi dua project**.

Gunakan satu project:

```text
Svelte 5
+
Vite
+
TypeScript
```

Semua logic ringan dapat berada di dalam aplikasi.

```text
Exchange API
     ↓
Svelte App
     │
     ├── Market Data
     ├── Indicators
     ├── Market Regime
     ├── Strategy
     ├── Signal Scoring
     ├── Risk Calculation
     └── Local Storage
```

Untuk data yang membutuhkan secret API key atau request yang tidak aman dilakukan langsung dari browser, gunakan solusi sederhana seperti:

```text
Vite dev server proxy
```

atau serverless/API proxy kecil jika nanti benar-benar diperlukan.

Tidak perlu:

- Microservices
- API Gateway
- Redis cluster
- Kafka
- Kubernetes
- Dedicated backend server
- Authentication
- Multi-user architecture

Kita bikin alat yang bekerja, bukan perusahaan teknologi fiktif dengan 14 service untuk satu user.

---

# 3. Tech Stack

## Core

```text
Svelte 5
Vite
TypeScript
```

## UI

```text
Tailwind CSS
shadcn-svelte
Bits UI
Lucide
```

## Data / Table

```text
TanStack Table
```

## Charts

```text
Lightweight Charts
ECharts
```

## Validation

```text
Zod
```

## Storage

Prioritas:

```text
localStorage
IndexedDB
```

Jika historical dataset sudah besar:

```text
SQLite / DuckDB
```

tetapi hanya jika memang diperlukan.

---

# 4. Application Structure

```text
src/
├── main.ts
├── app.css
│
├── components/
│   ├── layout/
│   │   ├── Sidebar.svelte
│   │   ├── Topbar.svelte
│   │   └── PageShell.svelte
│   │
│   ├── market/
│   │   ├── MarketCard.svelte
│   │   ├── MarketRegime.svelte
│   │   └── Heatmap.svelte
│   │
│   ├── scanner/
│   │   ├── ScannerTable.svelte
│   │   ├── ScannerFilters.svelte
│   │   └── SignalBadge.svelte
│   │
│   ├── signal/
│   │   ├── SignalHeader.svelte
│   │   ├── ScoreBreakdown.svelte
│   │   ├── TimeframeConsensus.svelte
│   │   ├── SignalReasons.svelte
│   │   └── TradeLevels.svelte
│   │
│   └── charts/
│       ├── PriceChart.svelte
│       ├── EquityChart.svelte
│       └── DistributionChart.svelte
│
├── lib/
│   ├── api/
│   │   ├── binance.ts
│   │   ├── bybit.ts
│   │   └── market.ts
│   │
│   ├── indicators/
│   │   ├── ema.ts
│   │   ├── rsi.ts
│   │   ├── macd.ts
│   │   ├── stochastic.ts
│   │   ├── atr.ts
│   │   ├── adx.ts
│   │   └── volume.ts
│   │
│   ├── analysis/
│   │   ├── regime.ts
│   │   ├── structure.ts
│   │   ├── derivatives.ts
│   │   ├── orderflow.ts
│   │   └── volatility.ts
│   │
│   ├── strategies/
│   │   ├── trend-continuation.ts
│   │   ├── breakout.ts
│   │   ├── pullback.ts
│   │   ├── liquidity-sweep.ts
│   │   └── mean-reversion.ts
│   │
│   ├── signal/
│   │   ├── scorer.ts
│   │   ├── probability.ts
│   │   ├── risk.ts
│   │   └── explanation.ts
│   │
│   ├── backtest/
│   │   ├── engine.ts
│   │   ├── metrics.ts
│   │   └── simulator.ts
│   │
│   ├── stores/
│   │   ├── market.svelte.ts
│   │   ├── scanner.svelte.ts
│   │   ├── settings.svelte.ts
│   │   └── watchlist.svelte.ts
│   │
│   ├── storage/
│   │   └── local.ts
│   │
│   └── types/
│       ├── market.ts
│       ├── signal.ts
│       ├── strategy.ts
│       └── backtest.ts
│
└── pages/
    ├── Overview.svelte
    ├── Scanner.svelte
    ├── SignalDetail.svelte
    ├── Backtest.svelte
    └── Settings.svelte
```

---

# 5. Pages

MVP hanya membutuhkan:

```text
Overview
Scanner
Signal Detail
Backtest
Settings
```

Tidak perlu halaman:

```text
Users
Teams
Billing
Admin
Authentication
API Management
```

Karena ini aplikasi pribadi. Kita tidak sedang membangun Salesforce untuk Bitcoin.

---

# 6. Overview

Tujuan:

> Melihat kondisi market secara cepat.

Layout:

```text
┌─────────────────────────────────────────────────────┐
│ MARKET OVERVIEW                                     │
├─────────────────────────────────────────────────────┤
│ BTC        ETH        SOL        TOTAL OI           │
│ +2.41%     +1.82%     +4.21%     +3.7%             │
├─────────────────────────────────────────────────────┤
│                                                     │
│ MARKET REGIME                                       │
│                                                     │
│ BTC   BULLISH      ████████████████░░               │
│ ETH   BULLISH      ██████████████░░░░               │
│ SOL   NEUTRAL      ██████████░░░░░░░░               │
│                                                     │
├─────────────────────────────────────────────────────┤
│ TOP OPPORTUNITIES                                   │
│                                                     │
│ BTCUSDT   LONG    86    78.4%                       │
│ SOLUSDT   LONG    81    75.1%                       │
│ ETHUSDT   WAIT    52    48.2%                       │
│                                                     │
└─────────────────────────────────────────────────────┘
```

---

# 7. Scanner

Scanner adalah fitur paling penting.

## Filters

```text
Exchange
[ Binance ]

Market
[ USDT-M Futures ]

Timeframe
[ 15M ] [ 1H ] [ 4H ] [ 1D ]

Direction
[ ALL ] [ LONG ] [ SHORT ]

Minimum Score
[ 70 ]

Minimum Probability
[ 60% ]
```

## Scanner Table

```text
┌────────┬─────────┬───────┬─────┬──────┬───────┬────────────┐
│ Symbol │ Price   │ 24H   │ RSI │ OI   │ Score │ Signal     │
├────────┼─────────┼───────┼─────┼──────┼───────┼────────────┤
│ BTC    │ 112,420 │ +2.4% │ 64  │ +8%  │ 86    │ LONG       │
│ SOL    │ 210.44  │ +5.1% │ 68  │ +11% │ 81    │ LONG       │
│ ETH    │ 4,210   │ -0.8% │ 43  │ +4%  │ 52    │ WAIT       │
└────────┴─────────┴───────┴─────┴──────┴───────┴────────────┘
```

Scanner harus bisa:

- Sort
- Filter
- Search
- Favorite/watchlist
- Refresh
- Auto update
- Click → Signal Detail

---

# 8. Signal Detail

Contoh:

```text
BTCUSDT
Perpetual Futures

$112,420
+2.41%

LONG

Probability
78.4%

Quality Score
86 / 100

Expected Value
+0.91R

Risk / Reward
1 : 2.4
```

---

# 9. Price Chart

Chart utama menggunakan candlestick.

Overlay:

```text
EMA 20
EMA 50
EMA 200
VWAP
Support
Resistance
Entry
Stop Loss
Take Profit
```

Panel tambahan:

```text
Volume
RSI
MACD
Open Interest
Funding
CVD
```

User dapat mengaktifkan / mematikan indicator.

---

# 10. Multi-Timeframe Analysis

Timeframe:

```text
1D
4H
1H
15M
5M
```

Contoh:

```text
1D     BULLISH     87
4H     BULLISH     84
1H     BULLISH     82
15M    BULLISH     79
5M     PULLBACK    -
```

Consensus:

```text
4 / 4 BULLISH

STRONG LONG
```

Jika timeframe utama bertentangan:

```text
1D     BULLISH
4H     BULLISH
1H     BEARISH
15M    BEARISH
```

→ `NO TRADE`

---

# 11. Market Regime

Regime menentukan strategy yang relevan.

Possible states:

```text
TRENDING_BULL
TRENDING_BEAR
RANGING
HIGH_VOLATILITY
LOW_VOLATILITY
TRANSITION
```

Input:

```text
ADX
EMA structure
ATR
Bollinger width
Market structure
Volatility
Price action
```

Example:

```text
BTC

Trend:
BULLISH

Structure:
TRENDING

Volatility:
HIGH
```

---

# 12. Indicator Engine

## Trend

```text
EMA 20
EMA 50
EMA 200
SMA 200
ADX
```

## Momentum

```text
RSI
Stochastic
MACD
ROC
```

## Volatility

```text
ATR
Bollinger Bands
ATR %
```

## Volume

```text
Volume SMA
Relative Volume
OBV
VWAP
```

## Structure

```text
Higher High
Higher Low
Lower High
Lower Low
Support
Resistance
Breakout
Breakdown
Liquidity Sweep
```

---

# 13. Futures Data

Karena target utama adalah futures, data derivatives menjadi bagian penting.

Gunakan:

```text
Open Interest
OI Delta
Funding Rate
Long/Short Ratio
Liquidations
Mark Price
Index Price
Basis
Volume
Turnover
```

## Price + OI Context

### Price ↑ + OI ↑

Potential fresh participation.

### Price ↑ + OI ↓

Potential short covering.

### Price ↓ + OI ↑

Potential fresh short participation.

### Price ↓ + OI ↓

Potential long liquidation / deleveraging.

Interpretasi tidak boleh digunakan sendirian.

---

# 14. Order Flow

Jika data tersedia, gunakan:

```text
Bid/Ask Imbalance
Aggressive Buy Volume
Aggressive Sell Volume
CVD
Trade Delta
Liquidity Zones
```

Order flow digunakan sebagai confirmation.

Bukan:

```text
CVD naik → langsung LONG
```

Tetapi:

```text
Bullish structure
+
Bullish CVD
+
Positive delta
+
Increasing OI
=
Stronger confirmation
```

---

# 15. Strategy Engine

Strategy modular.

```ts
interface Strategy {
  name: string;

  detect(context: MarketContext): Setup | null;

  score(setup: Setup): number;

  calculateRisk(setup: Setup): RiskModel;
}
```

Initial strategies:

```text
TrendContinuation
Breakout
Pullback
LiquiditySweep
MeanReversion
ShortSqueeze
LongSqueeze
```

Flow:

```text
Market
 ↓
Detect Setup
 ↓
Evaluate Strategy
 ↓
Select Strongest Setup
 ↓
Probability
 ↓
Risk Filter
 ↓
Signal
```

---

# 16. Signal Scoring

Initial model:

| Component | Weight |
|---|---:|
| Trend | 20% |
| Structure | 20% |
| Momentum | 15% |
| Volume | 15% |
| Derivatives | 10% |
| Order Flow | 10% |
| Volatility | 10% |
| **Total** | **100%** |

Type:

```ts
type SignalScore = {
  trend: number;
  structure: number;
  momentum: number;
  volume: number;
  derivatives: number;
  orderFlow: number;
  volatility: number;
};
```

Formula awal:

```ts
const score =
  trend * 0.20 +
  structure * 0.20 +
  momentum * 0.15 +
  volume * 0.15 +
  derivatives * 0.10 +
  orderFlow * 0.10 +
  volatility * 0.10;
```

Bobot tersebut hanya baseline.

Bobot final harus ditentukan dari hasil backtesting.

---

# 17. Probability

Pisahkan:

```text
Quality Score
```

dari:

```text
Probability
```

Contoh:

```text
Quality Score: 86/100
Probability:   78.4%
```

Definisi probability:

> Probabilitas setup mencapai TP sebelum SL berdasarkan kondisi historis yang serupa.

---

# 18. Trade Label

Untuk backtest:

```text
Entry
 ↓
SL = -1R
TP = +2R
 ↓
Observe next N candles
```

Label:

```text
1 = TP hit first
0 = SL hit first
```

Target model:

```text
P(TP before SL)
```

Horizon disesuaikan dengan timeframe.

---

# 19. Expected Value

Formula:

```text
EV = (P(win) × Reward)
     -
     (P(loss) × Risk)
```

Contoh:

```text
Win probability = 62%
Reward = 2R
Loss = 1R

EV =
(0.62 × 2) - (0.38 × 1)

= +0.86R
```

Signal ideal:

```text
Probability > threshold
AND
EV > 0
AND
R:R >= minimum
```

---

# 20. Risk Engine

Risk engine menentukan:

```text
Entry
Stop Loss
Take Profit
Risk / Reward
Position Size
Liquidation Distance
Funding Impact
```

Signal harus ditolak jika:

```text
EV <= 0
```

atau:

```text
R:R terlalu kecil
```

atau:

```text
SL terlalu dekat
```

atau:

```text
Liquidation terlalu dekat
```

---

# 21. Signal Explanation

Setiap signal wajib bisa menjelaskan alasannya.

Example:

```text
WHY LONG?

✓ 1D trend bullish
✓ 4H higher-high structure
✓ Price above EMA 20/50/200
✓ RSI 64
✓ MACD positive
✓ Relative volume 1.42x
✓ OI increased 8.2%
✓ Funding neutral
✓ Positive CVD

RISKS

⚠ Daily resistance nearby
⚠ ATR elevated
⚠ Funding increasing
```

Tujuan:

> User dapat memahami signal tanpa harus menebak bagaimana score dibuat.

---

# 22. Local Data Storage

Karena aplikasi personal, tidak perlu database server.

Gunakan:

```text
localStorage
```

untuk:

- Settings
- Watchlist
- Scanner filters
- UI preferences
- Selected indicators

Gunakan:

```text
IndexedDB
```

untuk:

- Cached candles
- Signal history
- Backtest results
- Historical datasets

Jika dataset menjadi sangat besar, pertimbangkan:

```text
SQLite
DuckDB
```

Tetapi jangan memasang database cuma karena database terdengar profesional.

---

# 23. Exchange Integration

Mulai dari satu exchange:

```text
Binance Futures
```

Kemudian jika dibutuhkan:

```text
Bybit
OKX
```

Buat adapter:

```ts
interface ExchangeAdapter {
  getMarkets(): Promise<Market[]>;
  getCandles(
    symbol: string,
    timeframe: string
  ): Promise<Candle[]>;

  getFundingRate(symbol: string): Promise<number>;

  getOpenInterest(symbol: string): Promise<OpenInterest>;

  subscribeMarket(
    symbol: string,
    callback: (data: MarketUpdate) => void
  ): () => void;
}
```

Dengan begitu logic analysis tidak bergantung langsung pada Binance.

---

# 24. WebSocket

Untuk real-time:

```text
Exchange WebSocket
       ↓
Svelte application
       ↓
Market Store
       ↓
Indicator calculation
       ↓
Signal recalculation
       ↓
UI update
```

Untuk personal use, pendekatan direct WebSocket dapat digunakan selama exchange mengizinkan koneksi browser/CORS dan tidak ada secret credential yang dibutuhkan.

Jika ada masalah browser restriction:

```text
Vite dev proxy
```

cukup sebagai solusi awal.

Tidak perlu membuat backend permanen.

---

# 25. Svelte 5 State

Gunakan runes.

Example:

```ts
// market.svelte.ts

export const market = $state({
  symbols: [],
  selectedSymbol: 'BTCUSDT',
  timeframe: '1h',
  connected: false
});
```

Scanner:

```ts
export const scanner = $state({
  minScore: 70,
  minProbability: 60,
  direction: 'all',
  sortBy: 'score'
});
```

Derived:

```ts
const filteredSignals = $derived(
  signals.filter(
    signal =>
      signal.score >= scanner.minScore &&
      signal.probability >= scanner.minProbability
  )
);
```

---

# 26. Core Types

## Candle

```ts
type Candle = {
  symbol: string;
  timeframe: string;
  timestamp: number;

  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};
```

## Signal

```ts
type Signal = {
  id: string;
  symbol: string;
  timeframe: string;

  direction:
    | 'LONG'
    | 'SHORT'
    | 'WAIT'
    | 'NO_TRADE';

  score: number;
  probability: number;
  expectancy: number;

  entry: number;
  stopLoss: number;
  takeProfit: number;

  riskReward: number;

  strategy: string;

  reasons: string[];
  risks: string[];

  createdAt: number;
};
```

---

# 27. Backtesting

Backtest harus mensimulasikan kondisi yang mendekati trading nyata.

Include:

```text
Trading Fee
Slippage
Funding Fee
Entry Delay
Spread
```

Metrics:

```text
Win Rate
Profit Factor
Net Return
Maximum Drawdown
Expectancy
Sharpe Ratio
Sortino Ratio
Number of Trades
Average R
Max Consecutive Loss
```

---

# 28. Backtest Data Split

Gunakan:

```text
Training
    ↓
Validation
    ↓
Out-of-Sample
    ↓
Forward Test
```

Example:

```text
2023 → Training
2024 → Validation
2025 → Out-of-Sample
2026 → Forward Test
```

Jangan optimize parameter berdasarkan data test.

---

# 29. Machine Learning

ML bukan prioritas MVP.

Jangan mulai dengan:

```text
Candlestick
 ↓
AI
 ↓
BUY BTC
```

Jika nanti digunakan, ML fokus pada:

```text
Probability of TP before SL
```

Pipeline:

```text
Historical Data
      ↓
Feature Engineering
      ↓
Setup Labels
      ↓
Model Training
      ↓
Probability Calibration
      ↓
Walk-Forward Validation
      ↓
Production
```

Potential features:

```text
RSI
MACD
EMA distance
ATR
Relative Volume
OI Delta
Funding
Liquidations
CVD
Order Imbalance
Market Regime
Multi-Timeframe Trend
Support/Resistance Distance
Volatility
```

---

# 30. Accuracy Strategy

Akurasi tidak didefinisikan hanya sebagai win rate.

Evaluasi:

```text
Win Rate
Profit Factor
Expectancy
Maximum Drawdown
Expected Value
Risk-adjusted Return
Out-of-Sample Performance
Performance by Market Regime
Performance by Timeframe
Performance by Strategy
```

Contoh:

```text
Strategy A

Win Rate:      61%
R:R:           1:2
EV:            Positive
Drawdown:      Controlled
OOS:           Stable
```

lebih menarik daripada:

```text
Strategy B

Win Rate:      80%
R:R:           1:0.5
Drawdown:      Large
OOS:           Poor
```

---

# 31. No-Trade Filters

Ini bagian penting untuk mengurangi signal sampah.

Reject signal ketika:

```text
Probability terlalu rendah
EV <= 0
R:R terlalu rendah
HTF conflict
Extreme volatility
Low liquidity
Spread terlalu besar
Funding terlalu crowded
Entry terlalu dekat resistance/support
Setup sudah terlalu jauh dari ideal entry
```

Output:

```text
NO TRADE
```

---

# 32. Signal Lifecycle

```text
Market Update
      ↓
Calculate Features
      ↓
Market Regime
      ↓
Detect Setup
      ↓
Score Setup
      ↓
Estimate Probability
      ↓
Risk Check
      ↓
┌───────────────┐
│               │
VALID         INVALID
│               │
↓               ↓
SIGNAL        NO TRADE
│
↓
Monitor
│
├── TP HIT
├── SL HIT
└── EXPIRED
```

Signal yang sudah selesai tetap disimpan ke IndexedDB untuk evaluasi.

---

# 33. Personal Dashboard Priorities

Karena hanya digunakan sendiri, prioritasnya:

### P0 — Wajib

```text
Market Scanner
Multi-Timeframe
Signal Score
Probability
Risk/Reward
Price Chart
Signal Explanation
Backtest
Watchlist
Realtime Market Data
```

### P1 — Penting

```text
Open Interest
Funding
Liquidations
CVD
Order Flow
Market Regime
Signal History
```

### P2 — Nanti

```text
Machine Learning
Multiple Exchanges
Telegram Alert
Discord Alert
Advanced Order Book
Automated Parameter Optimization
```

### Tidak perlu untuk sekarang

```text
Authentication
User Management
Billing
Cloud Database
Microservices
Kubernetes
Admin Panel
```

---

# 34. Development Roadmap

## Phase 1 — UI Foundation

```text
Svelte 5
Vite
TypeScript
Tailwind
shadcn-svelte

↓
Layout
Sidebar
Topbar
Theme
Mock data
```

## Phase 2 — Scanner

```text
Scanner table
Filters
Sorting
Watchlist
Signal badges
```

## Phase 3 — Signal Detail

```text
Candlestick
Indicators
Multi-timeframe
Score breakdown
Entry / SL / TP
Signal explanation
```

## Phase 4 — Real Market Data

Start:

```text
Binance Futures
```

Implement:

```text
OHLCV
Trades
Funding
Open Interest
Liquidations
WebSocket
```

## Phase 5 — Analysis Engine

```text
Indicators
Market Structure
Market Regime
Derivatives
Strategy
Scoring
Risk
```

## Phase 6 — Backtesting

```text
Historical candles
Strategy simulator
Fee
Funding
Slippage
Metrics
Equity curve
```

## Phase 7 — Signal Improvement

```text
Probability model
Parameter optimization
Walk-forward testing
Regime analysis
```

## Phase 8 — Optional

```text
ML
Alerts
Multiple Exchanges
Advanced Order Flow
```

---

# 35. Recommended First Version

Versi pertama jangan terlalu ambisius.

```text
Svelte 5
Vite
TypeScript
Tailwind
Lightweight Charts

        ↓

Binance Futures

        ↓

BTC
ETH
SOL
XRP
BNB
DOGE
dan top liquid pairs

        ↓

15M
1H
4H
1D

        ↓

EMA
RSI
MACD
ATR
Volume
Market Structure
Open Interest
Funding

        ↓

Market Regime
        ↓
Setup Detection
        ↓
Signal Score
        ↓
Risk / Reward
        ↓
LONG / SHORT / WAIT / NO TRADE
```

Setelah versi ini stabil, baru tambahkan CVD, liquidation analysis, order flow, dan probability model.

---

# 36. Final Architecture

```text
┌─────────────────────────────────────────────┐
│              SVELTE 5 + VITE                │
│                                             │
│  ┌──────────────┐    ┌──────────────────┐  │
│  │ Market Data  │───▶│ Market Store     │  │
│  └──────────────┘    └────────┬─────────┘  │
│                              │              │
│                     ┌────────▼─────────┐    │
│                     │ Indicator Engine │    │
│                     └────────┬─────────┘    │
│                              │              │
│                     ┌────────▼─────────┐    │
│                     │ Market Regime    │    │
│                     └────────┬─────────┘    │
│                              │              │
│                     ┌────────▼─────────┐    │
│                     │ Strategy Engine  │    │
│                     └────────┬─────────┘    │
│                              │              │
│                     ┌────────▼─────────┐    │
│                     │ Signal Scoring   │    │
│                     └────────┬─────────┘    │
│                              │              │
│                     ┌────────▼─────────┐    │
│                     │ Probability      │    │
│                     └────────┬─────────┘    │
│                              │              │
│                     ┌────────▼─────────┐    │
│                     │ Risk Engine      │    │
│                     └────────┬─────────┘    │
│                              │              │
│          ┌───────────────────▼────────────┐ │
│          │ LONG / SHORT / WAIT / NO TRADE│ │
│          └────────────────────────────────┘ │
│                                             │
│  IndexedDB / localStorage                  │
│  ├── Watchlist                             │
│  ├── Signal History                        │
│  ├── Cached Candles                        │
│  └── Backtest Results                      │
└─────────────────────────────────────────────┘
```

---

# 37. Core Philosophy

> **Build a personal market analysis tool, not a distributed system.**

The complexity should exist in the **analysis**, not in the infrastructure.

The application should spend its complexity budget on:

```text
Better Features
Better Market Regime Detection
Better Setup Detection
Better Probability Estimation
Better Risk Management
Better Backtesting
```

Not on:

```text
Microservices
Cloud Infrastructure
Authentication
Database Clusters
DevOps
```

The actual product loop is:

```text
Market Data
    ↓
Features
    ↓
Market Regime
    ↓
Setup
    ↓
Probability
    ↓
Risk
    ↓
Signal
    ↓
Outcome
    ↓
Backtest / Evaluation
    ↓
Improve Strategy
```
