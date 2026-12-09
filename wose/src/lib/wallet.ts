import { address, Address } from '@solana/kit'
import { SOL_DECIMALS, SOL_MINT } from './config'

const TOKEN_PROGRAM = address('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
const TOKEN_2022_PROGRAM = address('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb')

// Minimal shape of the RPC client from @wallet-ui/react-native-kit that we use.
type Rpc = {
  getBalance: (a: Address) => { send: () => Promise<{ value: bigint | number }> }
  getTokenAccountsByOwner: (
    owner: Address,
    filter: { programId: Address } | { mint: Address },
    config: { encoding: 'jsonParsed' },
  ) => { send: () => Promise<{ value: { account: { data: unknown } }[] }> }
}

export interface Balance {
  mint: string
  amount: number
  raw: bigint
  decimals: number
}

function parsed(a: { account: { data: unknown } }) {
  return (a.account.data as { parsed: { info: { mint: string; tokenAmount: { amount: string; decimals: number; uiAmountString: string } } } })
    .parsed.info
}

export async function solBalance(rpc: Rpc, owner: Address): Promise<Balance> {
  const res = await rpc.getBalance(owner).send()
  const raw = BigInt(res.value)
  return { mint: SOL_MINT, amount: Number(raw) / 10 ** SOL_DECIMALS, raw, decimals: SOL_DECIMALS }
}

export async function tokenBalance(rpc: Rpc, owner: Address, mint: string): Promise<Balance> {
  if (mint === SOL_MINT) return solBalance(rpc, owner)
  const res = await rpc.getTokenAccountsByOwner(owner, { mint: address(mint) }, { encoding: 'jsonParsed' }).send()
  let raw = 0n
  let decimals = 0
  for (const a of res.value) {
    const info = parsed(a)
    raw += BigInt(info.tokenAmount.amount)
    decimals = info.tokenAmount.decimals
  }
  return { mint, amount: Number(raw) / 10 ** decimals, raw, decimals }
}

export async function allBalances(rpc: Rpc, owner: Address): Promise<Balance[]> {
  const out = new Map<string, Balance>()
  out.set(SOL_MINT, await solBalance(rpc, owner))
  for (const programId of [TOKEN_PROGRAM, TOKEN_2022_PROGRAM]) {
    const res = await rpc.getTokenAccountsByOwner(owner, { programId }, { encoding: 'jsonParsed' }).send()
    for (const a of res.value) {
      const info = parsed(a)
      const raw = BigInt(info.tokenAmount.amount)
      if (raw === 0n) continue
      const prev = out.get(info.mint)
      const total = (prev?.raw ?? 0n) + raw
      const decimals = info.tokenAmount.decimals
      out.set(info.mint, { mint: info.mint, raw: total, decimals, amount: Number(total) / 10 ** decimals })
    }
  }
  return [...out.values()]
}

export type { Rpc }

// Raw token accounts and their mint accounts, read on the device for the wallet health scan.
type ScanRpc = {
  getTokenAccountsByOwner: (
    owner: Address,
    filter: { programId: Address },
    config: { encoding: 'jsonParsed' },
  ) => { send: () => Promise<{ value: { pubkey: Address; account: { lamports: bigint | number; data: unknown } }[] }> }
  getMultipleAccounts: (
    addresses: Address[],
    config: { encoding: 'jsonParsed' },
  ) => { send: () => Promise<{ value: ({ owner: Address; data: unknown } | null)[] }> }
}

export interface ScanInputs {
  accounts: { pubkey: string; program: string; lamports: number; info: unknown }[]
  mints: { address: string; owner: string; info: unknown }[]
}

export async function scanInputs(rpc: unknown, owner: Address): Promise<ScanInputs> {
  const r = rpc as ScanRpc
  const accounts: ScanInputs['accounts'] = []
  for (const programId of [TOKEN_PROGRAM, TOKEN_2022_PROGRAM]) {
    const res = await r.getTokenAccountsByOwner(owner, { programId }, { encoding: 'jsonParsed' }).send()
    for (const a of res.value) {
      accounts.push({ pubkey: a.pubkey, program: programId, lamports: Number(a.account.lamports), info: (a.account.data as { parsed: { info: unknown } }).parsed.info })
    }
  }
  const mintAddrs = [...new Set(accounts.map((a) => (a.info as { mint: string }).mint))]
  const mints: ScanInputs['mints'] = []
  for (let i = 0; i < mintAddrs.length; i += 100) {
    const batch = mintAddrs.slice(i, i + 100)
    const res = await r.getMultipleAccounts(batch.map((m) => address(m)), { encoding: 'jsonParsed' }).send()
    res.value.forEach((v, j) => {
      const parsed = (v?.data as { parsed?: { type: string; info: unknown } } | undefined)?.parsed
      if (v && parsed?.type === 'mint') mints.push({ address: batch[j], owner: v.owner, info: parsed.info })
    })
  }
  return { accounts, mints }
}
