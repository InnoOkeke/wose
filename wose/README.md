# Wose app

The native Android app for Wose, built with Expo 58, React Native 0.88, `@solana/kit`, and `@wallet-ui/react-native-kit` (Mobile Wallet Adapter). Package name `app.wose.mobile`.

## Setup

```bash
npm install
cp .env.example .env
```

| Variable | Purpose |
|---|---|
| `EXPO_PUBLIC_API_URL` | URL of the Wose Worker (see `../worker`). |
| `EXPO_PUBLIC_SOLANA_RPC_URL` | Solana mainnet RPC URL (point to `<worker-url>/rpc` so no RPC key ships in the APK). |

The app never holds the CoinGecko key or a private RPC key. All CoinGecko requests go through the Worker.

## Run and build

```bash
npx expo run:android            # build and install a development build
npx expo start --dev-client     # start Metro for an installed dev build
```

A native build is required. Expo Go does not include Mobile Wallet Adapter, the camera scanner, NFC/HCE, the home-screen widget, or the share-image modules.

For building a release APK signed with `wose-release.jks`, see [SIGNING.md](SIGNING.md).

## Screens

| Route | Screen |
|---|---|
| `(tabs)/index` | Discover: wallet today, actions (Buy / Sell, Check safety, Blink, Wallet scan), movers, sectors, news |
| `(tabs)/market` | Market: crypto, tokenized stocks (`xStocks`), and commodities, with search and watchlist star |
| `(tabs)/earn` | Earn: Solana lending and liquid staking rates, highlighting in-app venues |
| `(tabs)/wallet` | Wallet: balance, PnL, Seeker card (SKR + SGT check + `.skr` domain), security, dust sweeper, watchdog, assets, Pay & Receive |
| `token/[mint]`, `stock/[id]` | Token detail: chart, RWA reference spread, safety verdict, activity, entry-based exit alerts, share card, and simulated swap |
| `earn/[id]` | Earn detail: live position balance and simulated Deposit / Withdraw (Jupiter Lend & Kamino) or staking swap |
| `receive`, `pay`, `scan`, `blink` | Solana Pay requests in any token, Android HCE phone-to-phone NFC tap-to-pay, QR/NFC scanner, and blinks |
| `ramp`, `ramp/[provider]` | Buy / Sell flow by token, country (device location), payment/payout method, and provider |
| `sweep` | Dust sweeper & rent unlocker: batch-swap small balances to SOL via Jupiter and close emptied token accounts |
| `health`, `alerts`, `watchlist`, `sectors`, `news`, `profile` | Wallet security & rent reclaim, Holdings Watchdog & one-tap swap alerts, watchlist, sectors, news, SGT profile & appearance |

## Code layout

- `src/app/` routes (`expo-router`).
- `src/components/` shared UI: token rows, charts, safety findings, swap sheet, `TxReview`, `SeekerCard`, token picker, share card, ramp sheet.
- `src/lib/` API client, wallet & portfolio helpers, Seeker SGT/domain hooks, Solana Pay, NFC & Android HCE, blinks, currency, countries.
- `src/widget/` native Android home-screen widget (`react-native-android-widget`).
- `plugins/` Expo config plugins (`withReleaseSigning.js`, `withNfcHce.js`) that persist release signing and Android HCE across `expo prebuild`.
- `src/theme.ts` light/dark palettes, fonts, and type scale.

## Notes

- Fonts: Bricolage Grotesque for display, Plus Jakarta Sans for text.
- Light and dark mode: saved on the device; changing it reloads the app.
- Data shown is real CoinGecko and Solana data, credited on screen. Missing data shows as missing.
