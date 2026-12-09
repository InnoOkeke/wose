// node scripts/smoke-health.mjs <worker-url> <client-rpc> <owner>
const [base, rpcUrl, owner] = process.argv.slice(2)
const programs = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']
const accounts = []
for (const programId of programs) {
  const r = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTokenAccountsByOwner', params: [owner, { programId }, { encoding: 'jsonParsed' }] }),
  }).then((x) => x.json())
  for (const a of r.result.value) accounts.push({ pubkey: a.pubkey, program: programId, lamports: a.account.lamports, info: a.account.data.parsed.info })
}
console.log('token accounts read on client:', accounts.length)
const mintAddrs = [...new Set(accounts.map((a) => a.info.mint))]
const mints = []
for (let i = 0; i < mintAddrs.length; i += 100) {
  const batch = mintAddrs.slice(i, i + 100)
  const r = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getMultipleAccounts', params: [batch, { encoding: 'jsonParsed' }] }),
  }).then((x) => x.json())
  r.result.value.forEach((v, j) => v?.data?.parsed?.type === 'mint' && mints.push({ address: batch[j], owner: v.owner, info: v.data.parsed.info }))
}
console.log('mints read on client:', mints.length)
const t0 = Date.now()
const res = await fetch(`${base}/v1/health`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ owner, accounts, mints }) })
const body = await res.json()
console.log(`health: HTTP ${res.status} in ${Date.now() - t0}ms`)
if (body.error) {
  console.log('error', body.error)
  process.exit(0)
}
console.log('status', body.status, JSON.stringify(body.counts), 'reclaimSol', body.reclaimSol)
for (const kind of ['approval', 'risky', 'frozen', 'unlisted', 'empty']) {
  const sample = body.issues.filter((i) => i.kind === kind).slice(0, 2)
  for (const i of sample) {
    const a = body.accounts.find((x) => x.account === i.account)
    console.log(`  ${kind.padEnd(9)} ${i.level.padEnd(7)} ${a.symbol ?? a.mint.slice(0, 6)} amt=${a.amount} ${a.delegate ? 'delegate=' + a.delegate.slice(0, 6) : ''} ${a.risks.map((r) => r.title).join('; ')}`)
  }
}
