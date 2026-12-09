// Discover screen data: Solana market pulse, new-token safety pulse, movers, hot tokens, news,
// and tokenized commodities that trade on Solana. Every value comes from CoinGecko; missing
// values stay null.
import { MarketRow, n, poolsToRows } from './markets'

type Cg = <T>(path: string) => Promise<T>
type Level = 'ok' | 'warn' | 'danger' | 'unknown'
type Row = MarketRow & { liquidityLevel: Level }

export interface DiscoverEnv {
  CG_NETWORK: string
  ALERTS: KVNamespace
}

const PAGES = [1, 2, 3]

async function pools(cg: Cg, network: string, path: string, flag: (rows: MarketRow[]) => Row[]): Promise<Row[]> {
  const pages = await Promise.all(PAGES.map((p) => cg<any>(`/onchain/networks/${network}/${path}&page=${p}`)))
  const seen = new Set<string>()
  const out: Row[] = []
  for (const res of pages) {
    for (const r of flag(poolsToRows(res))) {
      if (seen.has(r.token.address)) continue
      seen.add(r.token.address)
      out.push(r)
    }
  }
  return out
}

function category(list: any[], id: string) {
  const c = list.find((x) => x.id === id)
  return {
    id,
    name: c?.name ?? null,
    marketCapUsd: n(c?.market_cap),
    change24h: n(c?.market_cap_change_24h),
    volume24h: n(c?.volume_24h),
    updatedAt: c?.updated_at ?? null,
  }
}

export async function discover(
  cg: Cg,
  env: DiscoverEnv,
  flag: (rows: MarketRow[]) => Row[],
  thresholds: { liquidityDangerUsd: number },
  top = 5,
) {
  const net = env.CG_NETWORK
  const [cats, trendingRes, fresh, volume] = await Promise.all([
    cg<any[]>('/coins/categories?order=market_cap_desc'),
    cg<any>(`/onchain/networks/${net}/trending_pools?include=base_token,dex&page=1`),
    pools(cg, net, 'new_pools?include=base_token,dex', flag),
    pools(cg, net, 'pools?include=base_token,dex&sort=h24_volume_usd_desc', flag),
  ])

  const trending = flag(poolsToRows(trendingRes))

  // Movers come from the most traded tokens, skipping ones under the danger liquidity line.
  const tradable = [...volume, ...trending.filter((t) => !volume.some((v) => v.token.address === t.token.address))].filter(
    (r) => r.liquidityLevel !== 'danger' && r.liquidityLevel !== 'unknown',
  )
  const withChange = tradable.filter((r) => r.change24h !== null)
  const gainers = [...withChange].filter((r) => (r.change24h as number) > 0).sort((a, b) => (b.change24h as number) - (a.change24h as number)).slice(0, top)
  const losers = [...withChange].filter((r) => (r.change24h as number) < 0).sort((a, b) => (a.change24h as number) - (b.change24h as number)).slice(0, top)
  // Hot: highest 24h volume relative to market cap. Rows without a market cap are left out.
  const hot = tradable
    .filter((r) => r.volume24h !== null && r.marketCapUsd !== null && (r.marketCapUsd as number) > 0)
    .map((r) => ({ ...r, turnover: (r.volume24h as number) / (r.marketCapUsd as number) }))
    .sort((a, b) => b.turnover - a.turnover)
    .slice(0, top)

  const flagged = fresh.filter((r) => r.liquidityLevel === 'danger')
  return {
    solana: { ecosystem: category(cats, 'solana-ecosystem'), memes: category(cats, 'solana-meme-coins') },
    pulse: {
      scanned: fresh.length,
      flagged: flagged.length,
      unknown: fresh.filter((r) => r.liquidityLevel === 'unknown').length,
      liquidityDangerUsd: thresholds.liquidityDangerUsd,
      rows: flagged,
    },
    trending: trending.slice(0, top),
    gainers,
    losers,
    hot,
    moversPool: tradable.length,
    attribution: 'Data provided by CoinGecko',
  }
}

// CoinGecko news has no language field, so English is detected by script: any letter outside
// Latin (Chinese, Japanese, Korean, Arabic, Cyrillic and so on) drops the item.
const NON_LATIN = /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u

export async function news(cg: Cg, page: number) {
  // Two CoinGecko pages per app page, since filtering removes some items.
  const pages = await Promise.all([page * 2 - 1, page * 2].map((p) => cg<any[]>(`/news?page=${p}&per_page=20&type=news`)))
  const seen = new Set<string>()
  return {
    items: pages
      .flatMap((res) => (Array.isArray(res) ? res : []))
      .filter((x) => typeof x?.title === 'string' && typeof x?.url === 'string' && x.url.startsWith('https://'))
      .filter((x) => !NON_LATIN.test(x.title) && !seen.has(x.url) && !!seen.add(x.url))
      .map((x) => ({
        title: x.title as string,
        url: x.url as string,
        imageUrl: typeof x.image === 'string' && x.image.startsWith('https://') && !/missing/.test(x.image) ? x.image : null,
        source: (x.source_name as string) ?? null,
        postedAt: (x.posted_at as string) ?? null,
        coins: Array.isArray(x.related_coin_ids) ? (x.related_coin_ids as string[]) : [],
      })),
    attribution: 'Data provided by CoinGecko',
  }
}

// CoinGecko coin ids mapped to their Solana mint (or null), cached in KV. Only ids not yet
// cached are looked up, so new coins in a category get picked up on the next request.
const MINT_TTL = 60 * 60 * 24
async function solanaMints(cg: Cg, env: DiscoverEnv, ids: string[]): Promise<Map<string, string | null>> {
  const key = `cache:solmints`
  const cached = ((await env.ALERTS.get(key, 'json')) as Record<string, string | null> | null) ?? {}
  const missing = ids.filter((id) => !(id in cached))
  if (missing.length) {
    const found = await Promise.all(
      missing.map((id) =>
        cg<any>(`/coins/${id}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false`).then(
          (c) => [id, (c.platforms?.[env.CG_NETWORK] as string) || null] as const,
        ),
      ),
    )
    for (const [id, mint] of found) cached[id] = mint
    await env.ALERTS.put(key, JSON.stringify(cached), { expirationTtl: MINT_TTL })
  }
  return new Map(ids.map((id) => [id, cached[id] ?? null]))
}

export async function commodities(cg: Cg, env: DiscoverEnv, categoryId: string) {
  const res = await cg<any[]>(
    `/coins/markets?vs_currency=usd&category=${encodeURIComponent(categoryId)}&order=market_cap_desc&per_page=250&page=1&sparkline=true&price_change_percentage=24h,7d`,
  )
  const mints = await solanaMints(cg, env, res.map((c) => c.id))
  return {
    commodities: res
      .filter((c) => mints.get(c.id))
      .map((c) => ({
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
        mint: mints.get(c.id) as string,
      })),
    category: categoryId,
    attribution: 'Data provided by CoinGecko',
  }
}
