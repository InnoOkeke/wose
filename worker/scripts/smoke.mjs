// Live smoke test against the deployed Worker: node scripts/smoke.mjs <base-url>
const base = process.argv[2]
if (!base) {
  console.error('usage: node scripts/smoke.mjs <base-url>')
  process.exit(1)
}

async function get(path) {
  const res = await fetch(base + path)
  const body = await res.json()
  if (!res.ok) throw new Error(`${path} -> ${res.status} ${body.error}`)
  return body
}

const results = []
async function step(name, fn) {
  try {
    results.push(`PASS ${name}: ${await fn()}`)
  } catch (e) {
    results.push(`FAIL ${name}: ${e.message}`)
  }
}

let chartPool, chartToken, stockId
await step('sol', async () => {
  const r = await get('/v1/sol')
  return `$${r.priceUsd} (${r.change24h?.toFixed(2)}%)`
})
await step('markets trending', async () => {
  const r = await get('/v1/markets?list=trending')
  const x = r.rows[0]
  return `${r.rows.length} rows, first ${x.token.symbol} $${x.priceUsd} 24h ${x.change24h}% img=${!!x.token.imageUrl} dex=${x.dex}`
})
await step('markets new', async () => {
  const r = await get('/v1/markets?list=new')
  return `${r.rows.length} rows, first ${r.rows[0]?.token.symbol} created ${r.rows[0]?.createdAt}`
})
await step('markets top', async () => {
  const r = await get('/v1/markets?list=top')
  return `${r.rows.length} rows, first ${r.rows[0]?.token.symbol}`
})
await step('search', async () => {
  const r = await get('/v1/search?q=jup')
  return `${r.rows.length} rows: ${r.rows.slice(0, 4).map((x) => x.token.symbol).join(', ')}`
})
await step('check', async () => {
  const r = await get('/v1/token/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263/check')
  chartPool = r.chartPool
  chartToken = r.mint
  return `${r.symbol} ${r.verdict} chartPool=${r.chartPool} change24h=${r.change24h} holders=${r.holderCount}`
})
for (const tf of ['1H', '1D', '1W', '1M', '1Y']) {
  await step(`chart ${tf}`, async () => {
    const r = await get(`/v1/chart?pool=${chartPool}&token=${chartToken}&tf=${tf}`)
    return `${r.points.length} points, last close ${r.points.at(-1)?.c}`
  })
}
await step('tokens', async () => {
  const r = await get(
    '/v1/tokens?addresses=So11111111111111111111111111111111111111112,DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263,EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  )
  return r.tokens.map((t) => `${t.symbol} $${t.priceUsd} 24h=${t.change24h}`).join(' | ')
})
await step('stocks', async () => {
  const r = await get('/v1/stocks')
  stockId = r.stocks[0]?.id
  return `${r.stocks.length} stocks, first ${r.stocks[0]?.symbol} $${r.stocks[0]?.priceUsd} spark=${r.stocks[0]?.sparkline.length}`
})
await step('coin', async () => {
  const r = await get(`/v1/coin/${stockId}`)
  return `${r.symbol} mint=${r.mint} market=$${r.marketPriceUsd}`
})
await step('bad input', async () => {
  const res = await fetch(base + '/v1/chart?pool=x&token=y&tf=1D')
  return `status ${res.status}`
})

console.log(results.join('\n'))
