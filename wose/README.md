# Wose app

The Android app for Wose, built with Expo 58, React Native 0.88, `@solana/kit` and `@wallet-ui/react-native-kit` (Mobile Wallet Adapter). Package name `app.wose.mobile`.

## Setup

```bash
npm install
cp .env.example .env
```

| Variable | Purpose |
|---|---|
| `EXPO_PUBLIC_API_URL` | URL of the Wose Worker (see `../worker`). |
| `EXPO_PUBLIC_SOLANA_RPC_URL` | Solana mainnet RPC used for balances and transactions. |

The app never holds the CoinGecko key. All CoinGecko calls go through the Worker.

## Run

```bash
npx expo run:android            # build and install a development build
npx expo start --dev-client     # start Metro for an installed build
```

A development build is required. Expo Go does not include Mobile Wallet Adapter, the camera scanner or the share-image modules.

## Screens

| Route | Screen |
|---|---|
| `(tabs)/index` | Discover: wallet today, actions (Buy / Sell, Check safety, Blink, Wallet scan), movers, sectors, news |
| `(tabs)/market` | Market: crypto, stocks and commodities, with search and the watchlist star |
| `(tabs)/earn` | Earn: lending and liquid staking rates |
| `(tabs)/wallet` | Wallet: balance, PnL, assets, Pay and Receive |
| `token/[mint]`, `stock/[id]` | Token detail with chart, safety, activity, about, alerts, share and buy / sell |
| `receive`, `pay`, `scan`, `blink` | Solana Pay requests in any token, payment, QR scanner and blinks |
| `ramp`, `ramp/[provider]` | Buy and sell by token, country, method and provider |
| `health`, `alerts`, `watchlist`, `sectors`, `news`, `profile` | Wallet scan, price alerts, watchlist, sectors, news, profile and appearance |

## Code layout

- `src/app/` routes (expo-router).
- `src/components/` shared UI: token rows, charts, safety findings, swap sheet, token picker, share card, ramp sheet.
- `src/lib/` API client, wallet and portfolio helpers, Solana Pay, blinks, currency, countries.
- `src/theme.ts` colours (light and dark), fonts and type scale.

## Notes

- Fonts: Bricolage Grotesque for display, Plus Jakarta Sans for text.
- Light and dark mode: the choice is saved on the device and the app reloads to apply it.
- Data shown is always real CoinGecko and Solana data, credited on screen. Missing data shows as missing.
