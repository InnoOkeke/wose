// Max getMultipleAccounts batch size the RPC accepts. node scripts/probe-batch.mjs <rpc> <owner-for-mints> <client-rpc>
const [rpc, owner, clientRpc] = process.argv.slice(2)
const r = await fetch(clientRpc, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTokenAccountsByOwner', params: [owner, { programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' }, { encoding: 'jsonParsed' }] }),
}).then((x) => x.json())
const mints = [...new Set(r.result.value.map((a) => a.account.data.parsed.info.mint))]
console.log('mints', mints.length)
for (const size of [5, 10, 20, 50, 100]) {
  const res = await fetch(rpc, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getMultipleAccounts', params: [mints.slice(0, size), { encoding: 'jsonParsed' }] }),
  })
  const t = await res.text()
  console.log(size, 'HTTP', res.status, t.slice(0, 90))
}
