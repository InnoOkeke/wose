<p align="center">
  <img src="assets/icon.png" alt="Wose logo" width="120" />
</p>

<h1 align="center">Wose</h1>

<p align="center">
  <strong>Check any Solana token before you buy it.</strong><br />
  Scan a QR code, read a plain-English risk check from CoinGecko onchain data, and buy with your mobile wallet.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/platform-Android-C4572F" alt="Android" />
  <img src="https://img.shields.io/badge/Solana-mainnet-C4572F" alt="Solana mainnet" />
  <img src="https://img.shields.io/badge/data-CoinGecko-C4572F" alt="CoinGecko" />
  <img src="https://img.shields.io/badge/wallet-Mobile%20Wallet%20Adapter-C4572F" alt="Mobile Wallet Adapter" />
</p>

---

## What it does

| | |
| --- | --- |
| **Scan** | Point the camera at a token QR code, or paste an address. Wose accepts a bare address, a `solana:` URI, or a URL that contains one. |
| **Check** | Wose rates eight signals as **OK**, **Caution**, **High risk** or **Unknown**, each with a one-line explanation, and gives an overall verdict. |
| **Buy** | Enter an amount of SOL. Jupiter builds the swap, your wallet signs it over Mobile Wallet Adapter, and it lands on mainnet. |
| **Portfolio** | See the connected wallet's SOL, SPL and Token-2022 holdings, priced by CoinGecko, with a total value. |

### Signals in the risk check

- **Liquidity:** can you sell later without crashing the price?
- **Trading age:** how long the oldest pool has existed. Brand-new pools are where most rugs happen.
- **Top 10 holders:** share of supply held by the ten largest wallets.
- **Largest holder:** share held by the single biggest wallet.
- **Mint authority:** whether someone can still create more tokens.
- **Freeze authority:** whether someone can still freeze your tokens.
- **Honeypot:** whether the token is flagged as one you can't sell.
- **Recent sell pressure:** share of recent trade volume that was selling.

The warn and danger thresholds are config values in the backend (`wrangler.toml`), not values in code.

> **No demo mode and no mock data.** Every screen shows live mainnet data. If a request fails, the app shows the real error instead of filling in placeholders.

## How CoinGecko API is used

All CoinGecko calls go through the Wose backend, a Cloudflare Worker. The API key is a Worker secret and never ships in the APK.

| Endpoint | Used for |
| --- | --- |
| `/onchain/networks/solana/tokens/{address}` | Price, market cap, FDV, 24h volume, liquidity |
| `/onchain/networks/solana/tokens/{address}/info` | Mint and freeze authority, honeypot flag, holder distribution |
| `/onchain/networks/solana/tokens/{address}/top_holders` | Largest holder share |
| `/onchain/networks/solana/tokens/{address}/pools` | Pool age and top pools |
| `/onchain/networks/solana/tokens/{address}/trades` | Recent buy and sell volume |
| `/onchain/networks/solana/tokens/multi/{addresses}` | Portfolio prices and metadata |

CoinGecko is credited on every screen that shows its data.

## How Solana Mobile is used

- The app was scaffolded with `npx solana-mobile@latest create` from the `expo-kit-uniwind` template.
- **Mobile Wallet Adapter** (`@wallet-ui/react-native-kit`) handles connect, disconnect and signing. The buy flow decodes Jupiter's transaction with `@solana/kit`, has the wallet sign it over MWA, and submits it.
- **Solana mainnet RPC** reads the wallet's SOL and token-account balances.
- It is a native Android app, not a web app or wrapped PWA.

## Architecture

```
┌──────────────────────────┐
│  Wose (Android, Expo)    │
│  Scan → Check → Buy      │──── MWA ────▶ Wallet app (signs)
└────────────┬─────────────┘
             │ HTTPS                       Solana RPC
             ▼                            (wallet balances)
┌──────────────────────────┐
│  Cloudflare Worker       │
│  holds the CoinGecko key │
├──────────────────────────┤
│  CoinGecko onchain API   │
│  Jupiter Swap API v2     │
└──────────────────────────┘
```

## Getting started

### Requirements

- Node.js 20 or later
- Android SDK and JDK 17
- An Android device or emulator with an MWA wallet (Phantom, Solflare or the Seeker wallet). The Solana Mobile Fake Wallet works for testing connect and sign.

### Configure

```bash
cp .env.example .env
```

| Variable | Value |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | URL of the deployed Wose Worker |
| `EXPO_PUBLIC_SOLANA_RPC_URL` | A Solana mainnet RPC URL. A dedicated provider such as Helius is recommended. |

The app stops at startup with a clear message if either variable is missing.

### Run

```bash
npm install
npm run android
```

This builds a development client and installs it on the connected device or emulator.

## Project structure

| Path | What it is |
| --- | --- |
| `src/app/(tabs)/index.tsx` | Scan screen: camera QR scanner and address input |
| `src/app/(tabs)/portfolio.tsx` | Wallet holdings priced by CoinGecko |
| `src/app/token/[mint].tsx` | Risk check result and buy flow |
| `src/lib/api.ts` | Client for the Wose Worker |
| `src/lib/address.ts` | Address extraction and amount parsing |
| `src/components/ui.tsx` | Shared components and theme styles |
| `src/global.css` | Beige and terracotta theme |

## Tech stack

Expo · React Native · Expo Router · Uniwind (Tailwind) · @solana/kit · Mobile Wallet Adapter · expo-camera · Cloudflare Workers · CoinGecko API · Jupiter

## Download

The installable APK will be linked here from a GitHub release.

## Screenshots

To be added.

## License

MIT
