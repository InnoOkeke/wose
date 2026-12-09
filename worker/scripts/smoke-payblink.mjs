// Live test of the payment-request blink. Usage: node scripts/smoke-payblink.mjs <worker-url>
import { getTransactionDecoder, getCompiledTransactionMessageDecoder } from '@solana/kit'

const base = process.argv[2]
const to = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'
const payer = '5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1'
const ref = '11111111111111111111111111111112'
const mints = ['EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'So11111111111111111111111111111111111111112']

for (const mint of mints) {
  const q = `?to=${to}&mint=${mint}&amount=1.5&ref=${ref}&label=Test&msg=hi`
  const g = await fetch(`${base}/a/pay${q}`)
  console.log('GET', g.status, g.headers.get('access-control-allow-origin'), await g.text())
  const p = await fetch(`${base}/a/pay${q}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ account: payer }) })
  const body = await p.json()
  console.log('POST', p.status, body.message ?? '')
  if (body.transaction) {
    const tx = getTransactionDecoder().decode(Uint8Array.from(Buffer.from(body.transaction, 'base64')))
    const msg = getCompiledTransactionMessageDecoder().decode(tx.messageBytes)
    console.log('  instructions:', msg.instructions.length, 'accounts:', msg.staticAccounts.length, 'feePayer:', msg.staticAccounts[0])
  }
}
const i = await fetch(`${base}/a/icon.png`)
console.log('icon', i.status, i.headers.get('content-type'), (await i.arrayBuffer()).byteLength)
const bad = await fetch(`${base}/a/pay?to=bad&amount=1`)
console.log('bad', bad.status, await bad.text())
const o = await fetch(`${base}/a/pay`, { method: 'OPTIONS' })
console.log('options', o.status)
console.log('actions.json', await (await fetch(`${base}/actions.json`)).text())
