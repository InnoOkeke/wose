// Builds a deposit or withdraw transaction for a listed Earn pool and reviews it the same way as a blink:
// the exact transaction is simulated and scanned for instructions that hand over control of the wallet.
import {
  getBase64EncodedWireTransaction,
  getCompiledTransactionMessageDecoder,
  getCompiledTransactionMessageEncoder,
  getTransactionDecoder,
  Transaction,
} from '@solana/kit'
import { controlFindings, decode } from './blink'
import { earn, EarnEnv, EarnRow } from './earn'
import { Finding, GuardEnv, GuardError, GuardLevel, rpc, simulate } from './guard'

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const U64_MAX = '18446744073709551615'
const ORDER: Record<string, number> = { block: 0, danger: 1, warn: 2, unknown: 3, ok: 4 }
type Cg = <T>(path: string) => Promise<T>

function baseUnits(amount: string, decimals: number): string {
  const [whole, frac = ''] = amount.split('.')
  if (frac.length > decimals) throw new GuardError(400, `This token supports at most ${decimals} decimal places.`)
  const raw = BigInt(whole + frac.padEnd(decimals, '0'))
  if (raw <= 0n) throw new GuardError(400, 'amount must be greater than zero')
  return raw.toString()
}

async function post(url: string, body: unknown): Promise<any> {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) })
  const text = await res.text()
  let j: any
  try {
    j = JSON.parse(text)
  } catch {
    throw new GuardError(502, `${new URL(url).hostname} returned ${res.status} with an unreadable body.`)
  }
  if (!res.ok) throw new GuardError(res.status >= 500 ? 502 : 400, `${new URL(url).hostname}: ${typeof j?.message === 'string' ? j.message : typeof j?.error === 'string' ? j.error : `request failed with ${res.status}`}`)
  if (typeof j?.transaction !== 'string') throw new GuardError(502, `${new URL(url).hostname} returned no transaction.`)
  return j
}

// Providers build the transaction ahead of time, so its blockhash can be stale by the time the wallet signs.
async function withFreshBlockhash(env: GuardEnv, base64: string): Promise<string> {
  const bh = await rpc<{ value: { blockhash: string } }>(env, 'getLatestBlockhash', [{ commitment: 'confirmed' }])
  const tx = getTransactionDecoder().decode(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)))
  const msg = getCompiledTransactionMessageDecoder().decode(tx.messageBytes)
  const signers = msg.staticAccounts.slice(0, msg.header.numSignerAccounts)
  const patched = getCompiledTransactionMessageEncoder().encode({ ...msg, lifetimeToken: bh.value.blockhash as never })
  const out: Transaction = { messageBytes: patched as never, signatures: Object.fromEntries(signers.map((s) => [s, null])) as never }
  return getBase64EncodedWireTransaction(out)
}

export async function earnTx(cg: Cg, env: GuardEnv & EarnEnv, body: any) {
  const account = body?.account
  if (typeof account !== 'string' || !BASE58.test(account)) throw new GuardError(400, 'account must be your wallet address')
  const action = body?.action
  if (action !== 'deposit' && action !== 'withdraw') throw new GuardError(400, 'action must be deposit or withdraw')
  const all = body?.all === true
  const amount = String(body?.amount ?? '')
  if (!all && (!/^\d{1,18}(\.\d{1,12})?$/.test(amount) || Number(amount) <= 0)) throw new GuardError(400, 'amount must be a positive number')
  if (all && action !== 'withdraw') throw new GuardError(400, 'all only applies to withdraw')

  // Only pools Wose lists can be transacted with.
  const rows = (await earn(cg, env)).rows as EarnRow[]
  const row = rows.find((r) => r.id === body?.id && (r.venue === 'jupiter' || r.venue === 'kamino'))
  if (!row || !row.mint || row.decimals === null) throw new GuardError(400, 'That pool is not available for in-app deposits.')

  let provider: any
  if (row.venue === 'jupiter') {
    const base = env.JUPITER_LEND_URL
    if (action === 'deposit') provider = await post(`${base}/earn/deposit`, { asset: row.mint, signer: account, amount: baseUnits(amount, row.decimals) })
    else if (all) {
      const shares = String(body?.shares ?? '')
      if (!/^\d{1,20}$/.test(shares) || shares === '0') throw new GuardError(400, 'shares is required to withdraw everything')
      provider = await post(`${base}/earn/redeem`, { asset: row.mint, signer: account, shares })
    } else provider = await post(`${base}/earn/withdraw`, { asset: row.mint, signer: account, amount: baseUnits(amount, row.decimals) })
  } else {
    const url = `${env.KAMINO_API_URL}/ktx/kvault/${action}`
    provider = await post(url, { wallet: account, kvault: row.vault, amount: all ? U64_MAX : amount })
  }

  let tx
  const fresh = await withFreshBlockhash(env, provider.transaction)
  try {
    tx = decode(fresh)
  } catch {
    throw new GuardError(502, `${row.protocol} returned a transaction Wose can't read.`)
  }
  const findings: Finding[] = []
  if (tx.feePayer !== account) findings.push({ id: 'fee_payer', level: 'warn', title: 'Someone else pays the fee', detail: 'The fee payer is not your wallet. Check what you are approving.' })
  findings.push(...controlFindings(tx.ixs, account))
  const sim = await simulate(env, fresh, account)
  if (!sim.ok) findings.push({ id: 'simulation', level: 'block', title: 'This transaction would fail', detail: `Solana rejected it in simulation: ${sim.error}.` })
  else findings.push({ id: 'simulation', level: 'ok', title: 'Simulation passed', detail: 'Solana ran this exact transaction without sending it.' })
  const out = findings.sort((a, b) => ORDER[a.level] - ORDER[b.level])
  const level: GuardLevel = out.some((x) => x.level === 'block') ? 'block' : out.some((x) => x.level === 'danger') ? 'danger' : out.some((x) => x.level === 'warn') ? 'warn' : 'ok'
  return {
    kind: 'transaction' as const,
    transaction: fresh,
    message: null,
    host: new URL(row.venue === 'jupiter' ? env.JUPITER_LEND_URL : env.KAMINO_API_URL).hostname,
    programs: [...new Set(tx.ixs.map((i) => i.program))],
    simulation: sim,
    findings: out,
    gate: level,
  }
}
