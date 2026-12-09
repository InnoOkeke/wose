// node scripts/smoke-flow.mjs <base-url>
const base = process.argv[2]
const pool = '5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9'
const token = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
const f = await fetch(`${base}/v1/flow?pool=${pool}&token=${token}`).then((r) => r.json())
if (f.error) console.log('flow error', f.error)
else {
  console.log(`flow ${f.name} liq=${f.liquidityUsd} locked=${f.lockedPct} whaleMin=${f.whaleMinUsd}`)
  for (const w of f.windows) console.log(`  ${w.window} buys=${w.buys} sells=${w.sells} buyers=${w.buyers} sellers=${w.sellers} vol=${Math.round(w.volumeUsd)} chg=${w.priceChange}`)
  console.log(`  whales=${f.whales.length}`, f.whales[0] ? `${f.whales[0].side} $${Math.round(f.whales[0].usd)} ${f.whales[0].time}` : '')
  console.log(`  liquidity points=${f.liquidity.points.length} since=${f.liquidity.since ? new Date(f.liquidity.since).toISOString() : null} change=${f.liquidity.changePct}`)
}
const g = await fetch(`${base}/v1/guard/${token}`).then((r) => r.json())
console.log('guard gate', g.gate, '| locked finding:', g.findings?.find((x) => x.id === 'locked_liquidity')?.title ?? '(none: listed token)')
