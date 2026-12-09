// Wallet health scan: reads every token account a wallet owns from Solana and reports
// approvals (delegates), frozen accounts, risky or unlisted tokens, and empty accounts holding rent.
import { GuardEnv, mintFindings, MintInfo } from './guard'

type Cg = <T>(path: string) => Promise<T>

const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
const CG_PARALLEL = 6

export interface HealthAccount {
  account: string
  program: string
  mint: string
  amount: number
  decimals: number
  lamports: number
  state: string
  delegate: string | null
  delegatedAmount: number | null
  symbol: string | null
  name: string | null
  imageUrl: string | null
  priceUsd: number | null
  valueUsd: number | null
  listed: boolean
  risks: { level: 'block' | 'danger' | 'warn'; title: string; detail: string }[]
}

export type IssueKind = 'approval' | 'risky' | 'frozen' | 'unlisted' | 'empty'

export interface HealthIssue {
  kind: IssueKind
  level: 'danger' | 'warn' | 'info'
  account: string
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

// Mint accounts are read by the device too (jsonParsed) and posted. Only real mint accounts are used.
export interface PostedMint {
  address: string
  owner: string
  info: any
}

function parseMints(list: unknown): Map<string, MintInfo> {
  const out = new Map<string, MintInfo>()
  if (!Array.isArray(list)) return out
  for (const m of list as PostedMint[]) {
    if (!m || typeof m.address !== 'string' || (m.owner !== TOKEN_PROGRAM && m.owner !== TOKEN_2022) || !m.info) continue
    out.set(m.address, {
      program: m.owner,
      isToken2022: m.owner === TOKEN_2022,
      mintAuthority: m.info.mintAuthority ?? null,
      freezeAuthority: m.info.freezeAuthority ?? null,
      extensions: Array.isArray(m.info.extensions) ? m.info.extensions : [],
    })
  }
  return out
}

async function cgTokens(cg: Cg, env: GuardEnv, mints: string[]) {
  const out = new Map<string, any>()
  const batches: string[][] = []
  for (let i = 0; i < mints.length; i += 30) batches.push(mints.slice(i, i + 30))
  // A few batches at a time keeps us inside CoinGecko's rate limit.
  for (let i = 0; i < batches.length; i += CG_PARALLEL) {
    const results = await Promise.all(
      batches.slice(i, i + CG_PARALLEL).map((b) => cg<any>(`/onchain/networks/${env.CG_NETWORK}/tokens/multi/${b.join(',')}`)),
    )
    for (const res of results) for (const t of res.data ?? []) out.set(t.attributes.address, t.attributes)
  }
  return out
}

// Token accounts are read by the user's device (the Worker's RPC does not serve indexed queries)
// and posted here. Each one is checked against its mint account onchain and CoinGecko data.
export interface PostedAccount {
  pubkey: string
  program: string
  lamports: number
  info: any
}

export function validAccounts(owner: string, list: unknown): PostedAccount[] {
  if (!Array.isArray(list)) throw new Error('accounts must be an array')
  if (list.length > 3000) throw new Error('Too many token accounts')
  return list.filter(
    (a: any) =>
      a && typeof a.pubkey === 'string' && (a.program === TOKEN_PROGRAM || a.program === TOKEN_2022) && Number.isFinite(a.lamports) && a.info?.owner === owner && typeof a.info?.mint === 'string',
  )
}

export async function walletHealth(cg: Cg, env: GuardEnv, owner: string, raw: PostedAccount[], postedMints: unknown) {
  const mints = [...new Set(raw.map((a) => a.info.mint as string))]
  const mintInfo = parseMints(postedMints)
  const cgInfo = await cgTokens(cg, env, mints)

  const accounts: HealthAccount[] = raw.map((a) => {
    const t = cgInfo.get(a.info.mint)
    const m = mintInfo.get(a.info.mint)
    const listed = !!t?.coingecko_coin_id
    const amount = num(a.info.tokenAmount?.uiAmountString) ?? 0
    const price = num(t?.price_usd)
    const risks = m
      ? mintFindings(env, m, listed)
          // "Supply can be increased" is too common to flag in a wallet scan; the token screen still shows it.
          .filter((f) => f.level !== 'ok' && f.id !== 'mint')
          .map((f) => ({ level: f.level as 'block' | 'danger' | 'warn', title: f.title, detail: f.detail }))
      : []
    return {
      account: a.pubkey,
      program: a.program,
      mint: a.info.mint,
      amount,
      decimals: a.info.tokenAmount?.decimals ?? 0,
      lamports: a.lamports,
      state: a.info.state,
      delegate: a.info.delegate ?? null,
      delegatedAmount: a.info.delegatedAmount ? num(a.info.delegatedAmount.uiAmountString) : null,
      symbol: t?.symbol ?? null,
      name: t?.name ?? null,
      imageUrl: t?.image_url && t.image_url !== 'missing.png' ? t.image_url : null,
      priceUsd: price,
      valueUsd: price !== null ? price * amount : null,
      listed,
      risks,
    }
  })

  const issues: HealthIssue[] = []
  for (const a of accounts) {
    if (a.delegate) issues.push({ kind: 'approval', level: 'danger', account: a.account })
    if (a.state === 'frozen') issues.push({ kind: 'frozen', level: 'warn', account: a.account })
    if (a.amount > 0 && a.risks.length) {
      const worst = a.risks.some((r) => r.level !== 'warn') ? 'danger' : 'warn'
      issues.push({ kind: 'risky', level: worst, account: a.account })
    }
    if (a.amount > 0 && !a.listed && a.priceUsd === null) issues.push({ kind: 'unlisted', level: 'info', account: a.account })
    // Empty accounts can be closed to reclaim rent, unless frozen (closing would fail).
    if (a.amount === 0 && a.state !== 'frozen') issues.push({ kind: 'empty', level: 'info', account: a.account })
  }

  const reclaimLamports = accounts
    .filter((a) => issues.some((i) => i.kind === 'empty' && i.account === a.account))
    .reduce((s, a) => s + a.lamports, 0)
  const danger = issues.filter((i) => i.level === 'danger').length
  const warn = issues.filter((i) => i.level === 'warn').length

  return {
    owner,
    status: danger ? 'danger' : warn ? 'warn' : 'ok',
    counts: {
      accounts: accounts.length,
      approvals: issues.filter((i) => i.kind === 'approval').length,
      risky: issues.filter((i) => i.kind === 'risky').length,
      frozen: issues.filter((i) => i.kind === 'frozen').length,
      unlisted: issues.filter((i) => i.kind === 'unlisted').length,
      empty: issues.filter((i) => i.kind === 'empty').length,
    },
    reclaimSol: reclaimLamports / 1e9,
    accounts,
    issues,
    attribution: 'Data provided by CoinGecko',
  }
}
