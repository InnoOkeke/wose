// Buyer/seller flow, whale trades and recorded liquidity history for a pool.

export interface FlowEnv {
  DB: D1Database
  CG_NETWORK: string
  WHALE_MIN_USD: string
  LIQ_SNAPSHOT_MINUTES: string
  LIQ_WATCH_HOURS: string
  LIQ_KEEP_DAYS: string
}

type Cg = <T>(path: string) => Promise<T>

function cfg(env: FlowEnv, key: keyof FlowEnv): number {
  const n = Number(env[key])
  if (!Number.isFinite(n)) throw new Error(`Worker config ${key} is missing or not a number`)
  return n
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

const WINDOWS = ['m5', 'h1', 'h6', 'h24'] as const

// Records a liquidity point unless one was recorded recently.
async function snapshot(env: FlowEnv, pool: string, reserve: number | null, now: number) {
  if (reserve === null) return
  const last = await env.DB.prepare('SELECT t FROM liquidity WHERE pool = ? ORDER BY t DESC LIMIT 1').bind(pool).first<{ t: number }>()
  if (last && now - last.t < cfg(env, 'LIQ_SNAPSHOT_MINUTES') * 60_000) return
  await env.DB.prepare('INSERT OR IGNORE INTO liquidity (pool, t, reserve_usd) VALUES (?, ?, ?)').bind(pool, now, reserve).run()
}

export async function poolFlow(cg: Cg, env: FlowEnv, pool: string, token: string) {
  const now = Date.now()
  const [p, trades] = await Promise.all([
    cg<any>(`/onchain/networks/${env.CG_NETWORK}/pools/${pool}`),
    cg<any>(`/onchain/networks/${env.CG_NETWORK}/pools/${pool}/trades?trade_volume_in_usd_greater_than=${cfg(env, 'WHALE_MIN_USD')}`),
  ])
  const a = p.data.attributes
  const reserve = num(a.reserve_in_usd)

  await env.DB.prepare('INSERT INTO watched_pools (pool, last_seen) VALUES (?, ?) ON CONFLICT(pool) DO UPDATE SET last_seen = excluded.last_seen')
    .bind(pool, now)
    .run()
  await snapshot(env, pool, reserve, now)

  const windows = WINDOWS.map((w) => {
    const tx = a.transactions?.[w]
    return {
      window: w,
      buys: num(tx?.buys),
      sells: num(tx?.sells),
      buyers: num(tx?.buyers),
      sellers: num(tx?.sellers),
      volumeUsd: num(a.volume_usd?.[w]),
      priceChange: num(a.price_change_percentage?.[w]),
    }
  })

  // Trade "kind" is relative to the pool's base token; we re-derive it from the token's side.
  const whales = (trades.data ?? []).slice(0, 10).map((t: any) => {
    const x = t.attributes
    const side = x.from_token_address === token ? 'sell' : x.to_token_address === token ? 'buy' : x.kind
    return {
      time: x.block_timestamp,
      side,
      usd: num(x.volume_in_usd),
      wallet: x.tx_from_address,
      tx: x.tx_hash,
      anomalous: !!x.is_anomalous,
    }
  })

  const hist = await env.DB.prepare('SELECT t, reserve_usd AS v FROM liquidity WHERE pool = ? ORDER BY t ASC').bind(pool).all<{ t: number; v: number }>()
  const points = hist.results ?? []
  const first = points[0]
  const changePct = first && reserve !== null && first.v > 0 && points.length > 1 ? ((reserve - first.v) / first.v) * 100 : null

  return {
    pool,
    name: a.name,
    liquidityUsd: reserve,
    lockedPct: num(a.locked_liquidity_percentage),
    windows,
    whales,
    whaleMinUsd: cfg(env, 'WHALE_MIN_USD'),
    liquidity: { since: first?.t ?? null, points, changePct },
    attribution: 'Data provided by CoinGecko',
  }
}

// Cron: keep recording liquidity for pools viewed recently, and drop old history.
export async function recordLiquidity(cg: Cg, env: FlowEnv) {
  const now = Date.now()
  const since = now - cfg(env, 'LIQ_WATCH_HOURS') * 3_600_000
  const watched = await env.DB.prepare('SELECT pool FROM watched_pools WHERE last_seen >= ? ORDER BY last_seen DESC LIMIT 90').bind(since).all<{ pool: string }>()
  const pools = (watched.results ?? []).map((r) => r.pool)
  let recorded = 0
  for (let i = 0; i < pools.length; i += 30) {
    const res = await cg<any>(`/onchain/networks/${env.CG_NETWORK}/pools/multi/${pools.slice(i, i + 30).join(',')}`)
    for (const p of res.data ?? []) {
      await snapshot(env, p.attributes.address, num(p.attributes.reserve_in_usd), now)
      recorded++
    }
  }
  const cutoff = now - cfg(env, 'LIQ_KEEP_DAYS') * 86_400_000
  await env.DB.prepare('DELETE FROM liquidity WHERE t < ?').bind(cutoff).run()
  await env.DB.prepare('DELETE FROM watched_pools WHERE last_seen < ?').bind(cutoff).run()
  return { watched: pools.length, recorded }
}
