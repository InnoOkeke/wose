// Usage: node scripts/check-rpc.mjs <worker-url> [wallet]
const base = process.argv[2]
const owner = process.argv[3] ?? '5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1'
const post = (body) => fetch(`${base}/rpc`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json())

const slim = await post({ jsonrpc: '2.0', id: 1, method: 'getTokenAccountsByOwner', params: [owner, { programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' }, { encoding: 'base64', dataSlice: { offset: 64, length: 9 } }] })
console.log('slim account count:', slim.result?.value?.length ?? slim.error?.message)
