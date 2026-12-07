export interface Env {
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
  if (res.status === 404) throw new HttpError(404, 'CoinGecko has no onchain data for this token')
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
  const res = await cg<any>(env, `/onchain/networks/${env.CG_NETWORK}/tokens/multi/${list.join(',')}`)
  return {
    tokens: (res.data ?? []).map((t: any) => ({
      address: t.attributes.address,
      name: t.attributes.name,
      symbol: t.attributes.symbol,
      decimals: t.attributes.decimals,
      imageUrl: t.attributes.image_url ?? null,
      priceUsd: t.attributes.price_usd ?? null,
    })),
    attribution: 'Data provided by CoinGecko',
  }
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
  const params = new URLSearchParams({ inputMint, outputMint, amount, taker })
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
async function check(env: Env, mint: string) {
  const n = env.CG_NETWORK
  const t = `/onchain/networks/${n}/tokens/${mint}`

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
    verdict: overall,
    signals,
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
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const url = new URL(request.url)

      if (url.pathname === '/health') return json({ ok: true })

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

      requireMethod(request, 'GET')
      const m = url.pathname.match(/^\/v1\/token\/([^/]+)\/check$/)
      if (m) {
        const mint = m[1]
        if (!BASE58.test(mint)) throw new HttpError(400, 'Not a valid Solana token address')
        return json(await check(env, mint))
      }

      throw new HttpError(404, 'Not found')
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status)
      return json({ error: e instanceof Error ? e.message : 'Unexpected error' }, 500)
    }
  },
}

