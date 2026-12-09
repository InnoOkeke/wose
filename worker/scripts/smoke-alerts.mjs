// Create, list and delete an alert, then confirm it's gone. node scripts/smoke-alerts.mjs <base-url>
const base = process.argv[2]
const pushToken = `ExponentPushToken[smoketest${Date.now()}]`
const j = (r) => r.json().then((b) => ({ status: r.status, body: b }))

const bad = await fetch(`${base}/v1/alerts`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pushToken, mint: 'x', kind: 'price_above', value: 1 }) }).then(j)
console.log('invalid mint ->', bad.status, bad.body.error)

const created = await fetch(`${base}/v1/alerts`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ pushToken, mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', symbol: 'Bonk', kind: 'price_above', value: 1 }),
}).then(j)
console.log('create ->', created.status, JSON.stringify(created.body))

const listed = await fetch(`${base}/v1/alerts?pushToken=${encodeURIComponent(pushToken)}`).then(j)
console.log('list ->', listed.status, listed.body.alerts?.length, 'alerts; pushToken exposed:', JSON.stringify(listed.body).includes('smoketest'))

const del = await fetch(`${base}/v1/alerts/${created.body.alert.id}?pushToken=${encodeURIComponent(pushToken)}`, { method: 'DELETE' }).then(j)
console.log('delete ->', del.status, JSON.stringify(del.body))

const after = await fetch(`${base}/v1/alerts?pushToken=${encodeURIComponent(pushToken)}`).then(j)
console.log('after delete ->', after.body.alerts?.length, 'alerts')
