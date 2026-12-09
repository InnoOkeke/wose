// Live test of the Earn endpoints. Usage: node scripts/smoke-earn.mjs <worker-url> [account]
// With an account that holds the token, simulation passes; with an unfunded account the transaction is
// still built and the review reports the simulation failure.
const base = process.argv[2]
const account = process.argv[3] ?? '5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1'

const earn = await (await fetch(`${base}/v1/earn`)).json()
console.log('rows', earn.rows.length, earn.rows.reduce((m, r) => ({ ...m, [`${r.kind}/${r.venue}`]: (m[`${r.kind}/${r.venue}`] ?? 0) + 1 }), {}))

const first = (venue) => earn.rows.find((r) => r.venue === venue)
const cases = [
  ['jupiter deposit', first('jupiter'), 'deposit', '1'],
  ['jupiter withdraw', first('jupiter'), 'withdraw', '1'],
  ['kamino deposit', first('kamino'), 'deposit', '1'],
  ['kamino withdraw', first('kamino'), 'withdraw', '1'],
]
for (const [name, row, action, amount] of cases) {
  const res = await fetch(`${base}/v1/earn/tx`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: row.id, action, account, amount }) })
  const j = await res.json()
  console.log(name, row.symbol, res.status, j.error ?? { gate: j.gate, host: j.host, programs: j.programs.length, simOk: j.simulation.ok, simError: j.simulation.error, findings: j.findings.map((f) => f.id), changes: j.simulation.changes })
}
