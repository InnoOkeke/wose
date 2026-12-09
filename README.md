# Wose

Check any Solana token before you buy it. Scan a token QR code or paste an address, get a plain-English risk check built from CoinGecko onchain data, then buy it with SOL through your mobile wallet.

Wose is a native Android app for Solana Seeker, built for the [Long Tail: Seeker Mobile Apps with Coingecko Data](https://superteam.fun/earn/listing/long-tail-seeker-mobile-apps-with-coingecko-data) track.

## Features

- **Scan before you buy.** Point the camera at a token QR code (a bare address, a `solana:` URI or a URL containing an address), or paste an address.
- **Plain-English risk check.** Liquidity, trading age, top-10 holder share, largest holder, mint authority, freeze authority, honeypot flag and recent sell pressure. Each signal is rated OK, Caution, High risk or Unknown, with a one-line explanation and an overall verdict.
- **Buy in the app.** Enter an amount of SOL. Jupiter builds the swap, your wallet signs it through Mobile Wallet Adapter, and Jupiter lands it on mainnet.
- **Portfolio.** SOL, SPL and Token-2022 balances for the connected wallet, priced by CoinGecko, with a total value.

No demo mode and no mock data. Every screen shows live mainnet data. If a request fails, the app shows the real error.

## Repository layout

| Path | What it is |
| --- | --- |
| `wose/` | The Android app (Expo, React Native, Solana Kit, Mobile Wallet Adapter, Uniwind) |
| `worker/` | Backend proxy on Cloudflare Workers. Holds the CoinGecko key and calls CoinGecko and Jupiter. |
| `design/` | Logo and icon sources (SVG and PNG) |

## How CoinGecko API is used

All CoinGecko calls go through the Worker (`worker/src/index.ts`). The app never sees the API key. The Worker uses these onchain endpoints on the Solana network:

| Endpoint | Used for |
| --- | --- |
| `GET /onchain/networks/solana/tokens/{address}` | Name, symbol, price, market cap, FDV, 24h volume, total liquidity |
| `GET /onchain/networks/solana/tokens/{address}/info` | Mint and freeze authority, honeypot flag, holder distribution (top 10 share), GT score |
| `GET /onchain/networks/solana/tokens/{address}/top_holders` | Largest single holder share |
| `GET /onchain/networks/solana/tokens/{address}/pools` | Pool creation dates (trading age) and top pools |
| `GET /onchain/networks/solana/tokens/{address}/trades` | Recent buy and sell volume (sell pressure) |
| `GET /onchain/networks/solana/tokens/multi/{addresses}` | Prices and metadata for portfolio holdings |

The thresholds that turn raw data into OK, Caution and High risk are config values in `worker/wrangler.toml`, not values in code. CoinGecko is credited on every screen that shows its data.

## How Solana Mobile is used

- The app was scaffolded with `npx solana-mobile@latest create` from the `expo-kit-uniwind` template.
- **Mobile Wallet Adapter** (`@wallet-ui/react-native-kit`) handles connect, disconnect and transaction signing. The buy flow decodes Jupiter's swap transaction with `@solana/kit`, sends it to the wallet for signing over MWA, and submits the signed transaction.
- **Solana RPC** (mainnet) reads the connected wallet's SOL and token-account balances for the portfolio.
- It is native Android only. It is not a web app or a wrapped PWA.

## Architecture

```
Android app (wose/)
  |  camera QR / paste  ->  token screen  ->  MWA sign
  v
Cloudflare Worker (worker/)          Solana RPC (balances)
  |-- CoinGecko onchain API (key stored as a Worker secret)
  '-- Jupiter Swap API v2 (/order, /execute)
```

Worker endpoints:

| Endpoint | Purpose |
| --- | --- |
| `GET /health` | Liveness check |
| `GET /v1/token/{mint}/check` | Full risk check for one token |
| `GET /v1/tokens?addresses=a,b,c` | Prices for up to 30 tokens |
| `GET /v1/swap/order` | Jupiter swap order for the connected wallet |
| `POST /v1/swap/execute` | Submit the wallet-signed swap |

## Setup

### Requirements

- Node.js 20 or later
- Android SDK and JDK 17 (for building the app)
- A Cloudflare account (free) for the Worker
- A CoinGecko API key
- An Android device or emulator with a Mobile Wallet Adapter wallet (Phantom, Solflare, or the Seeker wallet). The [Fake Wallet](https://docs.solanamobile.com) works for testing connect and sign.

### 1. Deploy the Worker

```bash
cd worker
npm install
npx wrangler login
npx wrangler secret put COINGECKO_API_KEY
# optional, for higher Jupiter rate limits:
npx wrangler secret put JUPITER_API_KEY
npx wrangler deploy
```

For local development, copy `.dev.vars.example` to `.dev.vars`, fill in the key, and run `npx wrangler dev`.

### 2. Configure the app

```bash
cd wose
cp .env.example .env
```

| Variable | Value |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | Your deployed Worker URL, for example `https://wose-proxy.<subdomain>.workers.dev` |
| `EXPO_PUBLIC_SOLANA_RPC_URL` | A Solana mainnet RPC URL. A dedicated provider (Helius, Triton) is recommended over the rate-limited public endpoint. |

The app stops at startup with a clear error if either variable is missing.

### 3. Run on Android

```bash
cd wose
npm install
npm run android
```

This builds a development client and installs it on the connected device or emulator.

## APK

The installable APK will be linked here from a GitHub release.

## Screenshots

To be added.

## License

MIT
