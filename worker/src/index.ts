import { copycatFinding, devHoldingFinding, Finding, FindingGroup, FindingLevel, GuardEnv, GuardError, GuardLevel, mintFindings, readMint, shortfallFinding, simulate, tradeFindings } from './guard'
import { AlertError, AlertsEnv, createAlert, deleteAlert, deleteWatchdog, getWatchdog, listAlerts, runAlerts, setWatchdog } from './alerts'
import { FlowEnv, poolFlow, recordLiquidity } from './flow'
import { fiatCurrencies, usdcIn } from './fiat'
import { walletPnl } from './pnl'
import { sectorCoins, sectors } from './sectors'
import { validAccounts, walletHealth } from './health'
import { n, ohlcvToSeries, poolsToRows, TIMEFRAMES } from './markets'
import { commodities, discover, news } from './discover'
import { blinkTransaction, resolveBlink, sendSigned, serveSelf } from './blink'
import { ACTION_CORS, ACTIONS_JSON, buildPay, describePay } from './payblink'
import { ICON_PNG_BASE64 } from './icon'
import { RPC_CORS } from './rpccors'
import { SOLANA_RPC_URL } from './secret-rpc'
import { pickerLists, PickerEnv } from './picker'
import { rampProviders, rampQuote, rampSession } from './ramp'
import { earn, EarnEnv } from './earn'
import { earnTx } from './earntx'
import { issueSeekerNonce, resolveSeekerDomain, SeekerEnv, verifySeekerUser } from './seeker'

export interface Env extends GuardEnv, AlertsEnv, FlowEnv, PickerEnv, EarnEnv, SeekerEnv {
  COMMODITIES_CATEGORY: string
  DISCOVER_TOP: string
  USDC_COIN_ID: string
  SECTOR_MIN_MCAP_USD: string
  LOCKED_LIQ_OK_PCT: string
  STOCKS_CATEGORY: string
  COINGECKO_API_KEY: string
  COINGECKO_BASE_URL: string
  CG_NETWORK: string
  LIQUIDITY_WARN_USD: string
  LIQUIDITY_DANGER_USD: string
  TOP10_WARN_PCT: string
  TOP10_DANGER_PCT: string
  TOP1_WARN_PCT: string
  TOP1_DANGER_PCT: string
  POOL_AGE_WARN_HOURS: string
  POOL_AGE_DANGER_HOURS: string
  SELL_WARN_RATIO: string
  SELL_DANGER_RATIO: string
  JUPITER_BASE_URL: string
  JUPITER_API_KEY?: string
}

type Level = 'ok' | 'warn' | 'danger' | 'unknown'

interface Signal {
  id: string
  label: string
  level: Level
  value: string | number | null
  detail: string
}

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

function num(env: Env, key: keyof Env): number {
  const raw = env[key]
  const n = Number(raw)
  if (raw === undefined || raw === '' || !Number.isFinite(n)) {
    throw new HttpError(500, `Worker config ${key} is missing or not a number`)
  }
  return n
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })
}

async function cg<T>(env: Env, path: string): Promise<T> {
  if (!env.COINGECKO_API_KEY) throw new HttpError(500, 'COINGECKO_API_KEY secret is not set on the Worker')
  const res = await fetch(`${env.COINGECKO_BASE_URL}${path}`, {
    headers: { 'x-cg-pro-api-key': env.COINGECKO_API_KEY, accept: 'application/json' },
    cf: { cacheTtl: 30, cacheEverything: true },
  })
  if (res.status === 404) throw new HttpError(404, 'CoinGecko has no data for this request')
  if (!res.ok) {
    const text = await res.text()
    throw new HttpError(res.status === 429 ? 429 : 502, `CoinGecko ${res.status}: ${text.slice(0, 300)}`)
  }
  return (await res.json()) as T
}

// Higher is worse: warn/danger when value >= threshold.
function high(value: number, warn: number, danger: number): Level {
  return value >= danger ? 'danger' : value >= warn ? 'warn' : 'ok'
}
// Lower is worse: warn/danger when value <= threshold.
function low(value: number, warn: number, danger: number): Level {
  return value <= danger ? 'danger' : value <= warn ? 'warn' : 'ok'
}

function authority(id: string, label: string, raw: string | undefined, what: string): Signal {
  if (raw === 'yes') {
    return { id, label, level: 'warn', value: 'active', detail: `${what} is still active, so it can be used after you buy.` }
  }
  if (raw === 'no') {
    return { id, label, level: 'ok', value: 'revoked', detail: `${what} has been revoked.` }
  }
  return { id, label, level: 'unknown', value: null, detail: `CoinGecko has no ${what.toLowerCase()} data for this token.` }
}

function requireMethod(request: Request, method: string) {
  if (request.method !== method) throw new HttpError(405, 'Method not allowed')
}

async function tokens(env: Env, addresses: string) {
  const list = addresses.split(',').map((a) => a.trim()).filter(Boolean)
  if (!list.length) throw new HttpError(400, 'addresses is required')
  if (list.length > 30) throw new HttpError(400, 'At most 30 addresses per request')
  if (!list.every((a) => BASE58.test(a))) throw new HttpError(400, 'One or more addresses are not valid Solana addresses')
  const res = await cg<any>(env, `/onchain/networks/${env.CG_NETWORK}/tokens/multi/${list.join(',')}?include=top_pools`)
  const pools = new Map<string, any>()
  for (const inc of res.included ?? []) if (inc.type === 'pool') pools.set(inc.id, inc)
  return {
    tokens: (res.data ?? []).map((t: any) => {
      // 24h change is only meaningful when this token is the base token of its top pool.
      const topId = t.relationships?.top_pools?.data?.[0]?.id
      const top = topId ? pools.get(topId) : null
      const isBase = top?.relationships?.base_token?.data?.id === t.id
      return {
        address: t.attributes.address,
        name: t.attributes.name,
        symbol: t.attributes.symbol,
        decimals: t.attributes.decimals,
        imageUrl: t.attributes.image_url && t.attributes.image_url !== 'missing.png' ? t.attributes.image_url : null,
        priceUsd: t.attributes.price_usd ?? null,
        change24h: isBase ? n(top.attributes?.price_change_percentage?.h24) : null,
        marketCapUsd: n(t.attributes.market_cap_usd),
        topPool: top?.attributes?.address ?? null,
      }
    }),
    attribution: 'Data provided by CoinGecko',
  }
}

async function markets(env: Env, list: string, page: string) {
  if (!/^[1-9]\d?$/.test(page)) throw new HttpError(400, 'page must be 1-99')
  const path =
    list === 'trending'
      ? `trending_pools?include=base_token,dex&page=${page}`
      : list === 'new'
        ? `new_pools?include=base_token,dex&page=${page}`
        : list === 'top'
          ? `pools?include=base_token,dex&page=${page}&sort=h24_volume_usd_desc`
          : null
  if (!path) throw new HttpError(400, 'list must be trending, new or top')
  const res = await cg<any>(env, `/onchain/networks/${env.CG_NETWORK}/${path}`)
  return { rows: flagRows(env, poolsToRows(res)), attribution: 'Data provided by CoinGecko' }
}

// Marks each row's liquidity with the same thresholds the safety check uses.
function flagRows(env: Env, rows: ReturnType<typeof poolsToRows>) {
  const warn = num(env, 'LIQUIDITY_WARN_USD')
  const danger = num(env, 'LIQUIDITY_DANGER_USD')
  return rows.map((r) => ({
    ...r,
    liquidityLevel: (r.liquidityUsd === null ? 'unknown' : low(r.liquidityUsd, warn, danger)) as Level,
  }))
}

async function search(env: Env, q: string) {
  const query = q.trim()
  if (query.length < 2 || query.length > 64) throw new HttpError(400, 'Search query must be 2 to 64 characters')
  const res = await cg<any>(
    env,
    `/onchain/search/pools?query=${encodeURIComponent(query)}&network=${env.CG_NETWORK}&include=base_token,dex`,
  )
  return { rows: flagRows(env, poolsToRows(res)), attribution: 'Data provided by CoinGecko' }
}

async function chart(env: Env, pool: string, token: string, tf: string) {
  if (!BASE58.test(pool) || !BASE58.test(token)) throw new HttpError(400, 'pool and token must be Solana addresses')
  const cfg = TIMEFRAMES[tf]
  if (!cfg) throw new HttpError(400, `tf must be one of ${Object.keys(TIMEFRAMES).join(', ')}`)
  const res = await cg<any>(
    env,
    `/onchain/networks/${env.CG_NETWORK}/pools/${pool}/ohlcv/${cfg.timeframe}?aggregate=${cfg.aggregate}&limit=${cfg.limit}&currency=usd&token=${token}`,
  )
  return { tf, points: ohlcvToSeries(res), attribution: 'Data provided by CoinGecko' }
}

async function stocks(env: Env) {
  const res = await cg<any[]>(
    env,
    `/coins/markets?vs_currency=usd&category=${encodeURIComponent(env.STOCKS_CATEGORY)}&order=market_cap_desc&per_page=100&page=1&sparkline=true&price_change_percentage=24h,7d`,
  )
  return {
    stocks: res.map((c) => ({
      id: c.id,
      name: c.name,
      symbol: String(c.symbol).toUpperCase(),
      imageUrl: c.image ?? null,
      priceUsd: n(c.current_price),
      change24h: n(c.price_change_percentage_24h_in_currency),
      change7d: n(c.price_change_percentage_7d_in_currency),
      marketCapUsd: n(c.market_cap),
      volume24h: n(c.total_volume),
      sparkline: (c.sparkline_in_7d?.price ?? []).filter((x: unknown) => Number.isFinite(x)),
    })),
    attribution: 'Data provided by CoinGecko',
  }
}

async function coin(env: Env, id: string) {
  if (!/^[a-z0-9-]{1,100}$/.test(id)) throw new HttpError(400, 'Invalid coin id')
  const c = await cg<any>(
    env,
    `/coins/${id}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=false`,
  )
  const mint = c.platforms?.[env.CG_NETWORK] || null
  return {
    id: c.id,
    name: c.name,
    symbol: String(c.symbol).toUpperCase(),
    imageUrl: c.image?.large ?? null,
    mint,
    marketPriceUsd: n(c.market_data?.current_price?.usd),
    change24h: n(c.market_data?.price_change_percentage_24h),
    marketCapUsd: n(c.market_data?.market_cap?.usd),
    volume24h: n(c.market_data?.total_volume?.usd),
    description: (c.description?.en ?? '').replace(/<[^>]+>/g, '').trim() || null,
    homepage: c.links?.homepage?.find((u: string) => !!u) ?? null,
    categories: c.categories ?? [],
    attribution: 'Data provided by CoinGecko',
  }
}

async function solPrice(env: Env) {
  const res = await cg<any>(env, '/simple/price?ids=solana&vs_currencies=usd&include_24hr_change=true')
  return { priceUsd: n(res.solana?.usd), change24h: n(res.solana?.usd_24h_change), attribution: 'Data provided by CoinGecko' }
}

async function jupiter(env: Env, path: string, init?: RequestInit): Promise<any> {
  const headers: Record<string, string> = { accept: 'application/json', ...(init?.headers as Record<string, string>) }
  if (env.JUPITER_API_KEY) headers['x-api-key'] = env.JUPITER_API_KEY
  const res = await fetch(`${env.JUPITER_BASE_URL}${path}`, { ...init, headers })
  const text = await res.text()
  if (!res.ok) throw new HttpError(res.status === 429 ? 429 : 502, `Jupiter ${res.status}: ${text.slice(0, 300)}`)
  return JSON.parse(text)
}

async function swapOrder(env: Env, q: URLSearchParams) {
  const inputMint = q.get('inputMint') ?? ''
  const outputMint = q.get('outputMint') ?? ''
  const taker = q.get('taker') ?? ''
  const amount = q.get('amount') ?? ''
  if (![inputMint, outputMint, taker].every((a) => BASE58.test(a))) throw new HttpError(400, 'inputMint, outputMint and taker must be Solana addresses')
  if (!/^[1-9][0-9]{0,19}$/.test(amount)) throw new HttpError(400, 'amount must be a positive integer in base units')
  const swapMode = q.get('swapMode') ?? 'ExactIn'
  if (swapMode !== 'ExactIn' && swapMode !== 'ExactOut') throw new HttpError(400, 'swapMode must be ExactIn or ExactOut')
  const params = new URLSearchParams({ inputMint, outputMint, amount, taker })
  if (swapMode === 'ExactOut') params.set('swapMode', 'ExactOut')
  return jupiter(env, `/order?${params}`)
}

async function swapExecute(env: Env, request: Request) {
  const body = (await request.json().catch(() => null)) as { signedTransaction?: string; requestId?: string } | null
  if (!body?.signedTransaction || !body.requestId) throw new HttpError(400, 'signedTransaction and requestId are required')
  return jupiter(env, '/execute', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ signedTransaction: body.signedTransaction, requestId: body.requestId }),
  })
}
// Overall gate from findings: block beats danger beats warn.
function gate(findings: Finding[]): GuardLevel {
  if (findings.some((f) => f.level === 'block')) return 'block'
  if (findings.some((f) => f.level === 'danger')) return 'danger'
  if (findings.some((f) => f.level === 'warn')) return 'warn'
  return 'ok'
}

const ORDER: Record<FindingLevel, number> = { block: 0, danger: 1, warn: 2, unknown: 3, ok: 4 }

const GROUP_OF: Record<string, FindingGroup> = {
  freeze: 'contract',
  mint: 'contract',
  permanent_delegate: 'contract',
  transfer_fee: 'contract',
  transfer_fee_authority: 'contract',
  transfer_hook: 'contract',
  default_frozen: 'contract',
  non_transferable: 'contract',
  paused: 'contract',
  pausable: 'contract',
  listing: 'contract',
  copycat: 'contract',
  honeypot: 'contract',
  liquidity: 'market',
  pool_age: 'market',
  sell_pressure: 'market',
  locked_liquidity: 'market',
  top10: 'holders',
  top1: 'holders',
  dev_holding: 'holders',
  simulation: 'trade',
  shortfall: 'trade',
  impact: 'trade',
  size: 'trade',
}

const grouped = (f: Finding): Finding => ({ ...f, group: GROUP_OF[f.id] ?? 'contract' })

// CoinGecko safety signals that the onchain mint reading replaces.
const ONCHAIN_REPLACES = new Set(['mint_authority', 'freeze_authority', 'honeypot'])

function signalTitle(s: { id: string; label: string; value: string | number | null }): string {
  if (s.value === null) return s.label
  const v = Number(s.value)
  switch (s.id) {
    case 'liquidity':
      return `Liquidity $${v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : v.toFixed(0)}`
    case 'pool_age':
      return `Trading for ${v < 48 ? `${v}h` : v < 24 * 365 ? `${Math.round(v / 24)}d` : `${(v / 24 / 365).toFixed(1)}y`}`
    case 'top10':
      return `Top 10 holders own ${v.toFixed(1)}%`
    case 'top1':
      return `Largest holder owns ${v.toFixed(1)}%`
    case 'sell_pressure':
      return `${v}% of recent volume was selling`
    default:
      return s.label
  }
}

// One safety result per token: onchain contract rules, copycat check, CoinGecko market and holder
// signals, creator holding and honeypot flag. The buy gate is computed from exactly these findings.
async function tokenGuard(env: Env, mint: string) {
  const [c, m] = await Promise.all([check(env, mint), readMint(env, mint)])
  const listed = !!c.coingeckoCoinId
  const findings: Finding[] = [...mintFindings(env, m, listed)]
  findings.push(await copycatFinding((p) => cg(env, p), env, mint, c.symbol, c.coingeckoCoinId))
  if (c.honeypot === 'yes') findings.push({ id: 'honeypot', level: 'block', title: 'Flagged as a honeypot', detail: 'CoinGecko flags this token as one you may not be able to sell.' })
  for (const s of c.signals) {
    if (ONCHAIN_REPLACES.has(s.id)) continue
    findings.push({ id: s.id, level: s.level, title: s.level === 'unknown' ? `${s.label}: no data` : signalTitle(s), detail: s.detail })
  }
  const dev = devHoldingFinding(env, c.devHoldingPct)
  if (dev) findings.push(dev)
  // Locked liquidity, from the deepest pool. Established listed tokens rarely lock DEX liquidity, so only unlisted ones are flagged.
  const locked = c.lockedLiquidityPct
  if (locked !== null && !listed) {
    findings.push(
      locked >= num(env, 'LOCKED_LIQ_OK_PCT')
        ? { id: 'locked_liquidity', level: 'ok', title: `% of liquidity is locked`, detail: 'Most of the pool can’t be pulled out by its creator.' }
        : { id: 'locked_liquidity', level: 'warn', title: `Only % of liquidity is locked`, detail: 'The pool creator can withdraw the liquidity, which is how many rugs happen.' },
    )
  }
  const out = findings.map(grouped).sort((a, b) => ORDER[a.level] - ORDER[b.level])
  return {
    mint,
    symbol: c.symbol,
    listed,
    coingeckoCoinId: c.coingeckoCoinId,
    token2022: m.isToken2022,
    liquidityUsd: c.liquidityUsd,
    gate: gate(out),
    findings: out,
    attribution: 'Data provided by CoinGecko',
  }
}

// Pre-trade review of the exact transaction the wallet will sign.
async function swapReview(env: Env, request: Request) {
  const body = (await request.json().catch(() => null)) as {
    transaction?: string
    taker?: string
    inputMint?: string
    outputMint?: string
    side?: string
    outAmount?: string
    priceImpact?: number | string | null
    inUsdValue?: number | string | null
  } | null
  if (!body?.transaction || typeof body.transaction !== 'string') throw new HttpError(400, 'transaction is required')
  if (![body.taker, body.inputMint, body.outputMint].every((a) => typeof a === 'string' && BASE58.test(a)))
    throw new HttpError(400, 'taker, inputMint and outputMint must be Solana addresses')
  if (body.side !== 'buy' && body.side !== 'sell') throw new HttpError(400, 'side must be buy or sell')
  const taker = body.taker as string
  const tokenMint = body.side === 'buy' ? (body.outputMint as string) : (body.inputMint as string)

  const [sim, guard] = await Promise.all([simulate(env, body.transaction, taker), tokenGuard(env, tokenMint)])

  const findings: Finding[] = []
  if (!sim.ok) {
    findings.push({
      id: 'simulation',
      level: 'block',
      title: 'This swap would fail',
      detail: `Solana rejected the transaction in simulation: ${sim.error}. ${sim.logs.filter((l) => /error|failed/i.test(l)).slice(-1)[0] ?? ''}`.trim(),
    })
  } else {
    findings.push({ id: 'simulation', level: 'ok', title: 'Simulation passed', detail: 'Solana ran this exact transaction successfully without sending it.' })
    const outMint = body.outputMint as string
    const outChange = sim.changes.find((x) => x.mint === outMint)
    const outDecimals = outChange?.decimals
    const quoted = outDecimals !== undefined && body.outAmount ? Number(BigInt(body.outAmount)) / 10 ** outDecimals : null
    const short = shortfallFinding(env, quoted, outChange ? outChange.change : null)
    if (short) findings.push(short)
  }
  findings.push(
    ...tradeFindings(env, {
      priceImpactPct: n(body.priceImpact),
      tradeUsd: n(body.inUsdValue),
      liquidityUsd: guard.liquidityUsd,
    }),
  )
  // Buys inherit the token's protection findings. Sells are never blocked by token rules,
  // so a user can always try to exit; they still see the simulation result.
  if (body.side === 'buy') findings.push(...guard.findings)
  else findings.push(...guard.findings.filter((f) => f.level !== 'ok' && f.level !== 'unknown').map((f) => ({ ...f, level: f.level === 'block' ? ('danger' as const) : f.level })))
  if (body.side === 'sell' && !sim.ok) findings[0].level = 'block'

  const out = findings.map(grouped).sort((a, b) => ORDER[a.level] - ORDER[b.level])
  return { gate: gate(out), simulation: sim, findings: out, attribution: 'Data provided by CoinGecko' }
}

async function check(env: Env, mint: string) {
  const t = `/onchain/networks/${env.CG_NETWORK}/tokens/${mint}`

  const [token, info, holders, pools, trades] = await Promise.all([
    cg<any>(env, t),
    cg<any>(env, `${t}/info`),
    cg<any>(env, `${t}/top_holders`),
    cg<any>(env, `${t}/pools?page=1`),
    cg<any>(env, `${t}/trades`),
  ])

  const ta = token.data.attributes
  const ia = info.data.attributes
  const holderList: { rank: number; address: string; percentage: string }[] = holders.data?.attributes?.holders ?? []
  const poolList: any[] = pools.data ?? []
  const tradeList: any[] = trades.data ?? []

  const signals: Signal[] = []

  // Liquidity
  const liquidity = Number(ta.total_reserve_in_usd)
  if (Number.isFinite(liquidity)) {
    const level = low(liquidity, num(env, 'LIQUIDITY_WARN_USD'), num(env, 'LIQUIDITY_DANGER_USD'))
    signals.push({
      id: 'liquidity',
      label: 'Liquidity',
      level,
      value: liquidity,
      detail:
        level === 'ok'
          ? 'Enough liquidity to buy and sell without moving the price much.'
          : 'Low liquidity. Selling later may be hard or very costly.',
    })
  } else {
    signals.push({ id: 'liquidity', label: 'Liquidity', level: 'unknown', value: null, detail: 'No liquidity figure from CoinGecko.' })
  }

  // Pool age (oldest listed pool)
  const created = poolList
    .map((p) => Date.parse(p.attributes?.pool_created_at))
    .filter((x) => Number.isFinite(x))
  if (created.length) {
    const ageHours = (Date.now() - Math.min(...created)) / 3_600_000
    const level = low(ageHours, num(env, 'POOL_AGE_WARN_HOURS'), num(env, 'POOL_AGE_DANGER_HOURS'))
    signals.push({
      id: 'pool_age',
      label: 'Trading age',
      level,
      value: Math.round(ageHours),
      detail: level === 'ok' ? 'Has been trading for a while.' : 'Very new pool. New tokens are where most rugs happen.',
    })
  } else {
    signals.push({ id: 'pool_age', label: 'Trading age', level: 'unknown', value: null, detail: 'No pool creation data.' })
  }

  // Holder concentration
  const top10 = Number(ia.holders?.distribution_percentage?.top_10)
  if (Number.isFinite(top10)) {
    const level = high(top10, num(env, 'TOP10_WARN_PCT'), num(env, 'TOP10_DANGER_PCT'))
    signals.push({
      id: 'top10',
      label: 'Top 10 holders',
      level,
      value: top10,
      detail: level === 'ok' ? 'Supply is reasonably spread out.' : 'A few wallets hold a large share and could dump on you.',
    })
  } else {
    signals.push({ id: 'top10', label: 'Top 10 holders', level: 'unknown', value: null, detail: 'No holder distribution data.' })
  }

  const top1 = Number(holderList[0]?.percentage)
  if (Number.isFinite(top1)) {
    const level = high(top1, num(env, 'TOP1_WARN_PCT'), num(env, 'TOP1_DANGER_PCT'))
    signals.push({
      id: 'top1',
      label: 'Largest holder',
      level,
      value: top1,
      detail: level === 'ok' ? 'No single wallet dominates.' : 'One wallet holds a large share of the supply.',
    })
  }

  // Authorities and honeypot
  signals.push(authority('mint_authority', 'Mint authority', ia.mint_authority, 'Mint authority (can create more tokens)'))
  signals.push(authority('freeze_authority', 'Freeze authority', ia.freeze_authority, 'Freeze authority (can freeze your tokens)'))
  if (ia.is_honeypot === 'yes') {
    signals.push({ id: 'honeypot', label: 'Honeypot', level: 'danger', value: 'yes', detail: 'Flagged as a honeypot. You may not be able to sell.' })
  } else if (ia.is_honeypot === 'no') {
    signals.push({ id: 'honeypot', label: 'Honeypot', level: 'ok', value: 'no', detail: 'Not flagged as a honeypot.' })
  } else {
    signals.push({ id: 'honeypot', label: 'Honeypot', level: 'unknown', value: null, detail: 'Honeypot status is unknown.' })
  }

  // Recent sell pressure, by USD volume
  let buyVol = 0
  let sellVol = 0
  for (const tr of tradeList) {
    const v = Number(tr.attributes?.volume_in_usd)
    if (!Number.isFinite(v)) continue
    if (tr.attributes.kind === 'sell') sellVol += v
    else if (tr.attributes.kind === 'buy') buyVol += v
  }
  if (buyVol + sellVol > 0) {
    const ratio = sellVol / (buyVol + sellVol)
    const level = high(ratio, num(env, 'SELL_WARN_RATIO'), num(env, 'SELL_DANGER_RATIO'))
    signals.push({
      id: 'sell_pressure',
      label: 'Recent sell pressure',
      level,
      value: Number((ratio * 100).toFixed(1)),
      detail: `${(ratio * 100).toFixed(0)}% of recent trade volume (${tradeList.length} trades) was selling.`,
    })
  } else {
    signals.push({ id: 'sell_pressure', label: 'Recent sell pressure', level: 'unknown', value: null, detail: 'No recent trades returned.' })
  }

  const overall: Level = signals.some((s) => s.level === 'danger')
    ? 'danger'
    : signals.some((s) => s.level === 'warn')
      ? 'warn'
      : 'ok'

  return {
    mint,
    name: ta.name,
    symbol: ta.symbol,
    decimals: ta.decimals,
    imageUrl: ta.image_url ?? null,
    priceUsd: ta.price_usd ?? null,
    marketCapUsd: ta.market_cap_usd ?? null,
    fdvUsd: ta.fdv_usd ?? null,
    volume24hUsd: ta.volume_usd?.h24 ?? null,
    liquidityUsd: Number.isFinite(liquidity) ? liquidity : null,
    gtScore: ia.gt_score ?? null,
    coingeckoCoinId: ta.coingecko_coin_id ?? null,
    devHoldingPct: n(ia.developer_holding_percentage),
    honeypot: ia.is_honeypot ?? null,
    lockedLiquidityPct: (() => {
      const deepest = poolList
        .filter((p) => n(p.attributes?.reserve_in_usd) !== null)
        .sort((a, b) => (n(b.attributes.reserve_in_usd) as number) - (n(a.attributes.reserve_in_usd) as number))[0]
      return deepest ? n(deepest.attributes.locked_liquidity_percentage) : null
    })(),
    verdict: overall,
    signals,
    chartPool:
      poolList
        .filter((p) => n(p.attributes?.reserve_in_usd) !== null && p.attributes?.address)
        .sort((a, b) => (n(b.attributes.reserve_in_usd) as number) - (n(a.attributes.reserve_in_usd) as number))[0]
        ?.attributes.address ?? null,
    change24h: (() => {
      const p = poolList.find((x) => x.relationships?.base_token?.data?.id === token.data.id)
      return p ? n(p.attributes?.price_change_percentage?.h24) : null
    })(),
    holderCount: n(ia.holders?.count),
    description: ia.description || null,
    websites: ia.websites ?? [],
    twitter: ia.twitter_handle ?? null,
    telegram: ia.telegram_handle ?? null,
    topPools: poolList.slice(0, 5).map((p) => ({
      address: p.attributes.address,
      name: p.attributes.name,
      reserveUsd: p.attributes.reserve_in_usd,
      createdAt: p.attributes.pool_created_at,
    })),
    attribution: 'Data provided by CoinGecko',
  }
}

export default {
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      runAlerts((p) => cg(env, p), env).then(
        (r) => console.log('alerts', JSON.stringify(r)),
        (e) => console.error('alerts failed', e instanceof Error ? e.message : e),
      ),
    )
    ctx.waitUntil(
      recordLiquidity((p) => cg(env, p), env).then(
        (r) => console.log('liquidity', JSON.stringify(r)),
        (e) => console.error('liquidity failed', e instanceof Error ? e.message : e),
      ),
    )
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const url = new URL(request.url)
      serveSelf(url.origin, (r) => this.fetch(r, env))

      // Solana RPC proxy. The app sends JSON-RPC requests here so the RPC key stays on the Worker.
      // Read-only methods only; anything that moves funds or changes accounts is refused.
      if (url.pathname === '/rpc') {
        if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: RPC_CORS })
        if (request.method !== 'POST') return new Response(JSON.stringify({ error: 'POST only' }), { status: 405, headers: { ...RPC_CORS, 'content-type': 'application/json' } })
        let body: { method?: unknown }
        try {
          body = (await request.json()) as { method?: unknown }
        } catch {
          return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, error: { message: 'Unreadable body' } }), { status: 400, headers: { ...RPC_CORS, 'content-type': 'application/json' } })
        }
        const method = typeof body?.method === 'string' ? body.method : ''
        const READ_ONLY = new Set([
          'getBalance', 'getAccountInfo', 'getMultipleAccounts', 'getTokenAccountsByOwner', 'getProgramAccounts',
          'getTokenLargestAccounts', 'getSignaturesForAddress', 'getTransaction', 'getLatestBlockhash', 'getSlot',
          'getEpochInfo', 'getBlockHeight', 'getVersion', 'getHealth', 'getTokenSupply', 'getInflationRate',
        ])
        if (!READ_ONLY.has(method)) {
          return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, error: { message: `${method} is not allowed through this proxy. Wose sends transactions through signed endpoints only.` } }), { status: 403, headers: { ...RPC_CORS, 'content-type': 'application/json' } })
        }
        let upstream: Response
        try {
          upstream = await fetch(SOLANA_RPC_URL(env), {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
            cf: { cacheTtl: 0, cacheEverything: false },
          })
        } catch (e) {
          return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, error: { message: `RPC proxy could not reach the Solana node: ${e instanceof Error ? e.message : String(e)}` } }), { status: 502, headers: { ...RPC_CORS, 'content-type': 'application/json' } })
        }
        if (!upstream.ok) {
          const text = await upstream.text()
          return new Response(text, { status: upstream.status === 429 ? 429 : 502, headers: { ...RPC_CORS, 'content-type': 'application/json', 'cache-control': 'no-store' } })
        }
        return new Response(upstream.body, { status: upstream.status, headers: { ...RPC_CORS, 'content-type': 'application/json', 'cache-control': 'no-store' } })
      }

      if (url.pathname === '/health') return json({ ok: true })

      // Payment requests as blinks. Action clients are browsers and wallets, so CORS is open and errors use { message }.
      if (url.pathname === '/actions.json' || url.pathname === '/a/icon.png' || url.pathname === '/a/pay') {
        const act = (body: BodyInit, type: string, status = 200) => new Response(body, { status, headers: { ...ACTION_CORS, 'content-type': type, 'cache-control': 'no-store' } })
        const actJson = (body: unknown, status = 200) => act(JSON.stringify(body), 'application/json', status)
        if (request.method === 'OPTIONS') return act('', 'text/plain', 204)
        try {
          if (url.pathname === '/actions.json') return actJson(ACTIONS_JSON)
          if (url.pathname === '/a/icon.png') {
            const bin = Uint8Array.from(atob(ICON_PNG_BASE64), (c) => c.charCodeAt(0))
            return act(bin, 'image/png')
          }
          if (request.method === 'GET') return actJson(await describePay((p) => cg(env, p), env.CG_NETWORK, url.origin, url.searchParams))
          requireMethod(request, 'POST')
          return actJson(await buildPay(env, url.searchParams, await request.json().catch(() => null)))
        } catch (e) {
          const status = e instanceof HttpError || e instanceof GuardError ? e.status : 500
          return actJson({ message: e instanceof Error ? e.message : 'Unexpected error' }, status)
        }
      }

      if (url.pathname === '/v1/tokens') {
        requireMethod(request, 'GET')
        return json(await tokens(env, url.searchParams.get('addresses') ?? ''))
      }

      if (url.pathname === '/v1/swap/order') {
        requireMethod(request, 'GET')
        return json(await swapOrder(env, url.searchParams))
      }

      if (url.pathname === '/v1/swap/execute') {
        requireMethod(request, 'POST')
        return json(await swapExecute(env, request))
      }

      if (url.pathname === '/v1/swap/review') {
        requireMethod(request, 'POST')
        return json(await swapReview(env, request))
      }

      if (url.pathname === '/v1/blink/transaction') {
        requireMethod(request, 'POST')
        return json(await blinkTransaction(env, await request.json().catch(() => null)))
      }

      if (url.pathname === '/v1/earn/tx') {
        requireMethod(request, 'POST')
        return json(await earnTx((p) => cg(env, p), env, await request.json().catch(() => null)))
      }

      if (url.pathname === '/v1/seeker/nonce') {
        requireMethod(request, 'POST')
        return json(await issueSeekerNonce(env, url))
      }

      if (url.pathname === '/v1/seeker/verify') {
        requireMethod(request, 'POST')
        return json(await verifySeekerUser(env, await request.json().catch(() => null)))
      }

      const sd = url.pathname.match(/^\/v1\/seeker\/domain\/([^/]+)$/)
      if (sd) {
        requireMethod(request, 'GET')
        return json(await resolveSeekerDomain(env, sd[1]))
      }

      if (url.pathname === '/v1/ramp/quote') {
        requireMethod(request, 'POST')
        return json(await rampQuote(env as never, await request.json().catch(() => null)))
      }

      if (url.pathname === '/v1/ramp/session') {
        requireMethod(request, 'POST')
        return json(await rampSession(env as never, await request.json().catch(() => null)))
      }

      if (url.pathname === '/v1/blink/send') {
        requireMethod(request, 'POST')
        return json(await sendSigned(env, await request.json().catch(() => null)))
      }

      if (url.pathname === '/v1/alerts') {
        if (request.method === 'POST') return json(await createAlert(env, request))
        requireMethod(request, 'GET')
        return json(await listAlerts(env, url.searchParams.get('pushToken') ?? ''))
      }
      const al = url.pathname.match(/^\/v1\/alerts\/([^/]+)$/)
      if (al) {
        requireMethod(request, 'DELETE')
        return json(await deleteAlert(env, url.searchParams.get('pushToken') ?? '', al[1]))
      }

      if (url.pathname === '/v1/watchdog') {
        if (request.method === 'POST') return json(await setWatchdog((p) => cg(env, p), env, request))
        if (request.method === 'DELETE') return json(await deleteWatchdog(env, url.searchParams.get('pushToken') ?? ''))
        requireMethod(request, 'GET')
        return json(await getWatchdog(env, url.searchParams.get('pushToken') ?? ''))
      }

      if (url.pathname === '/v1/health') {
        requireMethod(request, 'POST')
        const body = (await request.json().catch(() => null)) as { owner?: string; accounts?: unknown; mints?: unknown } | null
        if (!body?.owner || !BASE58.test(body.owner)) throw new HttpError(400, 'owner must be a Solana wallet address')
        let accounts
        try {
          accounts = validAccounts(body.owner, body.accounts)
        } catch (e) {
          throw new HttpError(400, e instanceof Error ? e.message : 'Invalid accounts')
        }
        return json(await walletHealth((p) => cg(env, p), env, body.owner, accounts, body.mints))
      }

      const g = url.pathname.match(/^\/v1\/guard\/([^/]+)$/)
      if (g) {
        requireMethod(request, 'GET')
        if (!BASE58.test(g[1])) throw new HttpError(400, 'Not a valid Solana token address')
        return json(await tokenGuard(env, g[1]))
      }

      requireMethod(request, 'GET')
      const q = url.searchParams

      if (url.pathname === '/v1/markets') return json(await markets(env, q.get('list') ?? '', q.get('page') ?? '1'))
      if (url.pathname === '/v1/search') return json(await search(env, q.get('q') ?? ''))
      if (url.pathname === '/v1/chart') return json(await chart(env, q.get('pool') ?? '', q.get('token') ?? '', q.get('tf') ?? ''))
      if (url.pathname === '/v1/stocks') return json(await stocks(env))
      if (url.pathname === '/v1/discover')
        return json(await discover((p) => cg(env, p), env, (rows) => flagRows(env, rows), { liquidityDangerUsd: num(env, 'LIQUIDITY_DANGER_USD') }, num(env, 'DISCOVER_TOP')))
      if (url.pathname === '/v1/news') {
        const page = q.get('page') ?? '1'
        if (!/^[1-9]\d?$/.test(page)) throw new HttpError(400, 'page must be 1-99')
        return json(await news((p) => cg(env, p), Number(page)))
      }
      if (url.pathname === '/v1/ramp/providers') return json(rampProviders(env as never))
      if (url.pathname === '/v1/earn') return json(await earn((p) => cg(env, p), env))
      if (url.pathname === '/v1/picker') return json(await pickerLists((p) => cg(env, p), env))
      if (url.pathname === '/v1/commodities') return json(await commodities((p) => cg(env, p), env, env.COMMODITIES_CATEGORY))
      if (url.pathname === '/v1/sol') return json(await solPrice(env))
      if (url.pathname === '/v1/fiat/currencies') return json(await fiatCurrencies((p) => cg(env, p)))
      if (url.pathname === '/v1/fiat/usdc') {
        try {
          return json(await usdcIn((p) => cg(env, p), env.USDC_COIN_ID, (q.get('currency') ?? '').toLowerCase()))
        } catch (e) {
          throw new HttpError(400, e instanceof Error ? e.message : 'Invalid currency')
        }
      }
      if (url.pathname === '/v1/sectors') return json(await sectors((p) => cg(env, p), num(env, 'SECTOR_MIN_MCAP_USD')))
      const sc = url.pathname.match(/^\/v1\/sectors\/([^/]+)$/)
      if (sc) {
        if (!/^[a-z0-9-]{1,100}$/.test(sc[1])) throw new HttpError(400, 'Invalid category id')
        return json(await sectorCoins((p) => cg(env, p), sc[1]))
      }
      if (url.pathname === '/v1/blink') return json(await resolveBlink(q.get('url') ?? ''))
      const pn = url.pathname.match(/^\/v1\/pnl\/([^/]+)$/)
      if (pn) {
        if (!BASE58.test(pn[1])) throw new HttpError(400, 'Not a valid Solana wallet address')
        return json(await walletPnl((p) => cg(env, p), env.CG_NETWORK, pn[1]))
      }
      if (url.pathname === '/v1/flow') {
        const pool = q.get('pool') ?? ''
        const token = q.get('token') ?? ''
        if (!BASE58.test(pool) || !BASE58.test(token)) throw new HttpError(400, 'pool and token must be Solana addresses')
        return json(await poolFlow((p) => cg(env, p), env, pool, token))
      }
      const c = url.pathname.match(/^\/v1\/coin\/([^/]+)$/)
      if (c) return json(await coin(env, c[1]))

      const m = url.pathname.match(/^\/v1\/token\/([^/]+)\/check$/)
      if (m) {
        const mint = m[1]
        if (!BASE58.test(mint)) throw new HttpError(400, 'Not a valid Solana token address')
        return json(await check(env, mint))
      }

      throw new HttpError(404, 'Not found')
    } catch (e) {
      if (e instanceof HttpError || e instanceof GuardError || e instanceof AlertError) return json({ error: e.message }, e.status)
      return json({ error: e instanceof Error ? e.message : 'Unexpected error' }, 500)
    }
  },
}

