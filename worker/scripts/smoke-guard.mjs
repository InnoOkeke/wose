// Live check of guard endpoints: node scripts/smoke-guard.mjs <base-url> <taker>
const [base, taker] = process.argv.slice(2)
const get = (p) => fetch(base + p).then(async (r) => ({ status: r.status, body: await r.json() }))

// Find the fake USDT from the top-volume list: symbol USDT but not Tether's mint.
const top = await get('/v1/markets?list=top')
const fake = top.body.rows.find((r) => r.token.symbol?.toUpperCase() === 'USDT' && r.token.address !== 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB')

const mints = {
  USDC: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  PYUSD: '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo',
  BONK: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  ...(fake ? { 'fake USDT': fake.token.address } : {}),
}
for (const [label, mint] of Object.entries(mints)) {
  const r = await get(`/v1/guard/${mint}`)
  if (r.status !== 200) {
    console.log(`${label}: ${r.status} ${r.body.error}`)
    continue
  }
  console.log(`${label}: gate=${r.body.gate} listed=${r.body.listed} t22=${r.body.token2022}`)
  for (const f of r.body.findings) console.log(`   ${f.level.padEnd(6)} ${f.title}`)
}

// Full review: real Jupiter order for a tiny SOL -> BONK buy, simulated for the taker.
const order = await get(
  `/v1/swap/order?inputMint=So11111111111111111111111111111111111111112&outputMint=${mints.BONK}&amount=1000000&taker=${taker}`,
)
if (!order.body.transaction) {
  console.log('order failed', JSON.stringify(order.body).slice(0, 200))
} else {
  const review = await fetch(base + '/v1/swap/review', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      transaction: order.body.transaction,
      taker,
      inputMint: 'So11111111111111111111111111111111111111112',
      outputMint: mints.BONK,
      side: 'buy',
      outAmount: order.body.outAmount,
      priceImpact: order.body.priceImpact,
      inUsdValue: order.body.inUsdValue,
    }),
  }).then(async (r) => ({ status: r.status, body: await r.json() }))
  console.log(`review: status=${review.status} gate=${review.body.gate} simOk=${review.body.simulation?.ok}`)
  console.log('   changes', JSON.stringify(review.body.simulation?.changes))
  console.log('   quoted out', order.body.outAmount)
  for (const f of review.body.findings ?? []) console.log(`   ${f.level.padEnd(6)} ${f.title}`)
  if (review.body.error) console.log('   error', review.body.error)
}
