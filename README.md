# Wose

Wose is a native Android app for the Solana Seeker. It checks a token before you buy it, shows the market with real CoinGecko data, and lets you pay, get paid, buy, sell and earn from one wallet. Wallet connection and signing go through Mobile Wallet Adapter, so Wose never holds your keys.

Built for the Superteam Earn "Long Tail: Seeker Mobile Apps with CoinGecko data" hackathon.

## Repository layout

| Folder | What it is |
|---|---|
| `wose/` | The Expo / React Native Android app (Expo 58, React Native 0.88, `@solana/kit`, Mobile Wallet Adapter). See [wose/README.md](wose/README.md). |
| `worker/` | Cloudflare Worker backend. Keeps the CoinGecko key off the phone, runs the safety checks, builds transactions and sends price alerts. |
| `design/` | Logo and icon sources. |

## Features

- **Discover:** your wallet today (balance, today's change, what moved, PnL, security), movers (trending, hot, gainers, losers), sectors and crypto news.
- **Market:** crypto (trending, new, top volume), tokenized stocks (xStocks) and tokenized commodities that trade on Solana. A star icon opens your watchlist.
- **Token screen:** price chart from 1 hour to 1 year, overview, safety, activity and about tabs, a buy and sell dock, price alerts and a shareable image card.
- **Safety check:** one verdict built from the token's onchain rules (mint and freeze authority, Token-2022 extensions), copycat and honeypot checks, liquidity, pool age, holder concentration, creator holding and locked liquidity.
- **Swap:** Jupiter orders. Before you sign, the exact transaction is simulated and reviewed. Unsafe buys are blocked and risky ones need a hold to confirm.
- **Wallet:** holdings priced by CoinGecko, PnL, and a security scan that finds token approvals (with Revoke), risky or frozen tokens and rent you can reclaim.
- **Pay and receive:** request any SOL or SPL token with a Solana Pay QR or a blink link. Payers can pay with any token they hold. Payments are confirmed onchain by reference key.
- **Blinks:** open any Solana Action. Wose simulates the transaction and checks it for wallet-drainer instructions before you sign.
- **Buy and sell:** choose a token and country, then a payment or payout method (mobile money, bank, card, ACH, cash), then a matching provider (Centiiv, MoneyGram, MoonPay, Coinbase, Paybis, Alchemy Pay).
- **Earn:** lending and liquid staking rates on Solana.
- **Alerts:** push notifications when a token rises above, falls below or drops by a set percentage, or when its liquidity falls.
- **Light and dark mode:** follows the phone or can be set in Profile.

## How CoinGecko data is used

All market data comes from the CoinGecko Pro API through the Worker: onchain token and pool data (prices, OHLCV charts, liquidity, holders, trades, safety fields), coin markets and categories (stocks, commodities, sectors, stablecoins, memes, liquid staking), wallet PnL, news and fiat rates for local-currency prices. CoinGecko is credited next to the data on every screen.

The app shows no mock data and no fallbacks. When data is missing it shows as missing, and when a call fails the real error is shown.

## How Solana Mobile is used

- Mobile Wallet Adapter for connecting and signing (swaps, payments, blinks, revokes).
- Solana Pay transfer requests and Solana Actions for payment requests.
- Solana RPC for balances, token accounts, simulation and payment verification.

## Running it

### Worker

```bash
cd worker
npm install
cp .dev.vars.example .dev.vars   # add your CoinGecko Pro key
npx wrangler dev
```

Deploy with `npx wrangler deploy` after setting secrets with `npx wrangler secret put COINGECKO_API_KEY`. Settings and thresholds are vars in `worker/wrangler.toml`. Ramp providers stay "not set up" until their own keys are added as secrets.

### App

```bash
cd wose
npm install
cp .env.example .env              # set EXPO_PUBLIC_API_URL to your Worker URL
npx expo run:android
```

The app needs a development build (not Expo Go) because it uses native modules such as Mobile Wallet Adapter and the camera.

## Secrets

The CoinGecko key and all provider keys live only in Worker secrets. Nothing secret ships in the app or is committed to this repository.
