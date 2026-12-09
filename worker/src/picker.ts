// Token picker lists: CoinGecko categories (stablecoins, Solana tokens, memes, tokenized stocks and
// commodities) limited to coins that have a Solana mint. Names, logos and prices come from CoinGecko;
// a coin without a Solana mint is left out.
import { n } from './markets'

type Cg = <T>(path: string) => Promise<T>

export interface PickerEnv {
  CG_NETWORK: string
  ALERTS: KVNamespace
  PICKER_STABLES_CATEGORY: string
  PICKER_TOKENS_CATEGORY: string
  PICKER_MEMES_CATEGORY: string
  STOCKS_CATEGORY: string
  COMMODITIES_CATEGORY: string
  PICKER_SECTION_SIZE: string
}

const SOL_MINT = 'So11111111111111111111111111111111111111112'
const MAP_KEY = 'cache:solanamap'
const MAP_TTL = 60 * 60 * 6

// Every CoinGecko coin id that has a Solana mint, in one request. Cached in KV.
export async function mintMap(cg: Cg, env: { CG_NETWORK: string; ALERTS: KVNamespace }): Promise<Record<string, string>> {
  const cached = (await env.ALERTS.get(MAP_KEY, 'json')) as Record<string, string> | null
  if (cached) return cached
  const list = await cg<{ id: string; platforms?: Record<string, string> }[]>('/coins/list?include_platform=true')
  const map: Record<string, string> = {}
  for (const c of list) {
    const mint = c.platforms?.[env.CG_NETWORK]
    if (mint) map[c.id] = mint
  }
  await env.ALERTS.put(MAP_KEY, JSON.stringify(map), { expirationTtl: MAP_TTL })
  return map
}

async function section(cg: Cg, map: Record<string, string>, id: string, title: string, category: string, size: number) {
  const res = await cg<any[]>(`/coins/markets?vs_currency=usd&category=${encodeURIComponent(category)}&order=market_cap_desc&per_page=250&page=1`)
  const seen = new Set<string>()
  const tokens = []
  for (const c of res) {
    // The native SOL coin has no mint of its own; Solana programs use the wrapped SOL address for it.
    const mint = c.id === 'solana' ? SOL_MINT : map[c.id]
    if (!mint || seen.has(mint)) continue
    seen.add(mint)
    tokens.push({
      coinId: c.id as string,
      mint,
      symbol: String(c.symbol).toUpperCase(),
      name: c.name as string,
      imageUrl: (c.image as string | null) ?? null,
      priceUsd: n(c.current_price),
      marketCapUsd: n(c.market_cap),
    })
    if (tokens.length >= size) break
  }
  return { id, title, tokens }
}

export async function pickerLists(cg: Cg, env: PickerEnv) {
  const size = Number(env.PICKER_SECTION_SIZE)
  if (!Number.isFinite(size) || size < 1) throw new Error('Worker config PICKER_SECTION_SIZE is missing or not a number')
  const map = await mintMap(cg, env)
  const sections = await Promise.all([
    section(cg, map, 'tokens', 'Top Solana tokens', env.PICKER_TOKENS_CATEGORY, size),
    section(cg, map, 'stables', 'Stablecoins', env.PICKER_STABLES_CATEGORY, size),
    section(cg, map, 'memes', 'Meme coins', env.PICKER_MEMES_CATEGORY, size),
    section(cg, map, 'stocks', 'Tokenized stocks', env.STOCKS_CATEGORY, size),
    section(cg, map, 'commodities', 'Commodities', env.COMMODITIES_CATEGORY, size),
  ])
  return { sections: sections.filter((s) => s.tokens.length), attribution: 'Data provided by CoinGecko' }
}
