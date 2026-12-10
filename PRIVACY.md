# Wose Privacy Policy

Last updated: 9 December 2026

Wose ("the app", package `app.wose.mobile`) is a Solana app. This policy explains what the app accesses and what leaves your phone.

## Wallet and keys
Wose connects to your wallet through Mobile Wallet Adapter. Your private keys and seed phrase stay in your wallet app. Wose never sees or stores them. Wose reads your public wallet address to show balances, PnL and security results, and asks your wallet to sign transactions only when you approve them.

## Permissions and how they are used
- **Camera:** to scan token and payment QR codes. Images are processed on your phone and are not saved or uploaded.
- **Location:** while the app is in use, to pick your country for the Buy and Sell screens. Wose does not track your location in the background.
- **NFC:** to share and read payment requests with another phone. Nothing is stored.
- **Notifications:** to deliver the price and liquidity alerts you set.

## Data sent to our servers
Wose talks to our backend (a Cloudflare Worker) to get market data, run safety checks and send alerts. That backend receives:
- the token addresses, search terms and wallet address needed to answer a request;
- for price alerts only: your push notification token, the token you watch and the alert rule you set. These are stored so alerts can be checked every 2 minutes and sent. Deleting an alert removes it.

We do not ask for your name, email or phone number, and we do not sell your data.

## Third parties
Requests are processed with help from:
- **CoinGecko** (market and onchain data);
- **Solana RPC providers** (balances, simulation, transactions);
- **Jupiter** (swap quotes and orders);
- **Firebase Cloud Messaging / Expo push service** (delivering notifications; requires Google Play services);
- **Solana Actions / blink hosts** you choose to open.

Transactions you sign are public on the Solana blockchain and cannot be deleted by us.

## Buy and Sell providers
Buy and Sell may link out to providers such as MoonPay or Coinbase. Their own privacy policies apply once you leave Wose.

## Children
Wose is not intended for people under 18.

## Your choices
You can remove alerts in the app, turn off notifications or location in Android settings, disconnect your wallet, or uninstall the app. To ask for stored alert data to be deleted, contact us below.

## Changes
We will update this page and its date if this policy changes.

## Contact
FILL IN: support email address
