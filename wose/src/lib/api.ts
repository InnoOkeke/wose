import { API_URL } from './config'

export type Level = 'ok' | 'warn' | 'danger' | 'unknown'

export interface Signal {
  id: string
  label: string
  level: Level
  value: string | number | null
  detail: string
}

export interface TokenCheck {
  mint: string
  name: string
  symbol: string
  decimals: number
  imageUrl: string | null
  priceUsd: string | null
  marketCapUsd: string | null
  fdvUsd: string | null
  volume24hUsd: string | null
  liquidityUsd: number | null
  gtScore: number | null
  verdict: Level
  signals: Signal[]
  chartPool: string | null
  change24h: number | null
  holderCount: number | null
  description: string | null
  websites: string[]
  twitter: string | null
  telegram: string | null
  topPools: { address: string; name: string; reserveUsd: string; createdAt: string }[]
  attribution: string
}

export interface MarketRow {
  poolAddress: string
  poolName: string
  dex: string | null
  token: { address: string; name: string | null; symbol: string; imageUrl: string | null }
  priceUsd: number | null
  change1h: number | null
  change24h: number | null
  volume24h: number | null
  liquidityUsd: number | null
  marketCapUsd: number | null
  fdvUsd: number | null
  txns24h: number | null
  createdAt: string | null
  liquidityLevel: Level
}

export interface TokenInfo {
  address: string
  name: string
  symbol: string
  decimals: number
  imageUrl: string | null
  priceUsd: string | null
  change24h: number | null
  marketCapUsd: number | null
  topPool: string | null
}

export interface ChartPoint {
  t: number
  o: number
  h: number
  l: number
  c: number
  v: number
}

export interface Stock {
  id: string
  name: string
  symbol: string
  imageUrl: string | null
  priceUsd: number | null
  change24h: number | null
  change7d: number | null
  marketCapUsd: number | null
  volume24h: number | null
  sparkline: number[]
}

export interface Coin {
  id: string
  name: string
  symbol: string
  imageUrl: string | null
  mint: string | null
  marketPriceUsd: number | null
  change24h: number | null
  marketCapUsd: number | null
  volume24h: number | null
  description: string | null
  homepage: string | null
  categories: string[]
}

export interface SwapOrder {
  transaction: string | null
  requestId: string
  inAmount?: string
  outAmount: string
  router: string
  feeBps?: number
  priceImpactPct?: string | number
  priceImpact?: string | number
  inUsdValue?: number
  outUsdValue?: number
  errorCode?: number
  errorMessage?: string
}

export interface SwapResult {
  status: 'Success' | 'Failed'
  signature: string
  code: number
  totalInputAmount: string
  totalOutputAmount: string
  error?: string
}

export type GuardLevel = 'block' | 'danger' | 'warn' | 'ok'
export type FindingLevel = GuardLevel | 'unknown'
export type FindingGroup = 'contract' | 'market' | 'holders' | 'trade'

export interface Finding {
  id: string
  group?: FindingGroup
  level: FindingLevel
  title: string
  detail: string
}

export interface TokenGuard {
  mint: string
  symbol: string
  listed: boolean
  coingeckoCoinId: string | null
  token2022: boolean
  liquidityUsd: number | null
  gate: GuardLevel
  findings: Finding[]
}

export interface BalanceChange {
  mint: string
  change: number
  decimals: number
}

export interface SwapReview {
  gate: GuardLevel
  simulation: { ok: boolean; error: string | null; changes: BalanceChange[]; fee: number | null }
  findings: Finding[]
}

export interface HealthAccount {
  account: string
  program: string
  mint: string
  amount: number
  decimals: number
  lamports: number
  state: string
  delegate: string | null
  delegatedAmount: number | null
  symbol: string | null
  name: string | null
  imageUrl: string | null
  priceUsd: number | null
  valueUsd: number | null
  listed: boolean
  risks: { level: 'block' | 'danger' | 'warn'; title: string; detail: string }[]
}

export type IssueKind = 'approval' | 'risky' | 'frozen' | 'unlisted' | 'empty'

export interface WalletHealth {
  owner: string
  status: 'danger' | 'warn' | 'ok'
  counts: Record<'accounts' | 'approvals' | 'risky' | 'frozen' | 'unlisted' | 'empty', number>
  reclaimSol: number
  accounts: HealthAccount[]
  issues: { kind: IssueKind; level: 'danger' | 'warn' | 'info'; account: string }[]
}

export interface TokenPnl {
  address: string
  symbol: string | null
  name: string | null
  realizedUsd: number | null
  unrealizedUsd: number | null
  avgBuyUsd: number | null
  avgSellUsd: number | null
  buys: number | null
  sells: number | null
  boughtUsd: number | null
  soldUsd: number | null
}

export interface WalletPnl {
  wallet: string
  realizedUsd: number | null
  unrealizedUsd: number | null
  tokensTraded: number | null
  tokens: TokenPnl[]
}

export interface Sector {
  id: string
  name: string
  marketCapUsd: number | null
  change24h: number | null
  volume24h: number | null
  topImages: string[]
  solana: boolean
}

export type AlertKind = 'price_above' | 'price_below' | 'drop_24h' | 'liquidity_below'

export interface PriceAlert {
  id: string
  mint: string
  symbol: string
  kind: AlertKind
  value: number
  createdAt: number
}

export interface WatchdogToken {
  mint: string
  symbol: string
  baselineLiqUsd: number | null
}

export interface Watchdog {
  device: string
  owner: string
  dropPct: number
  liqDropPct: number
  tokens: WatchdogToken[]
  updatedAt: number
}

export type FlowWindow = 'm5' | 'h1' | 'h6' | 'h24'

export interface PoolFlow {
  pool: string
  name: string
  liquidityUsd: number | null
  lockedPct: number | null
  windows: {
    window: FlowWindow
    buys: number | null
    sells: number | null
    buyers: number | null
    sellers: number | null
    volumeUsd: number | null
    priceChange: number | null
  }[]
  whales: { time: string; side: 'buy' | 'sell'; usd: number | null; wallet: string; tx: string; anomalous: boolean }[]
  whaleMinUsd: number
  liquidity: { since: number | null; points: { t: number; v: number }[]; changePct: number | null }
}

export interface CategoryStat {
  id: string
  name: string | null
  marketCapUsd: number | null
  change24h: number | null
  volume24h: number | null
  updatedAt: string | null
}

export interface Discover {
  solana: { ecosystem: CategoryStat; memes: CategoryStat }
  pulse: { scanned: number; flagged: number; unknown: number; liquidityDangerUsd: number; rows: MarketRow[] }
  trending: MarketRow[]
  gainers: MarketRow[]
  losers: MarketRow[]
  hot: (MarketRow & { turnover: number })[]
  moversPool: number
}

export interface NewsItem {
  title: string
  url: string
  imageUrl: string | null
  source: string | null
  postedAt: string | null
  coins: string[]
}

export type Commodity = Stock & { mint: string }

export interface BlinkParam {
  name: string
  label: string | null
  type: string
  required: boolean
  options: { label: string; value: string }[]
  min: number | null
  max: number | null
}

export interface BlinkAction {
  label: string
  type: string
  href: string
  external: boolean
  parameters: BlinkParam[]
}

export interface Blink {
  url: string
  host: string
  icon: string | null
  title: string | null
  description: string | null
  label: string | null
  disabled: boolean
  error: string | null
  actions: BlinkAction[]
}

export type BlinkTx =
  | { kind: 'message'; message: string }
  | {
      kind: 'transaction'
      transaction: string
      message: string | null
      host: string
      programs: string[]
      simulation: { ok: boolean; error: string | null; changes: BalanceChange[]; fee: number | null }
      findings: Finding[]
      gate: GuardLevel
    }

export interface PickerToken {
  coinId: string
  mint: string
  symbol: string
  name: string
  imageUrl: string | null
  priceUsd: number | null
  marketCapUsd: number | null
}

export interface PickerSection {
  id: string
  title: string
  tokens: PickerToken[]
}

export interface EarnRow {
  id: string
  kind: 'lending' | 'staking'
  // jupiter / kamino: deposit and withdraw in the app. swap: stake by swapping. null: view only.
  venue: 'jupiter' | 'kamino' | 'swap' | null
  decimals: number | null
  receiptMint: string | null
  assetPerReceipt: number | null
  vault: string | null
  protocol: string
  protocolUrl: string | null
  symbol: string
  poolMeta: string | null
  apy: number | null
  apyBase: number | null
  apyReward: number | null
  apyMean30d: number | null
  apyChange7d: number | null
  tvlUsd: number | null
  stablecoin: boolean
  mint: string | null
  imageUrl: string | null
}

export interface SiwsPayload {
  chainId: 'solana:mainnet'
  domain: string
  expirationTime: string
  issuedAt: string
  nonce: string
  statement: string
  uri: string
  version: '1'
}

export interface SeekerVerification {
  verified: boolean
  address: string
  mintAddresses: string[]
  verifiedAt: number
}

export type RampMode = 'buy' | 'sell'
export type RampMethod = 'mobile' | 'bank' | 'card' | 'ach' | 'cash'

export interface RampProvider {
  id: string
  name: string
  kind: 'form' | 'hosted' | 'cash'
  modes: RampMode[]
  methods: Record<RampMode, RampMethod[]>
  blurb: string
  assets: string[] | null
  fiats: string[] | null
  countries: Record<string, string> | null
  configured: boolean
  missing: string[]
}

export interface RampQuote {
  provider: string
  mode: RampMode
  fiat: string
  asset: string
  payAmount: string
  payAsset: string
  receiveAmount: string
  receiveAsset: string
  rate: string
  fee: string
  feeAsset: string
}

export type Timeframe = '1H' | '1D' | '1W' | '1M' | '1Y'
export const TIMEFRAMES: Timeframe[] = ['1H', '1D', '1W', '1M', '1Y']

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API_URL}${path}`, init)
  } catch {
    throw new Error('Network error. Check your connection and try again.')
  }
  const text = await res.text()
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    throw new Error(`Server returned ${res.status} with a non-JSON body`)
  }
  if (!res.ok) {
    throw new Error((body as { error?: string }).error ?? `Request failed with ${res.status}`)
  }
  return body as T
}

export const api = {
  sol: () => request<{ priceUsd: number | null; change24h: number | null }>('/v1/sol'),
  markets: (list: 'trending' | 'new' | 'top', page = 1) =>
    request<{ rows: MarketRow[] }>(`/v1/markets?list=${list}&page=${page}`),
  search: (q: string) => request<{ rows: MarketRow[] }>(`/v1/search?q=${encodeURIComponent(q)}`),
  checkToken: (mint: string) => request<TokenCheck>(`/v1/token/${mint}/check`),
  chart: (pool: string, token: string, tf: Timeframe) =>
    request<{ points: ChartPoint[] }>(`/v1/chart?pool=${pool}&token=${token}&tf=${tf}`),
  tokens: (addresses: string[]) => request<{ tokens: TokenInfo[] }>(`/v1/tokens?addresses=${addresses.join(',')}`),
  stocks: () => request<{ stocks: Stock[] }>('/v1/stocks'),
  picker: () => request<{ sections: PickerSection[] }>('/v1/picker'),
  earn: () => request<{ rows: EarnRow[]; updatedAt: number; attribution: string }>('/v1/earn'),
  earnTx: (p: { id: string; action: 'deposit' | 'withdraw'; account: string; amount?: string; all?: boolean; shares?: string }) =>
    request<BlinkTx>('/v1/earn/tx', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(p) }),
  rampProviders: () => request<{ providers: RampProvider[]; achCountries: string[] }>('/v1/ramp/providers'),
  rampQuote: (p: { provider: string; mode: RampMode; fiat: string; asset: string; amount: string }) =>
    request<RampQuote>('/v1/ramp/quote', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(p) }),
  rampSession: (p: { provider: string; mode: RampMode; wallet: string; fiat: string; asset: string; mint: string | null; amount: string }) =>
    request<{ url: string }>('/v1/ramp/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(p) }),
  commodities: () => request<{ commodities: Commodity[] }>('/v1/commodities'),
  discover: () => request<Discover>('/v1/discover'),
  blink: (url: string) => request<Blink>(`/v1/blink?url=${encodeURIComponent(url)}`),
  blinkTransaction: (p: { actionUrl: string; href: string; account: string; values: Record<string, string> }) =>
    request<BlinkTx>('/v1/blink/transaction', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(p) }),
  sendSigned: (signedTransaction: string) =>
    request<{ signature: string; status: 'confirmed' | 'failed' | 'pending'; error: string | null }>('/v1/blink/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ signedTransaction }),
    }),
  news: (page = 1) => request<{ items: NewsItem[] }>(`/v1/news?page=${page}`),
  coin: (id: string) => request<Coin>(`/v1/coin/${id}`),
  swapOrder: (p: { inputMint: string; outputMint: string; amount: string; taker: string }) =>
    request<SwapOrder>(`/v1/swap/order?${new URLSearchParams(p)}`),
  guard: (mint: string) => request<TokenGuard>(`/v1/guard/${mint}`),
  pnl: (wallet: string) => request<WalletPnl>(`/v1/pnl/${wallet}`),
  fiatCurrencies: () => request<{ currencies: string[] }>('/v1/fiat/currencies'),
  usdcIn: (currency: string) => request<{ currency: string; perUsdc: number; updatedAt: number | null }>(`/v1/fiat/usdc?currency=${currency}`),
  swapOrderExactOut: (p: { inputMint: string; outputMint: string; amount: string; taker: string }) =>
    request<SwapOrder>(`/v1/swap/order?${new URLSearchParams({ ...p, swapMode: 'ExactOut' })}`),
  alerts: (pushToken: string) => request<{ alerts: PriceAlert[] }>(`/v1/alerts?pushToken=${encodeURIComponent(pushToken)}`),
  createAlert: (p: { pushToken: string; mint: string; symbol: string; kind: AlertKind; value: number }) =>
    request<{ alert: PriceAlert }>('/v1/alerts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(p) }),
  deleteAlert: (pushToken: string, id: string) =>
    request<{ deleted: string }>(`/v1/alerts/${id}?pushToken=${encodeURIComponent(pushToken)}`, { method: 'DELETE' }),
  watchdog: (pushToken: string) =>
    request<{ watchdog: Watchdog | null }>(`/v1/watchdog?pushToken=${encodeURIComponent(pushToken)}`),
  setWatchdog: (p: { pushToken: string; owner: string; tokens: { mint: string; symbol: string }[]; dropPct?: number; liqDropPct?: number }) =>
    request<{ watchdog: Watchdog }>('/v1/watchdog', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(p) }),
  deleteWatchdog: (pushToken: string) =>
    request<{ deleted: boolean }>(`/v1/watchdog?pushToken=${encodeURIComponent(pushToken)}`, { method: 'DELETE' }),
  sectors: () => request<{ sectors: Sector[]; minMarketCapUsd: number }>('/v1/sectors'),
  sectorCoins: (id: string) => request<{ id: string; coins: Stock[] }>(`/v1/sectors/${id}`),
  flow: (pool: string, token: string) => request<PoolFlow>(`/v1/flow?pool=${pool}&token=${token}`),
  health: (p: { owner: string; accounts: unknown[]; mints: unknown[] }) =>
    request<WalletHealth>('/v1/health', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(p),
    }),
  swapReview: (p: {
    transaction: string
    taker: string
    inputMint: string
    outputMint: string
    side: 'buy' | 'sell'
    outAmount: string
    priceImpact: number | string | null
    inUsdValue: number | string | null
  }) =>
    request<SwapReview>('/v1/swap/review', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(p),
    }),
  swapExecute: (p: { signedTransaction: string; requestId: string }) =>
    request<SwapResult>('/v1/swap/execute', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(p),
    }),
  seekerNonce: () => request<SiwsPayload>('/v1/seeker/nonce', { method: 'POST' }),
  seekerVerify: (p: { address: string; nonce: string; signature: number[]; signedMessage: number[] }) =>
    request<SeekerVerification>('/v1/seeker/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(p),
    }),
  seekerDomain: (address: string) => request<{ address: string; domain: string | null }>(`/v1/seeker/domain/${address}`),
}

// Fetches token info for any number of mints in batches of 30.
export async function tokensBatched(mints: string[]): Promise<Map<string, TokenInfo>> {
  const out = new Map<string, TokenInfo>()
  for (let i = 0; i < mints.length; i += 30) {
    const res = await api.tokens(mints.slice(i, i + 30))
    for (const t of res.tokens) out.set(t.address, t)
  }
  return out
}
