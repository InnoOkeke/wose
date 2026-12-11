# Wose

Wose is a native Android app for the Solana Seeker built during the Superteam Earn "Long Tail: Seeker Mobile Apps with CoinGecko data" hackathon (December 2026). It runs on Solana mainnet, checks token risk before you buy, tracks wallet PnL and yield, and supports phone-to-phone NFC tap-to-pay. Wallet connection and signing go through Mobile Wallet Adapter (`@wallet-ui/react-native-kit` and `@solana/kit`), so Wose never holds your keys.

## Repository layout

| Folder / File | What it is |
|---|---|
| `wose/` | Expo / React Native Android app (Expo 58, React Native 0.88, `@solana/kit`, Mobile Wallet Adapter). See [wose/README.md](wose/README.md). |
| `worker/` | Cloudflare Worker backend (`https://wose-proxy.inno-okeke.workers.dev`). Keeps the CoinGecko and RPC keys off the device, runs safety checks, simulates transactions, verifies SGT ownership, and runs the 2-minute alert cron. |
| `listing/` | Store icon (`512x512`) and banner (`1200x600`) for the Solana dApp Store. |
| `design/` | Logo and icon sources. |
| `PRIVACY.md` | App privacy policy covering camera, location, NFC, and push alerts. |

## What is live and runnable today

- **Discover:** connected wallet summary (total balance, 24h change, what moved today, PnL, security status), quick actions (**Buy / Sell**, Check safety, Blink, Wallet scan), market movers (trending, hot turnover-to-market-cap, gainers, losers), sectors, and crypto news.
- **Market & Watchlist:** Solana tokens (trending, new, top volume), tokenized stocks (`xStocks`), tokenized commodities, token search, and a starred watchlist.
- **Token intelligence & Safety check:** 1H–1Y price charts, overview, safety verdict, activity (buy/sell flow, D1-recorded liquidity trend, large trades), about details, and a shareable image card. The safety verdict combines onchain mint/freeze authority, Token-2022 extensions, copycat and honeypot checks, liquidity, pool age, holder concentration, creator holdings, and locked liquidity.
- **Swap:** Jupiter orders simulated and reviewed before signing. Unsafe buys are blocked and risky ones require hold-to-confirm.
- **Earn (in-app):** Solana lending and liquid staking rates from Jupiter Lend, Kamino vaults, and DefiLlama. Shows your live deposited balance from the receipt token and builds, simulates, scans, and signs **Deposit** and **Withdraw** transactions in-app for Jupiter Lend and Kamino vaults, plus in-app swaps for liquid staking tokens.
- **Wallet, Dust Sweeper & Seeker features:** CoinGecko-priced holdings, allocation bar, realized/unrealized PnL, security scan (revoke token approvals, inspect risky/frozen tokens, reclaim SOL rent), **Sweep dust & unlock rent** (batch-swaps small leftover tokens under \$1/\$5/\$10 into SOL via Jupiter in one wallet prompt, then closes the emptied accounts to return their `~0.002 SOL` rent), **SKR balance & live CoinGecko price**, **`.skr` domain resolution**, and **server-verified Seeker Genesis Token (SGT)** ownership using Sign-in-with-Solana (SIWS) and single-use D1 nonces.
- **Pay, Receive, Blinks & NFC tap-to-pay:** request any SOL or SPL token via Solana Pay QR, Blink link, physical NFC tag, or **phone-to-phone Android HCE tap-to-pay** (the Receive screen acts as a contactless NFC tag so tapping another phone on Scan transfers the payment request directly, and prompts to open Android settings if NFC is off). Payers can pay with any token they hold, confirmed onchain by reference key. Any Solana Action (blink) is simulated and scanned for wallet-drainer instructions before signing.
- **Buy / Sell (fiat on/off-ramp):** full in-app flow to pick a token (`USDC`, `USDT`, `SOL`), country (pre-filled via device location), payment/payout method (mobile money, bank, card, ACH, cash), and matching provider (Centiiv, MoneyGram, MoonPay, Coinbase, Paybis, Alchemy Pay). The UI, country/method filtering, and Worker endpoints are live; providers show "Not set up" until their own API keys are configured as Worker secrets.
- **Alerts, Holdings Watchdog, One-Tap Swap & Widget:** push notifications checked every 2 minutes by cron (rise above, fall below, drop %, liquidity drop), **entry-based exit presets** (**Break-even**, **+50% entry**, **2× entry**, **-15% / -25% stop** calculated from CoinGecko's Wallet PnL average buy price), **Holdings Watchdog** (one-tap auto-protection across held tokens for `-20%` 24h crashes or `-50%` pool liquidity drains), **one-tap notification action buttons** (**Buy**, **Sell**, **Check safety** opening straight into the swap sheet or safety tab), a native Android home-screen widget, and System / Light / Dark mode in Profile.

## How CoinGecko data is used

All market data comes from the CoinGecko Pro API through the Cloudflare Worker: onchain token and pool data (prices, OHLCV charts, liquidity, top holders, trades, safety fields), coin markets and categories (`xstocks-ecosystem`, `tokenized-commodities`, sectors, stablecoins, memes, liquid staking), wallet PnL, news, fiat FX rates, and SKR pricing. Every screen credits CoinGecko with a linked **Powered by CoinGecko API** attribution.

The app shows no mock data or fake fallbacks. When data is missing it shows as missing, and when a request fails the real error is shown.

## How Solana Mobile is used

- **Mobile Wallet Adapter** (`@wallet-ui/react-native-kit` + `@solana/kit`) for wallet connect, Sign-in-with-Solana, and transaction signing (swaps, Earn deposits/withdrawals, payments, blinks, revokes, rent reclaim).
- **`@solana-mobile/skr-genesis-token`** on the Worker for server-verified SGT ownership (paired with atomic single-use SIWS nonces in D1) and **`@solana-mobile/skr-domain`** for `.skr` domain resolution.
- **Solana Pay, Solana Actions (blinks), and Android HCE** (`HostApduService`) for phone-to-phone tap-to-pay.

## How to run the project

### Option 1: Install the release APK (GitHub Releases)

1. Download the signed `app-release.apk` from this repository's **Releases** page and allow installs from unknown sources on Android.
2. Install a Mobile Wallet Adapter wallet (Seeker built-in wallet, Phantom, Solflare, Jupiter, or Solana Mobile's Fake Wallet on an emulator).
3. If testing on an Android emulator and you want push alerts, use a **Google Play** system image (Firebase Cloud Messaging requires Google Play services; the alert cron runs every 2 minutes).
4. The release APK points directly at the live Worker (`https://wose-proxy.inno-okeke.workers.dev`), so no local server is needed.

### Option 2: Run or deploy the Worker (`worker/`)

```bash
cd worker
npm install
cp .dev.vars.example .dev.vars   # add your COINGECKO_API_KEY
npx wrangler d1 migrations apply wose --local
npx wrangler dev
```

To deploy your own Worker instance:

```bash
npx wrangler secret put COINGECKO_API_KEY
# Optional: set a keyed mainnet RPC URL (defaults to SOLANA_RPC_URL_VAR in wrangler.toml)
npx wrangler secret put SOLANA_RPC_URL
npx wrangler d1 migrations apply wose --remote
npx wrangler deploy
```

Settings and thresholds live in `worker/wrangler.toml`. Buy / Sell ramp providers remain "not set up" until their provider keys are added as secrets.

### Option 3: Run or build the Android app (`wose/`)

```bash
cd wose
npm install
cp .env.example .env
```

Set `EXPO_PUBLIC_API_URL` to your Worker URL (e.g. `https://wose-proxy.inno-okeke.workers.dev`) and `EXPO_PUBLIC_SOLANA_RPC_URL` to `<your-worker-url>/rpc` so no private RPC key is baked into the APK.

```bash
npx expo run:android            # build and run a development build (Expo Go is not supported)
```

For building a release APK signed with `wose-release.jks`, see [wose/SIGNING.md](wose/SIGNING.md).

## Secrets & security

The CoinGecko API key, optional keyed Solana RPC URL (exposed only as a read-only `/rpc` proxy), and any ramp provider keys live only on the Cloudflare Worker. Nothing secret is bundled in the APK or committed to this repository.
