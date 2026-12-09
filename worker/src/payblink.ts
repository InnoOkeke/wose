// A payment request as a Solana Action (blink): GET describes it, POST builds the transfer for the payer.
// Any SOL or SPL token. The transaction carries the request's reference key so the receiver's app can find it onchain.
// Spec: https://solana.com/docs/advanced/actions
import { getCreateAssociatedTokenIdempotentInstruction, getTransferCheckedInstruction, findAssociatedTokenPda } from '@solana-program/token'
import { getTransferSolInstruction } from '@solana-program/system'
import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createNoopSigner,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  Instruction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
} from '@solana/kit'
import { GuardEnv, GuardError, rpc } from './guard'

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const SOL_MINT = 'So11111111111111111111111111111111111111112'
export const ACTION_CORS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PUT,OPTIONS',
  'access-control-allow-headers': 'Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids',
  'access-control-expose-headers': 'X-Action-Version, X-Blockchain-Ids',
  'x-action-version': '2.4',
  'x-blockchain-ids': 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
}

interface PayParams {
  to: string
  mint: string
  amount: string
  ref: string | null
  label: string | null
  message: string | null
}

function parse(q: URLSearchParams): PayParams {
  const to = q.get('to') ?? ''
  const mint = q.get('mint') ?? SOL_MINT
  const amount = q.get('amount') ?? ''
  const ref = q.get('ref')
  if (!BASE58.test(to)) throw new GuardError(400, 'to must be a Solana address')
  if (!BASE58.test(mint)) throw new GuardError(400, 'mint must be a Solana token address')
  if (!/^\d{1,18}(\.\d{1,12})?$/.test(amount) || Number(amount) <= 0) throw new GuardError(400, 'amount must be a positive decimal number')
  if (ref !== null && !BASE58.test(ref)) throw new GuardError(400, 'ref must be a Solana address')
  const text = (k: string) => {
    const v = q.get(k)
    if (v === null || v === '') return null
    if (v.length > 80) throw new GuardError(400, `${k} must be 80 characters or fewer`)
    return v
  }
  return { to, mint, amount, ref, label: text('label'), message: text('msg') }
}

async function tokenMeta(get: <T>(path: string) => Promise<T>, network: string, mint: string) {
  const res = await get<any>(`/onchain/networks/${network}/tokens/${mint}`)
  const a = res.data.attributes
  return {
    symbol: String(a.symbol),
    name: String(a.name),
    decimals: Number(a.decimals),
    image: a.image_url && a.image_url !== 'missing.png' ? (a.image_url as string) : null,
  }
}

// GET: what the payer's wallet shows before asking for a transaction.
export async function describePay(get: <T>(path: string) => Promise<T>, network: string, origin: string, q: URLSearchParams) {
  const p = parse(q)
  const t = p.mint === SOL_MINT ? { ...(await tokenMeta(get, network, p.mint)), symbol: 'SOL', name: 'SOL' } : await tokenMeta(get, network, p.mint)
  const who = p.label ?? `${p.to.slice(0, 4)}â€¦${p.to.slice(-4)}`
  return {
    type: 'action',
    icon: t.image ?? `${origin}/a/icon.png`,
    title: `Pay ${p.amount} ${t.symbol}`,
    description: `${who} is requesting ${p.amount} ${t.name} (${t.symbol})${p.message ? `: ${p.message}` : '.'}`,
    label: `Pay ${p.amount} ${t.symbol}`,
  }
}

// POST: the unsigned transfer from the payer to the requester.
export async function buildPay(env: GuardEnv, q: URLSearchParams, body: unknown) {
  const p = parse(q)
  const account = (body as { account?: unknown } | null)?.account
  if (typeof account !== 'string' || !BASE58.test(account)) throw new GuardError(400, 'account must be the payer wallet address')
  if (account === p.to) throw new GuardError(400, 'You cannot pay yourself.')

  const refs = p.ref ? [{ address: address(p.ref), role: AccountRole.READONLY }] : []
  const withRefs = (ix: Instruction): Instruction => ({ ...ix, accounts: [...(ix.accounts ?? []), ...refs] })
  const payer = createNoopSigner(address(account))
  let ixs: Instruction[]
  let message: string

  if (p.mint === SOL_MINT) {
    const lamports = decimalToRaw(p.amount, 9)
    ixs = [withRefs(getTransferSolInstruction({ source: payer, destination: address(p.to), amount: lamports }))]
    message = `Send ${p.amount} SOL`
  } else {
    const info = await rpc<{ value: { owner: string; data: { parsed?: { info?: { decimals?: number } } } } | null }>(env, 'getAccountInfo', [p.mint, { encoding: 'jsonParsed' }])
    const decimals = info.value?.data?.parsed?.info?.decimals
    if (!info.value || typeof decimals !== 'number') throw new GuardError(400, 'That token mint was not found onchain.')
    const programAddress = address(info.value.owner)
    const raw = decimalToRaw(p.amount, decimals)
    const [from] = await findAssociatedTokenPda({ owner: address(account), mint: address(p.mint), tokenProgram: programAddress })
    const [to] = await findAssociatedTokenPda({ owner: address(p.to), mint: address(p.mint), tokenProgram: programAddress })
    ixs = [
      getCreateAssociatedTokenIdempotentInstruction({ payer, ata: to, owner: address(p.to), mint: address(p.mint), tokenProgram: programAddress }),
      withRefs(getTransferCheckedInstruction({ source: from, mint: address(p.mint), destination: to, authority: payer, amount: raw, decimals }, { programAddress })),
    ]
    message = `Send ${p.amount} tokens`
  }

  const bh = await rpc<{ value: { blockhash: string; lastValidBlockHeight: number } }>(env, 'getLatestBlockhash', [{ commitment: 'confirmed' }])
  const tx = compileTransaction(
    pipe(
      createTransactionMessage({ version: 'legacy' }),
      (m) => setTransactionMessageFeePayer(address(account), m),
      (m) => setTransactionMessageLifetimeUsingBlockhash({ blockhash: bh.value.blockhash as never, lastValidBlockHeight: BigInt(bh.value.lastValidBlockHeight) }, m),
      (m) => appendTransactionMessageInstructions(ixs, m),
    ),
  )
  return { type: 'transaction', transaction: getBase64EncodedWireTransaction(tx), message }
}

function decimalToRaw(amount: string, decimals: number): bigint {
  const [whole, frac = ''] = amount.split('.')
  if (frac.length > decimals) throw new GuardError(400, `This token supports at most ${decimals} decimal places.`)
  return BigInt(whole + frac.padEnd(decimals, '0'))
}

export const ACTIONS_JSON = { rules: [{ pathPattern: '/a/pay', apiPath: '/a/pay' }] }
