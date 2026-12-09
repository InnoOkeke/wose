// Probe data sources for the swap guard. node scripts/probe-guard.mjs <rpc> <cg-key>
const [rpc, key] = process.argv.slice(2)
const cg = (p) => fetch(`https://pro-api.coingecko.com/api/v3${p}`, { headers: { 'x-cg-pro-api-key': key } }).then((r) => r.json())

async function mint(addr) {
  const r = await fetch(rpc, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getAccountInfo', params: [addr, { encoding: 'jsonParsed' }] }),
  }).then((x) => x.json())
  const v = r.result?.value
  return { owner: v?.owner, type: v?.data?.parsed?.type, info: v?.data?.parsed?.info }
}

const pyusd = await mint('2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo')
console.log('PYUSD owner', pyusd.owner, 'mintAuth', pyusd.info?.mintAuthority, 'freeze', pyusd.info?.freezeAuthority)
console.log('PYUSD extensions', JSON.stringify(pyusd.info?.extensions?.map((e) => ({ ext: e.extension, state: e.state })))?.slice(0, 900))
const usdc = await mint('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')
console.log('USDC owner', usdc.owner, 'freeze', usdc.info?.freezeAuthority, 'ext', usdc.info?.extensions)

const s = await cg('/onchain/search/pools?query=USDT&network=solana&include=base_token')
const toks = new Map()
for (const inc of s.included ?? []) if (inc.type === 'token') toks.set(inc.attributes.address, inc.attributes.symbol)
const same = [...toks].filter(([, sym]) => sym?.toUpperCase() === 'USDT').map(([a]) => a)
console.log('search USDT exact-symbol mints', same.length, same.slice(0, 6).join(','))
if (same.length) {
  const m = await cg(`/onchain/networks/solana/tokens/multi/${same.slice(0, 10).join(',')}`)
  for (const t of m.data ?? []) console.log(' ', t.attributes.address, t.attributes.symbol, 'cgId=', t.attributes.coingecko_coin_id, 'mc=', t.attributes.market_cap_usd)
}
