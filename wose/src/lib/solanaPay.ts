import { findAssociatedTokenPda } from '@solana-program/token'
import { AccountRole, address, Address, getAddressDecoder, Instruction, isAddress } from '@solana/kit'
import { SOL_MINT } from './config'

// Solana Pay transfer requests: https://docs.solanapay.com/spec
export interface PayRequest {
  recipient: string
  amount: string | null // decimal string in the requested token
  splToken: string | null // null = native SOL
  references: string[]
  label: string | null
  message: string | null
  memo: string | null
}

const SYSTEM_PROGRAM = address('11111111111111111111111111111111')
const ATA_PROGRAM = address('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL')

export function isPayUrl(text: string): boolean {
  const t = text.trim()
  if (!t.toLowerCase().startsWith('solana:')) return false
  const rest = t.slice(7)
  if (rest.startsWith('http')) return false // transaction requests aren't supported
  return /[?&](amount|spl-token|reference)=/.test(rest)
}

export function parsePayUrl(text: string): PayRequest {
  const t = text.trim()
  if (!t.toLowerCase().startsWith('solana:')) throw new Error('Not a Solana Pay link.')
  const rest = t.slice(7)
  if (rest.startsWith('http')) throw new Error('This QR is a Solana Pay transaction request, which Wose does not support yet.')
  const [path, query = ''] = rest.split('?')
  const recipient = decodeURIComponent(path)
  if (!isAddress(recipient)) throw new Error('The payment QR has an invalid recipient address.')
  const params = new URLSearchParams(query)
  const amount = params.get('amount')
  if (amount !== null && !/^\d+(\.\d+)?$/.test(amount)) throw new Error('The payment QR has an invalid amount.')
  const splToken = params.get('spl-token')
  if (splToken !== null && !isAddress(splToken)) throw new Error('The payment QR has an invalid token.')
  const references = params.getAll('reference')
  if (!references.every((r) => isAddress(r))) throw new Error('The payment QR has an invalid reference.')
  return {
    recipient,
    amount,
    splToken: splToken === SOL_MINT ? null : splToken,
    references,
    label: params.get('label'),
    message: params.get('message'),
    memo: params.get('memo'),
  }
}

export function buildPayUrl(p: { recipient: string; amount: string; splToken: string | null; reference: string; label: string; message: string | null }): string {
  const q = new URLSearchParams()
  q.set('amount', p.amount)
  if (p.splToken) q.set('spl-token', p.splToken)
  q.set('reference', p.reference)
  q.set('label', p.label)
  if (p.message) q.set('message', p.message)
  return `solana:${p.recipient}?${q.toString()}`
}

// The same request as a Solana Action (blink) served by the Worker, for wallets and links that speak blinks.
export function buildPayBlinkUrl(apiUrl: string, p: { recipient: string; amount: string; mint: string; reference: string; label: string; message: string | null }): string {
  const q = new URLSearchParams()
  q.set('to', p.recipient)
  q.set('mint', p.mint)
  q.set('amount', p.amount)
  q.set('ref', p.reference)
  q.set('label', p.label)
  if (p.message) q.set('msg', p.message)
  return `${apiUrl}/a/pay?${q.toString()}`
}

// QR payload for a blink: wallets recognise the solana-action: prefix.
export const blinkQr = (url: string) => `solana-action:${encodeURIComponent(url)}`

// Opens a blink in the browser through Dialect's public renderer, so people without a blink wallet can still pay.
export const blinkWebLink = (url: string) => `https://dial.to/?action=${encodeURIComponent(blinkQr(url))}`
// A random 32-byte public key used only to find this payment onchain.
export function newReference(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return getAddressDecoder().decode(bytes)
}

export async function ata(owner: string, mint: string, tokenProgram: string): Promise<Address> {
  const [pda] = await findAssociatedTokenPda({ owner: address(owner), mint: address(mint), tokenProgram: address(tokenProgram) })
  return pda
}

function u64le(n: bigint): Uint8Array {
  const out = new Uint8Array(8)
  let v = n
  for (let i = 0; i < 8; i++) {
    out[i] = Number(v & 0xffn)
    v >>= 8n
  }
  return out
}

const refAccounts = (refs: string[]) => refs.map((r) => ({ address: address(r), role: AccountRole.READONLY }))

// Native SOL transfer with Solana Pay reference keys attached as read-only accounts.
export function solTransfer(from: Address, to: string, lamports: bigint, references: string[]): Instruction {
  const data = new Uint8Array(12)
  data.set([2, 0, 0, 0], 0) // SystemInstruction::Transfer
  data.set(u64le(lamports), 4)
  return {
    programAddress: SYSTEM_PROGRAM,
    accounts: [{ address: from, role: AccountRole.WRITABLE_SIGNER }, { address: address(to), role: AccountRole.WRITABLE }, ...refAccounts(references)],
    data,
  }
}

// Creates the recipient's token account if it doesn't exist. The payer covers the rent.
export function createAtaIdempotent(payer: Address, ataAddr: Address, owner: string, mint: string, tokenProgram: string): Instruction {
  return {
    programAddress: ATA_PROGRAM,
    accounts: [
      { address: payer, role: AccountRole.WRITABLE_SIGNER },
      { address: ataAddr, role: AccountRole.WRITABLE },
      { address: address(owner), role: AccountRole.READONLY },
      { address: address(mint), role: AccountRole.READONLY },
      { address: SYSTEM_PROGRAM, role: AccountRole.READONLY },
      { address: address(tokenProgram), role: AccountRole.READONLY },
    ],
    data: new Uint8Array([1]),
  }
}

// SPL TransferChecked (works for Token and Token-2022) with reference keys attached.
export function tokenTransfer(
  tokenProgram: string,
  source: Address,
  mint: string,
  destination: Address,
  owner: Address,
  amount: bigint,
  decimals: number,
  references: string[],
): Instruction {
  const data = new Uint8Array(10)
  data[0] = 12 // TransferChecked
  data.set(u64le(amount), 1)
  data[9] = decimals
  return {
    programAddress: address(tokenProgram),
    accounts: [
      { address: source, role: AccountRole.WRITABLE },
      { address: address(mint), role: AccountRole.READONLY },
      { address: destination, role: AccountRole.WRITABLE },
      { address: owner, role: AccountRole.READONLY_SIGNER },
      ...refAccounts(references),
    ],
    data,
  }
}
