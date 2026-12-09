// Finds and validates a Solana Pay payment onchain by its reference key.
type Rpc = {
  getSignaturesForAddress: (a: any, c: any) => { send: () => Promise<{ signature: string; err: unknown }[]> }
  getTransaction: (s: any, c: any) => { send: () => Promise<any> }
}

export type PayStatus =
  | { state: 'waiting' }
  | { state: 'paid'; signature: string; receivedRaw: bigint }
  | { state: 'invalid'; signature: string; reason: string }

export async function checkPayment(
  rpc: unknown,
  p: { reference: string; recipient: string; mint: string | null; amountRaw: bigint },
): Promise<PayStatus> {
  const r = rpc as Rpc
  const sigs = await r.getSignaturesForAddress(p.reference, { limit: 5, commitment: 'confirmed' }).send()
  const hit = sigs.find((s) => !s.err)
  if (!hit) {
    if (sigs.length) return { state: 'invalid', signature: sigs[0].signature, reason: 'The payment transaction failed onchain.' }
    return { state: 'waiting' }
  }
  const tx = await r.getTransaction(hit.signature, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0, commitment: 'confirmed' }).send()
  if (!tx?.meta) return { state: 'waiting' }
  if (tx.meta.err) return { state: 'invalid', signature: hit.signature, reason: 'The payment transaction failed onchain.' }

  let received = 0n
  if (p.mint) {
    const sum = (list: any[]): bigint =>
      (list ?? [])
        .filter((b) => b.owner === p.recipient && b.mint === p.mint)
        .reduce((s: bigint, b) => s + BigInt(b.uiTokenAmount.amount), 0n)
    received = sum(tx.meta.postTokenBalances) - sum(tx.meta.preTokenBalances)
  } else {
    const keys: string[] = tx.transaction.message.accountKeys.map((k: any) => (typeof k === 'string' ? k : k.pubkey))
    const i = keys.indexOf(p.recipient)
    if (i >= 0) received = BigInt(tx.meta.postBalances[i]) - BigInt(tx.meta.preBalances[i])
  }
  if (received < p.amountRaw) {
    return { state: 'invalid', signature: hit.signature, reason: 'A payment arrived, but for less than the requested amount.' }
  }
  return { state: 'paid', signature: hit.signature, receivedRaw: received }
}
