// Fiat conversion for Pay: the price of 1 USDC in a local currency, from CoinGecko.
type Cg = <T>(path: string) => Promise<T>

export async function fiatCurrencies(cg: Cg) {
  const list = await cg<string[]>('/simple/supported_vs_currencies')
  return { currencies: list.filter((c) => /^[a-z]{3}$/.test(c)).sort(), attribution: 'Data provided by CoinGecko' }
}

export async function usdcIn(cg: Cg, coinId: string, currency: string) {
  if (!/^[a-z]{3,5}$/.test(currency)) throw new Error('Invalid currency code')
  const res = await cg<Record<string, Record<string, number>>>(
    `/simple/price?ids=${coinId}&vs_currencies=${currency}&include_last_updated_at=true`,
  )
  const v = res[coinId]?.[currency]
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) throw new Error(`CoinGecko has no ${currency.toUpperCase()} price for USDC`)
  return { currency, perUsdc: v, updatedAt: (res[coinId] as any)?.last_updated_at ?? null, attribution: 'Data provided by CoinGecko' }
}
