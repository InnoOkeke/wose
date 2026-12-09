import { usd } from './format'

export interface Mover {
  mint: string
  symbol: string
  valueUsd: number
  changePct: number
  // USD the holding added (+) or removed (−) from the portfolio over 24h.
  contributionUsd: number
}

// Splits today's portfolio change into each holding's dollar contribution, using
// the live value and CoinGecko's 24h change. Holdings without a 24h change are skipped.
export function movers(holdings: { mint: string; symbol: string; value: number | null; change: number | null }[]): Mover[] {
  return holdings
    .filter((h) => h.value !== null && h.change !== null && h.value > 0)
    .map((h) => {
      const value = h.value as number
      const change = h.change as number
      return { mint: h.mint, symbol: h.symbol, valueUsd: value, changePct: change, contributionUsd: value - value / (1 + change / 100) }
    })
    .sort((a, b) => Math.abs(b.contributionUsd) - Math.abs(a.contributionUsd))
}

const signed = (n: number) => `${n >= 0 ? '+' : '−'}${usd(Math.abs(n))}`

// One or two plain sentences on what moved the portfolio today.
export function summary(list: Mover[], totalChangeUsd: number | null, totalChangePct: number | null): string | null {
  if (!list.length || totalChangeUsd === null || totalChangePct === null) return null
  const dir = totalChangeUsd >= 0 ? 'up' : 'down'
  let text = `Your portfolio is ${dir} ${usd(Math.abs(totalChangeUsd))} (${Math.abs(totalChangePct).toFixed(2)}%) today.`
  const top = list[0]
  const opposite = list.find((m) => Math.sign(m.contributionUsd) !== Math.sign(top.contributionUsd) && Math.abs(m.contributionUsd) > 0.005)
  if (Math.abs(top.contributionUsd) >= 0.01) {
    text += ` ${top.symbol} ${top.contributionUsd >= 0 ? 'added' : 'took away'} ${usd(Math.abs(top.contributionUsd))}`
    text += opposite ? `, while ${opposite.symbol} ${opposite.contributionUsd >= 0 ? 'added' : 'took away'} ${usd(Math.abs(opposite.contributionUsd))}.` : '.'
  }
  return text
}

export { signed }
