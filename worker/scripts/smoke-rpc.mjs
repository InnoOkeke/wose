// Live test of the Worker's Solana RPC proxy. Usage: node scripts/smoke-rpc.mjs <worker-url>
const base = process.argv[2]
const post = (body) => fetch(`${base}/rpc`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json().then((j) => `${r.status} ${JSON.stringify(j).slice(0, 140)}`))

console.log('getBalance ', await post({ jsonrpc: '2.0', id: 1, method: 'getBalance', params: ['5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1'] }))
console.log('getTokenAccountsByOwner', await post({ jsonrpc: '2.0', id: 2, method: 'getTokenAccountsByOwner', params: ['5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1', { programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' }, { encoding: 'jsonParsed' }] }).then((r) => r))
console.log('sendTransaction (must be refused)', await post({ jsonrpc: '2.0', id: 3, method: 'sendTransaction', params: ['x'] }))
console.log('requestAirdrop (must be refused)', await post({ jsonrpc: '2.0', id: 4, method: 'requestAirdrop', params: [] }))
