import { address as solanaAddress, createSolanaRpc, getBase58Encoder } from '@solana/kit'
import { getPrimarySkrDomain, getSkrDomains } from '@solana-mobile/skr-domain'
import { getSeekerGenesisTokens } from '@solana-mobile/skr-genesis-token'
import { verifySignIn } from '@solana/wallet-standard-util'
import { GuardEnv, GuardError } from './guard'
import { SOLANA_RPC_URL } from './secret-rpc'

export interface SeekerEnv extends GuardEnv {
  DB: D1Database
  ALERTS: KVNamespace
}

export interface SiwsPayload {
  chainId: 'solana:mainnet'
  domain: string
  expirationTime: string
  issuedAt: string
  nonce: string
  statement: string
  uri: string
  version: '1'
}

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const NONCE_HEX = /^[0-9a-f]{32}$/
const NONCE_TTL_MS = 300_000
const SKR_CACHE_TTL = 3600

let tableReady = false

async function ensureTable(env: SeekerEnv) {
  if (tableReady) return
  await env.DB.prepare(
    'CREATE TABLE IF NOT EXISTS siws_nonces (nonce TEXT PRIMARY KEY, payload TEXT NOT NULL, expires_at INTEGER NOT NULL)',
  ).run()
  tableReady = true
}

function isByteArray(v: unknown, exactLength?: number): v is number[] {
  if (!Array.isArray(v)) return false
  if (exactLength !== undefined && v.length !== exactLength) return false
  if (v.length === 0) return false
  for (let i = 0; i < v.length; i++) {
    const x = v[i]
    if (typeof x !== 'number' || !Number.isInteger(x) || x < 0 || x > 255) return false
  }
  return true
}

function randomHex(bytes: number): string {
  const buf = new Uint8Array(bytes)
  crypto.getRandomValues(buf)
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('')
}

function requireRpcUrl(env: SeekerEnv): string {
  const url = SOLANA_RPC_URL(env)
  if (!url) throw new GuardError(500, 'SOLANA_RPC_URL is not set on the Worker')
  return url
}

export async function issueSeekerNonce(env: SeekerEnv, url: URL): Promise<SiwsPayload> {
  await ensureTable(env)
  const now = Date.now()
  const nonce = randomHex(16)
  const payload: SiwsPayload = {
    chainId: 'solana:mainnet',
    domain: url.host,
    expirationTime: new Date(now + NONCE_TTL_MS).toISOString(),
    issuedAt: new Date(now).toISOString(),
    nonce,
    statement: 'Sign in to Wose to verify Seeker Genesis Token ownership',
    uri: url.origin,
    version: '1',
  }
  await env.DB.batch([
    env.DB.prepare('DELETE FROM siws_nonces WHERE expires_at <= ?').bind(now),
    env.DB.prepare('INSERT INTO siws_nonces (nonce, payload, expires_at) VALUES (?, ?, ?)').bind(
      nonce,
      JSON.stringify(payload),
      now + NONCE_TTL_MS,
    ),
  ])
  return payload
}

export async function verifySeekerUser(env: SeekerEnv, body: unknown) {
  await ensureTable(env)
  const b = (body ?? {}) as Record<string, unknown>
  const walletAddress = b.address
  const nonce = b.nonce
  const signature = b.signature
  const signedMessage = b.signedMessage

  if (typeof walletAddress !== 'string' || !BASE58.test(walletAddress)) {
    throw new GuardError(400, 'address must be a valid Solana wallet address.')
  }
  if (typeof nonce !== 'string' || !NONCE_HEX.test(nonce)) {
    throw new GuardError(400, 'nonce must be a valid 32-character hex string.')
  }
  if (!isByteArray(signature, 64)) {
    throw new GuardError(400, 'Malformed signature.')
  }
  if (!isByteArray(signedMessage)) {
    throw new GuardError(400, 'Malformed signed message.')
  }

  let publicKey: Uint8Array
  try {
    publicKey = new Uint8Array(getBase58Encoder().encode(walletAddress))
  } catch {
    throw new GuardError(400, 'Malformed address.')
  }
  if (publicKey.length !== 32) {
    throw new GuardError(400, 'Malformed address.')
  }

  const now = Date.now()
  const row = await env.DB.prepare(
    'DELETE FROM siws_nonces WHERE nonce = ? AND expires_at > ? RETURNING payload',
  )
    .bind(nonce, now)
    .first<{ payload: string }>()

  if (!row?.payload) {
    throw new GuardError(400, 'Invalid, reused, or expired nonce.')
  }

  const issued = JSON.parse(row.payload) as SiwsPayload
  const ok = verifySignIn(
    { ...issued, address: walletAddress },
    {
      account: { address: walletAddress, chains: [], features: [], publicKey },
      signature: new Uint8Array(signature),
      signedMessage: new Uint8Array(signedMessage),
    },
  )
  if (!ok) {
    throw new GuardError(401, 'Invalid signature.')
  }

  const rpc = createSolanaRpc(requireRpcUrl(env))
  let mintAddresses: string[]
  try {
    const tokens = await getSeekerGenesisTokens(rpc, solanaAddress(walletAddress))
    mintAddresses = tokens.map((t) => String(t.mint))
  } catch {
    throw new GuardError(503, 'Could not reach Solana RPC to check Seeker Genesis Token.')
  }

  return {
    verified: mintAddresses.length > 0,
    address: walletAddress,
    mintAddresses,
    verifiedAt: Date.now(),
  }
}

export async function resolveSeekerDomain(env: SeekerEnv, walletAddress: string) {
  if (!BASE58.test(walletAddress)) {
    throw new GuardError(400, 'Invalid Solana address.')
  }
  const cacheKey = `skr:rev:${walletAddress}`
  const cached = (await env.ALERTS.get(cacheKey, 'json')) as { domain: string | null } | null
  if (cached) {
    return { address: walletAddress, domain: cached.domain }
  }

  const rpc = createSolanaRpc(requireRpcUrl(env))
  const wallet = solanaAddress(walletAddress)

  let domain: string | null
  try {
    domain = await getPrimarySkrDomain(rpc, wallet)
  } catch {
    throw new GuardError(503, 'Could not resolve .skr domain.')
  }

  if (!domain) {
    try {
      const list = await getSkrDomains(rpc, wallet)
      domain = list[0] ?? null
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      if (/getProgramAccounts|disabled|not supported|not allowed|forbidden|-32601|403/i.test(msg)) {
        domain = null
      } else {
        throw new GuardError(503, 'Could not resolve .skr domain.')
      }
    }
  }

  await env.ALERTS.put(cacheKey, JSON.stringify({ domain }), { expirationTtl: SKR_CACHE_TTL })
  return { address: walletAddress, domain }
}
