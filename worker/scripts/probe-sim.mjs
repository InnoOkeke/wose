// Probe: does mainnet simulateTransaction return balance changes for a Jupiter order?
// node scripts/probe-sim.mjs <rpc-url> <taker-with-SOL>
const [rpc, taker] = process.argv.slice(2)
const order = await fetch(
  `https://api.jup.ag/swap/v2/order?inputMint=So11111111111111111111111111111111111111112&outputMint=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v&amount=1000000&taker=${taker}`,
).then((r) => r.json())
console.log('order keys:', Object.keys(order).join(','))
console.log('router', order.router, 'priceImpactPct', order.priceImpactPct, 'priceImpact', order.priceImpact, 'inUsd', order.inUsdValue, 'outUsd', order.outUsdValue)
if (!order.transaction) {
  console.log('no tx', order.errorCode, order.errorMessage)
  process.exit(0)
}
const sim = await fetch(rpc, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'simulateTransaction',
    params: [order.transaction, { encoding: 'base64', sigVerify: false, replaceRecentBlockhash: true, innerInstructions: false }],
  }),
}).then((r) => r.json())
if (sim.error) console.log('rpc error', JSON.stringify(sim.error))
const v = sim.result?.value ?? {}
console.log('sim value keys:', Object.keys(v).join(','))
console.log('err', JSON.stringify(v.err), 'units', v.unitsConsumed)
console.log('preTokenBalances', JSON.stringify(v.preTokenBalances)?.slice(0, 300))
console.log('postTokenBalances', JSON.stringify(v.postTokenBalances)?.slice(0, 300))
console.log('preBalances', JSON.stringify(v.preBalances)?.slice(0, 120))
