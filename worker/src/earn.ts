// Earn: lending and staking opportunities on Solana.
// - Jupiter Lend and Kamino Earn vaults come from each protocol's own API, so the app can deposit into exactly what it lists.
// - Liquid staking and other lending protocols come from DefiLlama (rates, TVL). CoinGecko supplies logos and the mint of each liquid staking token.
// Fields a source does not report stay null.
import { n } from './markets'
import { mintMap } from './picker'

type Cg = <T>(path: string) => Promise<T>

export interface EarnEnv {
  CG_NETWORK: string
  ALERTS: KVNamespace
  EARN_MIN_TVL_USD: string
  EARN_PER_KIND: string
  EARN_STAKING_CATEGORY: string
  YIELDS_URL: string
  PROTOCOLS_URL: string
  JUPITER_LEND_URL: string
  KAMINO_API_URL: string
}

const KEY = 'cache:earn:v2'
const TTL = 60 * 10
const KINDS: Record<string, 'lending' | 'staking'> = { Lending: 'lending', 'Liquid Staking': 'staking', 'Liquid Restaking': 'staking' }
// Rows for these DefiLlama projects are replaced by the protocols' own data below.
const NATIVE = new Set(['jupiter-lend', 'kamino-lend'])

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { accept: 'application/json' } })
  if (!res.ok) throw new Error(`${new URL(url).hostname} returned ${res.status} for ${new URL(url).pathname}`)
  return (await res.json()) as T
}

export interface EarnRow {
  id: string
  kind: 'lending' | 'staking'
  // jupiter / kamino: deposit and withdraw in the app. swap: stake by swapping SOL for the staking token. null: view only.
  venue: 'jupiter' | 'kamino' | 'swap' | null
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
  stablecoin: boolean | null
  // Lending: the token you deposit. Staking: the liquid staking token you receive.
  mint: string | null
  decimals: number | null
  // Lending receipt token held in your wallet after depositing, and how much underlying one unit is worth.
  receiptMint: string | null
  assetPerReceipt: number | null
  vault: string | null
  imageUrl: string | null
}

const blank = (): Omit<EarnRow, 'id' | 'kind' | 'protocol' | 'symbol'> => ({
  venue: null,
  protocolUrl: null,
  poolMeta: null,
  apy: null,
  apyBase: null,
  apyReward: null,
  apyMean30d: null,
  apyChange7d: null,
  tvlUsd: null,
  stablecoin: null,
  mint: null,
  decimals: null,
  receiptMint: null,
  assetPerReceipt: null,
  vault: null,
  imageUrl: null,
})

async function jupiterRows(env: EarnEnv): Promise<EarnRow[]> {
  const list = await getJson<any[]>(`${env.JUPITER_LEND_URL}/earn/tokens`)
  return list.flatMap((t) => {
    const a = t.asset
    const dec = n(t.decimals)
    const total = n(t.totalAssets)
    const price = n(a?.price)
    const perShare = n(t.convertToAssets)
    if (!a?.address || dec === null) return []
    const rate = (v: unknown) => (n(v) === null ? null : (n(v) as number) / 100)
    return [
      {
        ...blank(),
        id: `jupiter:${a.address}`,
        kind: 'lending' as const,
        venue: 'jupiter' as const,
        protocol: 'Jupiter Lend',
        protocolUrl: 'https://jup.ag/lend',
        symbol: String(a.symbol),
        apy: rate(t.totalRate),
        apyBase: rate(t.supplyRate),
        apyReward: rate(t.rewardsRate),
        tvlUsd: total !== null && price !== null ? (total / 10 ** dec) * price : null,
        mint: a.address as string,
        decimals: dec,
        receiptMint: t.address as string,
        assetPerReceipt: perShare !== null ? perShare / 10 ** dec : null,
        imageUrl: typeof a.logoUrl === 'string' ? a.logoUrl : null,
      },
    ]
  })
}

async function kaminoRows(cg: Cg, env: EarnEnv): Promise<EarnRow[]> {
  const [vaults, metrics] = await Promise.all([
    getJson<any[]>(`${env.KAMINO_API_URL}/kvaults/vaults`),
    getJson<{ result: any[] }>(`${env.KAMINO_API_URL}/kvaults/vaults/metrics`),
  ])
  const state = new Map(vaults.map((v) => [v.address as string, v.state]))
  const rows: EarnRow[] = []
  for (const m of metrics.result) {
    const s = state.get(m.kvault)
    if (!s) continue
    const apy = n(m.apy)
    const tvl = (n(m.tokensInvestedUsd) ?? 0) + (n(m.tokensAvailableUsd) ?? 0)
    const reward = (n(m.apyFarmRewards) ?? 0) + (n(m.apyIncentives) ?? 0) + (n(m.apyReservesIncentives) ?? 0)
    const mean30 = n(m.apy30d)
    rows.push({
      ...blank(),
      id: `kamino:${m.kvault}`,
      kind: 'lending',
      venue: 'kamino',
      protocol: 'Kamino',
      protocolUrl: 'https://kamino.com',
      symbol: '',
      poolMeta: typeof s.name === 'string' && s.name ? s.name : null,
      apy: apy === null ? null : apy * 100,
      apyBase: apy === null ? null : (apy - reward) * 100,
      apyReward: reward * 100,
      apyMean30d: mean30 === null ? null : mean30 * 100,
      tvlUsd: tvl,
      mint: s.tokenMint,
      decimals: n(s.tokenMintDecimals),
      receiptMint: s.sharesMint,
      assetPerReceipt: n(m.tokensPerShare),
      vault: m.kvault,
    })
  }
  return rows
}

async function llamaRows(cg: Cg, env: EarnEnv): Promise<EarnRow[]> {
  const minTvl = Number(env.EARN_MIN_TVL_USD)
  const [protocols, pools] = await Promise.all([
    getJson<{ slug: string; name: string; url: string | null; category: string | null }[]>(env.PROTOCOLS_URL),
    getJson<{ data: any[] }>(env.YIELDS_URL),
  ])
  const meta = new Map(protocols.map((p) => [p.slug, p]))
  const rows: EarnRow[] = []
  for (const p of pools.data) {
    if (p.chain !== 'Solana' || !(p.tvlUsd >= minTvl) || !(p.apy > 0) || NATIVE.has(p.project)) continue
    const proto = meta.get(p.project)
    const kind = proto?.category ? KINDS[proto.category] : undefined
    if (!kind) continue
    const under: string[] | null = Array.isArray(p.underlyingTokens) ? p.underlyingTokens : null
    rows.push({
      ...blank(),
      id: p.pool,
      kind,
      protocol: proto!.name,
      protocolUrl: proto!.url ?? null,
      symbol: String(p.symbol),
      poolMeta: p.poolMeta ?? null,
      apy: n(p.apy),
      apyBase: n(p.apyBase),
      apyReward: n(p.apyReward),
      apyMean30d: n(p.apyMean30d),
      apyChange7d: n(p.apyPct7D),
      tvlUsd: n(p.tvlUsd),
      stablecoin: !!p.stablecoin,
      mint: kind === 'lending' && under && under.length === 1 ? under[0] : null,
    })
  }
  return rows
}

export async function earn(cg: Cg, env: EarnEnv) {
  const attribution = 'Rates from Jupiter, Kamino and DefiLlama. Prices and logos from CoinGecko.'
  const cached = (await env.ALERTS.get(KEY, 'json')) as { rows: EarnRow[]; updatedAt: number } | null
  if (cached) return { ...cached, attribution }

  const minTvl = Number(env.EARN_MIN_TVL_USD)
  const perKind = Number(env.EARN_PER_KIND)
  if (![minTvl, perKind].every((x) => Number.isFinite(x) && x > 0)) throw new Error('Worker config EARN_MIN_TVL_USD or EARN_PER_KIND is missing or not a number')

  const [jup, kam, llama] = await Promise.all([jupiterRows(env), kaminoRows(cg, env), llamaRows(cg, env)])
  const all = [...jup, ...kam, ...llama].filter((r) => (r.apy ?? 0) > 0 && (r.tvlUsd ?? 0) >= minTvl)

  // Logos and symbols from CoinGecko for lending tokens that do not bring their own.
  const need = [...new Set(all.filter((r) => r.kind === 'lending' && r.mint && (!r.imageUrl || !r.symbol)).map((r) => r.mint as string))]
  const info = new Map<string, { symbol: string; image: string | null }>()
  for (let i = 0; i < need.length; i += 30) {
    const res = await cg<any>(`/onchain/networks/${env.CG_NETWORK}/tokens/multi/${need.slice(i, i + 30).join(',')}`)
    for (const t of res.data ?? []) {
      const img = t.attributes?.image_url
      info.set(t.attributes.address, { symbol: String(t.attributes.symbol), image: img && img !== 'missing.png' ? img : null })
    }
  }
  for (const r of all) {
    if (r.kind !== 'lending' || !r.mint) continue
    const i = info.get(r.mint)
    if (!r.symbol && i) r.symbol = i.symbol
    if (!r.imageUrl && i) r.imageUrl = i.image
  }

  // Liquid staking tokens: CoinGecko's category gives each token's Solana mint and logo. A DefiLlama pool is linked to
  // a token only when exactly one Solana token in that category has the same symbol.
  const map = await mintMap(cg, env)
  const coins = await cg<any[]>(`/coins/markets?vs_currency=usd&category=${encodeURIComponent(env.EARN_STAKING_CATEGORY)}&order=market_cap_desc&per_page=250&page=1`)
  const bySymbol = new Map<string, { mint: string; image: string | null }[]>()
  for (const c of coins) {
    const mint = map[c.id]
    if (!mint) continue
    const k = String(c.symbol).toUpperCase()
    bySymbol.set(k, [...(bySymbol.get(k) ?? []), { mint, image: c.image ?? null }])
  }
  for (const r of all) {
    if (r.kind !== 'staking') continue
    const hit = bySymbol.get(r.symbol.toUpperCase())
    if (hit?.length === 1) {
      r.mint = hit[0].mint
      r.imageUrl = hit[0].image
      r.venue = 'swap'
    }
  }

  const keep = (['lending', 'staking'] as const).flatMap((k) =>
    all
      .filter((r) => r.kind === k)
      .sort((a, b) => (b.tvlUsd ?? 0) - (a.tvlUsd ?? 0))
      .slice(0, perKind),
  )
  const out = { rows: keep, updatedAt: Date.now() }
  await env.ALERTS.put(KEY, JSON.stringify(out), { expirationTtl: TTL })
  return { ...out, attribution }
}
