// Which RPC methods does each endpoint allow? node scripts/probe-rpc.mjs <url>...
const owner = '7rhxnLV8C77o6d8oz26AgK8x8m5ePsdeRawjqvojbjnQ'
const calls = {
  getBalance: [owner],
  getTokenAccountsByOwnerProgram: [owner, { programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' }, { encoding: 'jsonParsed' }],
  getTokenAccountsByOwnerMint: [owner, { mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' }, { encoding: 'jsonParsed' }],
  getMultipleAccounts: [['EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'], { encoding: 'jsonParsed' }],
  getSignaturesForAddress: [owner, { limit: 5 }],
}
for (const url of process.argv.slice(2)) {
  for (const [name, params] of Object.entries(calls)) {
    const method = name.startsWith('getTokenAccountsByOwner') ? 'getTokenAccountsByOwner' : name
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })
    const text = await res.text()
    let note = ''
    try {
      const j = JSON.parse(text)
      note = j.error ? `error ${j.error.message}` : `ok ${Array.isArray(j.result?.value) ? j.result.value.length + ' items' : ''}`
    } catch {
      note = text.slice(0, 80)
    }
    console.log(`${url.replace('https://', '').padEnd(34)} ${name.padEnd(32)} HTTP ${res.status} ${note}`)
  }
}
