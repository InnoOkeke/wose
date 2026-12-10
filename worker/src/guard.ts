// Swap guard: onchain mint inspection, copycat detection, pre-trade simulation.
// Every finding comes from Solana RPC, CoinGecko or Jupiter data. Thresholds come from env.

export type GuardLevel = 'block' | 'danger' | 'warn' | 'ok'
// Findings may also be 'unknown' when the data source has nothing. Unknown never affects the gate.
export type FindingLevel = GuardLevel | 'unknown'
export type FindingGroup = 'contract' | 'market' | 'holders' | 'trade'

export interface Finding {
  id: string
  group?: FindingGroup
  level: FindingLevel
  title: string
  detail: string
}

export interface GuardEnv {
  SOLANA_RPC_URL?: string
  SOLANA_RPC_URL_VAR: string
  CG_NETWORK: string
  TRANSFER_FEE_WARN_BPS: string
  TRANSFER_FEE_BLOCK_BPS: string
  DEV_HOLD_WARN_PCT: string
  DEV_HOLD_DANGER_PCT: string
  PRICE_IMPACT_WARN_PCT: string
  PRICE_IMPACT_DANGER_PCT: string
  TRADE_LIQ_WARN_PCT: string
  TRADE_LIQ_DANGER_PCT: string
  SIM_SHORTFALL_DANGER_PCT: string
}

export class GuardError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

type Cg = <T>(path: string) => Promise<T>

const SOL_MINT = 'So11111111111111111111111111111111111111112'
const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
const RPC_RETRIES = 3

function cfg(env: GuardEnv, key: keyof GuardEnv): number {
  const raw = env[key]
  const n = Number(raw)
  if (raw === undefined || raw === '' || !Number.isFinite(n)) throw new GuardError(500, `Worker config ${key} is missing or not a number`)
  return n
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

export async function rpc<T>(env: GuardEnv, method: string, params: unknown[]): Promise<T> {
  if (!env.SOLANA_RPC_URL && !env.SOLANA_RPC_URL_VAR) throw new GuardError(500, 'SOLANA_RPC_URL is not set on the Worker')
  // Retry the same request when the RPC rate-limits us. The answer is never substituted.
  let res: Response | null = null
  for (let attempt = 0; attempt <= RPC_RETRIES; attempt++) {
    res = await fetch(env.SOLANA_RPC_URL || env.SOLANA_RPC_URL_VAR!, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    })
    if (res.status !== 429 || attempt === RPC_RETRIES) break
    await new Promise((r) => setTimeout(r, 400 * 2 ** attempt))
  }
  if (!res) throw new GuardError(502, `Solana RPC gave no response on ${method}`)
  if (!res.ok) throw new GuardError(res.status === 429 ? 429 : 502, `Solana RPC ${res.status} on ${method}`)
  const body = (await res.json()) as { result?: T; error?: { message?: string } }
  if (body.error) throw new GuardError(502, `Solana RPC ${method}: ${body.error.message ?? 'error'}`)
  return body.result as T
}

export interface MintInfo {
  program: string
  isToken2022: boolean
  mintAuthority: string | null
  freezeAuthority: string | null
  extensions: { extension: string; state: any }[]
}

export async function readMint(env: GuardEnv, mint: string): Promise<MintInfo> {
  const r = await rpc<{ value: any }>(env, 'getAccountInfo', [mint, { encoding: 'jsonParsed' }])
  const v = r.value
  if (!v) throw new GuardError(404, 'This address is not an account on Solana mainnet')
  const parsed = v.data?.parsed
  if (parsed?.type !== 'mint') throw new GuardError(400, 'This address is not a token mint')
  return {
    program: v.owner,
    isToken2022: v.owner === TOKEN_2022,
    mintAuthority: parsed.info.mintAuthority ?? null,
    freezeAuthority: parsed.info.freezeAuthority ?? null,
    extensions: parsed.info.extensions ?? [],
  }
}

// Findings from the mint account itself. `listed` = CoinGecko links this mint to a listed coin.
export function mintFindings(env: GuardEnv, m: MintInfo, listed: boolean): Finding[] {
  const out: Finding[] = []
  const issuer = listed ? ' This token is listed on CoinGecko, so this is likely an issuer control.' : ''

  if (m.freezeAuthority) {
    out.push({
      id: 'freeze',
      level: listed ? 'warn' : 'block',
      title: 'Can freeze your tokens',
      detail: `A freeze authority is still set onchain, so the issuer can freeze your balance.${issuer}`,
    })
  } else {
    out.push({ id: 'freeze', level: 'ok', title: 'No freeze authority', detail: 'Nobody can freeze your balance of this token.' })
  }

  if (m.mintAuthority) {
    out.push({
      id: 'mint',
      level: 'warn',
      title: 'Supply can be increased',
      detail: `A mint authority is still set onchain, so more tokens can be created.${issuer}`,
    })
  } else {
    out.push({ id: 'mint', level: 'ok', title: 'Fixed supply', detail: 'The mint authority is revoked onchain.' })
  }

  for (const e of m.extensions) {
    const s = e.state ?? {}
    switch (e.extension) {
      case 'permanentDelegate':
        if (s.delegate)
          out.push({
            id: 'permanent_delegate',
            level: listed ? 'warn' : 'block',
            title: 'Someone can move your tokens',
            detail: `A permanent delegate can transfer or burn tokens from any wallet, including yours.${issuer}`,
          })
        break
      case 'transferFeeConfig': {
        const bps = Math.max(num(s.newerTransferFee?.transferFeeBasisPoints) ?? 0, num(s.olderTransferFee?.transferFeeBasisPoints) ?? 0)
        if (bps >= cfg(env, 'TRANSFER_FEE_BLOCK_BPS'))
          out.push({ id: 'transfer_fee', level: 'block', title: `${bps / 100}% fee on every transfer`, detail: 'The token takes a large cut every time it moves, including when you sell.' })
        else if (bps >= cfg(env, 'TRANSFER_FEE_WARN_BPS'))
          out.push({ id: 'transfer_fee', level: 'warn', title: `${bps / 100}% fee on every transfer`, detail: 'The token takes a cut every time it moves.' })
        if (s.transferFeeConfigAuthority && !listed)
          out.push({ id: 'transfer_fee_authority', level: 'warn', title: 'Transfer fee can be raised', detail: 'An authority can change the transfer fee at any time.' })
        break
      }
      case 'transferHook':
        if (s.programId)
          out.push({
            id: 'transfer_hook',
            level: listed ? 'warn' : 'danger',
            title: 'Custom code runs on every transfer',
            detail: 'A transfer hook program runs on each transfer and can make selling fail.',
          })
        break
      case 'defaultAccountState':
        if (String(s.accountState).toLowerCase() === 'frozen')
          out.push({
            id: 'default_frozen',
            level: listed ? 'warn' : 'block',
            title: 'New holders start frozen',
            detail: 'Token accounts are frozen by default and must be unfrozen by the issuer.',
          })
        break
      case 'nonTransferable':
        out.push({ id: 'non_transferable', level: 'block', title: 'Cannot be transferred', detail: 'This token cannot be sent or sold once you hold it.' })
        break
      case 'pausableConfig':
        if (s.paused) out.push({ id: 'paused', level: 'block', title: 'Transfers are paused', detail: 'The issuer has paused all transfers of this token.' })
        else if (s.authority && !listed)
          out.push({ id: 'pausable', level: 'warn', title: 'Transfers can be paused', detail: 'An authority can pause all transfers of this token.' })
        break
    }
  }
  return out
}

// Detects tokens that reuse the symbol of a CoinGecko-listed Solana token.
export async function copycatFinding(cg: Cg, env: GuardEnv, mint: string, symbol: string, ownCoinId: string | null): Promise<Finding> {
  if (ownCoinId) {
    return { id: 'listing', level: 'ok', title: 'Listed on CoinGecko', detail: `CoinGecko links this mint to the coin “${ownCoinId}”.` }
  }
  const search = await cg<any>(`/onchain/search/pools?query=${encodeURIComponent(symbol)}&network=${env.CG_NETWORK}&include=base_token`)
  const others = new Set<string>()
  for (const inc of search.included ?? []) {
    const a = inc.attributes
    if (inc.type === 'token' && a?.address && a.address !== mint && String(a.symbol).toLowerCase() === symbol.toLowerCase()) others.add(a.address)
  }
  if (others.size) {
    const multi = await cg<any>(`/onchain/networks/${env.CG_NETWORK}/tokens/multi/${[...others].slice(0, 20).join(',')}`)
    const real = (multi.data ?? []).find((t: any) => t.attributes?.coingecko_coin_id)
    if (real) {
      return {
        id: 'copycat',
        level: 'danger',
        title: `Possible copycat of ${real.attributes.name}`,
        detail: `The real ${real.attributes.symbol} on Solana is ${real.attributes.address}. This token uses the same symbol but is a different mint and isn't listed on CoinGecko.`,
      }
    }
  }
  return { id: 'listing', level: 'warn', title: 'Not listed on CoinGecko', detail: 'CoinGecko has onchain data for this token but has not listed it as a coin.' }
}

export function devHoldingFinding(env: GuardEnv, pct: number | null): Finding | null {
  if (pct === null) return null
  if (pct >= cfg(env, 'DEV_HOLD_DANGER_PCT'))
    return { id: 'dev_holding', level: 'danger', title: `Creator holds ${pct.toFixed(1)}%`, detail: 'The creator wallet holds a large share and could sell into your buy.' }
  if (pct >= cfg(env, 'DEV_HOLD_WARN_PCT'))
    return { id: 'dev_holding', level: 'warn', title: `Creator holds ${pct.toFixed(1)}%`, detail: 'The creator wallet still holds a notable share.' }
  return { id: 'dev_holding', level: 'ok', title: `Creator holds ${pct.toFixed(1)}%`, detail: 'The creator wallet holds a small share.' }
}

export interface BalanceChange {
  mint: string
  change: number
  decimals: number
}

// Simulates the exact transaction the wallet will sign and returns the taker's balance changes.
export async function simulate(env: GuardEnv, transaction: string, taker: string) {
  const [pre, sim] = await Promise.all([
    rpc<{ value: number }>(env, 'getBalance', [taker, { commitment: 'processed' }]),
    rpc<{ value: any }>(env, 'simulateTransaction', [
      transaction,
      {
        encoding: 'base64',
        sigVerify: false,
        replaceRecentBlockhash: true,
        commitment: 'processed',
        accounts: { encoding: 'base64', addresses: [taker] },
      },
    ]),
  ])
  const v = sim.value
  const logs: string[] = v.logs ?? []
  if (v.err) {
    return { ok: false as const, error: JSON.stringify(v.err), logs: logs.slice(-6), changes: [] as BalanceChange[], fee: num(v.fee) }
  }

  const byMint = new Map<string, { raw: bigint; decimals: number }>()
  const add = (mint: string, raw: bigint, decimals: number) => {
    const cur = byMint.get(mint)
    byMint.set(mint, { raw: (cur?.raw ?? 0n) + raw, decimals })
  }
  for (const b of v.preTokenBalances ?? []) if (b.owner === taker) add(b.mint, -BigInt(b.uiTokenAmount.amount), b.uiTokenAmount.decimals)
  for (const b of v.postTokenBalances ?? []) if (b.owner === taker) add(b.mint, BigInt(b.uiTokenAmount.amount), b.uiTokenAmount.decimals)

  // Native SOL change, merged with any wrapped SOL the swap used.
  const postLamports = num(v.accounts?.[0]?.lamports)
  if (postLamports !== null) add(SOL_MINT, BigInt(postLamports) - BigInt(pre.value), 9)

  const changes: BalanceChange[] = [...byMint]
    .filter(([, x]) => x.raw !== 0n)
    .map(([mint, x]) => ({ mint, decimals: x.decimals, change: Number(x.raw) / 10 ** x.decimals }))
  return { ok: true as const, error: null, logs: [] as string[], changes, fee: num(v.fee) }
}

export function tradeFindings(
  env: GuardEnv,
  p: { priceImpactPct: number | null; tradeUsd: number | null; liquidityUsd: number | null },
): Finding[] {
  const out: Finding[] = []
  if (p.priceImpactPct !== null) {
    const impact = Math.abs(p.priceImpactPct)
    if (impact >= cfg(env, 'PRICE_IMPACT_DANGER_PCT'))
      out.push({ id: 'impact', level: 'danger', title: `${impact.toFixed(2)}% price impact`, detail: 'Your trade moves the price a lot. You will get much less than the market price.' })
    else if (impact >= cfg(env, 'PRICE_IMPACT_WARN_PCT'))
      out.push({ id: 'impact', level: 'warn', title: `${impact.toFixed(2)}% price impact`, detail: 'Your trade moves the price noticeably.' })
    else out.push({ id: 'impact', level: 'ok', title: `${impact.toFixed(2)}% price impact`, detail: 'Your trade barely moves the price.' })
  }
  if (p.tradeUsd !== null && p.liquidityUsd !== null && p.liquidityUsd > 0) {
    const share = (p.tradeUsd / p.liquidityUsd) * 100
    if (share >= cfg(env, 'TRADE_LIQ_DANGER_PCT'))
      out.push({ id: 'size', level: 'danger', title: `Trade is ${share.toFixed(1)}% of liquidity`, detail: 'Your trade is large for this pool. Selling it back later may be hard.' })
    else if (share >= cfg(env, 'TRADE_LIQ_WARN_PCT'))
      out.push({ id: 'size', level: 'warn', title: `Trade is ${share.toFixed(1)}% of liquidity`, detail: 'Your trade is a noticeable share of the pool.' })
  }
  return out
}

export function shortfallFinding(env: GuardEnv, quotedOut: number | null, simulatedOut: number | null): Finding | null {
  if (quotedOut === null || simulatedOut === null || quotedOut <= 0) return null
  const short = ((quotedOut - simulatedOut) / quotedOut) * 100
  if (short >= cfg(env, 'SIM_SHORTFALL_DANGER_PCT'))
    return {
      id: 'shortfall',
      level: 'danger',
      title: `You'd receive ${short.toFixed(1)}% less than quoted`,
      detail: 'The simulation delivered noticeably fewer tokens than the quote. The token may tax or restrict transfers.',
    }
  return null
}
