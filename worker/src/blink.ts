// Solana Actions (blinks): resolve a link to its Action, fetch the transaction it offers, and
// review that exact transaction before the user signs: Solana simulation, balance changes and
// a scan for instructions that hand over control of the wallet or its tokens.
// Spec: https://solana.com/docs/tools/actions
import { Finding, GuardEnv, GuardError, GuardLevel, rpc, simulate } from './guard'

const ACTION_HEADERS = { accept: 'application/json', 'X-Action-Version': '2.4', 'X-Blockchain-Ids': 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp' }
const MAX_BYTES = 256 * 1024
const TIMEOUT_MS = 10_000
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

const fail = (status: number, msg: string) => new GuardError(status, msg)

// Only public https hosts. No IP literals, localhost or internal names.
function safeUrl(raw: string, base?: string): URL {
  let u: URL
  try {
    u = new URL(raw, base)
  } catch {
    throw fail(400, 'That is not a valid link.')
  }
  if (u.protocol !== 'https:') throw fail(400, 'Blinks must use https.')
  const h = u.hostname
  if (!h.includes('.') || /^[\d.]+$/.test(h) || h.includes(':') || /(^|\.)localhost$|\.local$|\.internal$/i.test(h)) throw fail(400, 'That host is not allowed.')
  return u
}

// A Worker can't fetch its own workers.dev URL (Cloudflare answers 404), so links to this Worker's own Actions are served in-process.
let self: { origin: string; handle: (r: Request) => Promise<Response> } | null = null
export function serveSelf(origin: string, handle: (r: Request) => Promise<Response>) {
  self = { origin, handle }
}
async function fetchJson(url: URL, init?: RequestInit): Promise<any> {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  let res: Response
  try {
    const call = self && url.origin === self.origin ? (u: string, i: RequestInit) => self!.handle(new Request(u, i)) : fetch
    res = await call(url.toString(), { ...init, headers: { ...ACTION_HEADERS, ...(init?.headers as Record<string, string>) }, signal: ctrl.signal, redirect: 'follow' })
  } catch (e) {
    throw fail(502, `${url.hostname} did not respond${e instanceof Error && e.name === 'AbortError' ? ' in time' : ''}.`)
  } finally {
    clearTimeout(t)
  }
  safeUrl(res.url || url.toString())
  const text = await res.text()
  if (text.length > MAX_BYTES) throw fail(502, `${url.hostname} sent a response that is too large.`)
  let body: any
  try {
    body = JSON.parse(text)
  } catch {
    throw fail(502, `${url.hostname} did not return an Action (status ${res.status}).`)
  }
  if (!res.ok) throw fail(res.status >= 500 ? 502 : 400, typeof body?.message === 'string' ? body.message : `${url.hostname} returned ${res.status}.`)
  return body
}

// Turns any supported link into the Action API URL.
async function actionUrl(input: string): Promise<URL> {
  const raw = input.trim()
  if (/^solana-action:/i.test(raw)) return safeUrl(decodeURIComponent(raw.replace(/^solana-action:/i, '')))
  // Solana Pay transaction requests (solana:https://...) are Actions too.
  if (/^solana:https/i.test(raw)) return safeUrl(decodeURIComponent(raw.replace(/^solana:/i, '')))
  const u = safeUrl(raw)
  const param = u.searchParams.get('action')
  if (param) return safeUrl(decodeURIComponent(param).replace(/^solana-action:/i, ''))
  // A website link: map it through the site's actions.json, if it has one.
  try {
    const rules = await fetchJson(new URL('/actions.json', u.origin))
    for (const r of Array.isArray(rules?.rules) ? rules.rules : []) {
      if (typeof r?.pathPattern !== 'string' || typeof r?.apiPath !== 'string') continue
      const re = new RegExp('^' + r.pathPattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\\\*\\\*|\*\*/g, '.*').replace(/\*/g, '[^/]*') + '$')
      if (re.test(u.pathname)) {
        // The part of the path matched by the wildcard replaces the wildcard in apiPath.
        const prefix = r.pathPattern.split('*')[0]
        const rest = u.pathname.slice(prefix.length)
        const api = r.apiPath.includes('*') ? r.apiPath.replace(/\*\*?/, rest) : r.apiPath
        const out = safeUrl(api, u.origin)
        u.searchParams.forEach((v, k) => out.searchParams.has(k) || out.searchParams.set(k, v))
        return out
      }
    }
  } catch {
    // No actions.json. The link itself may be the Action API.
  }
  return u
}

interface Param {
  name: string
  label: string | null
  type: string
  required: boolean
  options: { label: string; value: string }[]
  min: number | null
  max: number | null
}

function params(list: unknown): Param[] {
  return (Array.isArray(list) ? list : [])
    .filter((p: any) => typeof p?.name === 'string' && /^[\w-]{1,64}$/.test(p.name))
    .map((p: any) => ({
      name: p.name,
      label: typeof p.label === 'string' ? p.label : null,
      type: typeof p.type === 'string' ? p.type : 'text',
      required: !!p.required,
      options: (Array.isArray(p.options) ? p.options : []).filter((o: any) => typeof o?.label === 'string' && o.value !== undefined).map((o: any) => ({ label: o.label, value: String(o.value) })),
      min: typeof p.min === 'number' ? p.min : null,
      max: typeof p.max === 'number' ? p.max : null,
    }))
}

export async function resolveBlink(input: string) {
  if (typeof input !== 'string' || input.length > 2048) throw fail(400, 'Send a blink link.')
  const url = await actionUrl(input)
  const a = await fetchJson(url)
  if (typeof a?.title !== 'string' && typeof a?.label !== 'string') throw fail(400, `${url.hostname} is not a Solana Action.`)
  const linked = Array.isArray(a.links?.actions) ? a.links.actions : []
  const actions = (linked.length ? linked : [{ href: url.toString(), label: a.label, type: 'transaction' }])
    .filter((x: any) => typeof x?.href === 'string' && typeof x?.label === 'string')
    .map((x: any) => {
      const href = safeUrl(x.href, url.toString())
      return {
        label: x.label as string,
        type: (typeof x.type === 'string' ? x.type : 'transaction') as string,
        href: href.toString(),
        external: href.hostname !== url.hostname,
        parameters: params(x.parameters),
      }
    })
  return {
    url: url.toString(),
    host: url.hostname,
    icon: typeof a.icon === 'string' && a.icon.startsWith('https://') ? a.icon : null,
    title: typeof a.title === 'string' ? a.title : null,
    description: typeof a.description === 'string' ? a.description : null,
    label: typeof a.label === 'string' ? a.label : null,
    disabled: !!a.disabled,
    error: typeof a.error?.message === 'string' ? a.error.message : null,
    actions,
  }
}

// ---- Transaction inspection ----

const SYSTEM = '11111111111111111111111111111111'
const TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'

function b58(bytes: Uint8Array): string {
  let n = 0n
  for (const b of bytes) n = n * 256n + BigInt(b)
  let s = ''
  while (n > 0n) {
    s = ALPHABET[Number(n % 58n)] + s
    n /= 58n
  }
  for (const b of bytes) {
    if (b !== 0) break
    s = '1' + s
  }
  return s
}

function shortvec(buf: Uint8Array, at: { i: number }): number {
  let v = 0
  for (let shift = 0; ; shift += 7) {
    const b = buf[at.i++]
    v |= (b & 0x7f) << shift
    if (!(b & 0x80)) return v
  }
}

interface Ix {
  program: string
  accounts: (string | null)[]
  data: Uint8Array
}

// Reads the static account keys and instructions of a legacy or v0 transaction.
export function decode(base64: string): { feePayer: string; keys: string[]; ixs: Ix[]; signers: number } {
  const buf = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
  const at = { i: 0 }
  const sigs = shortvec(buf, at)
  at.i += sigs * 64
  const versioned = (buf[at.i] & 0x80) !== 0
  if (versioned) at.i++
  const required = buf[at.i]
  at.i += 3
  const nKeys = shortvec(buf, at)
  const keys: string[] = []
  for (let k = 0; k < nKeys; k++) {
    keys.push(b58(buf.slice(at.i, at.i + 32)))
    at.i += 32
  }
  at.i += 32 // recent blockhash
  const nIx = shortvec(buf, at)
  const ixs: Ix[] = []
  for (let k = 0; k < nIx; k++) {
    const program = keys[buf[at.i++]]
    const nAcc = shortvec(buf, at)
    const accounts: (string | null)[] = []
    for (let j = 0; j < nAcc; j++) accounts.push(keys[buf[at.i++]] ?? null)
    const len = shortvec(buf, at)
    ixs.push({ program, accounts, data: buf.slice(at.i, at.i + len) })
    at.i += len
  }
  return { feePayer: keys[0], keys, ixs, signers: required }
}

// Instructions that give someone else control of the wallet or its tokens.
export function controlFindings(ixs: Ix[], account: string): Finding[] {
  const out: Finding[] = []
  for (const ix of ixs) {
    if (ix.program === SYSTEM && ix.data.length >= 4) {
      const kind = ix.data[0] | (ix.data[1] << 8) | (ix.data[2] << 16) | (ix.data[3] << 24)
      if ((kind === 1 || kind === 10) && ix.accounts[0] === account)
        out.push({ id: 'assign', level: 'block', title: 'Hands your wallet to a program', detail: 'This changes the owner of your wallet account. It is how wallet drainers take full control.' })
    }
    if ((ix.program === TOKEN || ix.program === TOKEN_2022) && ix.data.length) {
      const kind = ix.data[0]
      if (kind === 6)
        out.push({ id: 'set_authority', level: 'block', title: 'Changes the owner of a token account', detail: 'Someone else would control these tokens after you sign.' })
      if (kind === 4 || kind === 13)
        out.push({ id: 'approve', level: 'danger', title: 'Lets someone spend your tokens', detail: 'This approves another address to move tokens from your wallet later, without asking again.' })
    }
  }
  return out
}

const ORDER: Record<string, number> = { block: 0, danger: 1, warn: 2, unknown: 3, ok: 4 }

function gate(f: Finding[]): GuardLevel {
  if (f.some((x) => x.level === 'block')) return 'block'
  if (f.some((x) => x.level === 'danger')) return 'danger'
  if (f.some((x) => x.level === 'warn')) return 'warn'
  return 'ok'
}

export async function blinkTransaction(env: GuardEnv, body: any) {
  const account = body?.account
  if (typeof account !== 'string' || !BASE58.test(account)) throw fail(400, 'account must be your wallet address')
  if (typeof body?.href !== 'string' || typeof body?.actionUrl !== 'string') throw fail(400, 'href and actionUrl are required')
  const action = safeUrl(body.actionUrl)
  const values: Record<string, string> = body.values && typeof body.values === 'object' ? body.values : {}
  // Fill {name} placeholders with what the user typed.
  const filled = body.href.replace(/\{([\w-]{1,64})\}/g, (_: string, k: string) => encodeURIComponent(String(values[k] ?? '')))
  const href = safeUrl(filled, action.toString())
  const res = await fetchJson(href, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ account }) })
  if (typeof res?.transaction !== 'string') {
    if (typeof res?.message === 'string') return { kind: 'message' as const, message: res.message }
    throw fail(502, `${href.hostname} returned no transaction.`)
  }

  let tx
  try {
    tx = decode(res.transaction)
  } catch {
    throw fail(502, `${href.hostname} returned a transaction Wose can't read.`)
  }
  const findings: Finding[] = []
  if (tx.feePayer !== account) findings.push({ id: 'fee_payer', level: 'warn', title: 'Someone else pays the fee', detail: 'The Action pays the network fee. Check what you are approving.' })
  if (href.hostname !== action.hostname)
    findings.push({ id: 'other_host', level: 'warn', title: `Transaction comes from ${href.hostname}`, detail: `This blink was opened from ${action.hostname}, but the transaction is built by another site.` })
  findings.push(...controlFindings(tx.ixs, account))

  const sim = await simulate(env, res.transaction, account)
  if (!sim.ok) findings.push({ id: 'simulation', level: 'block', title: 'This transaction would fail', detail: `Solana rejected it in simulation: ${sim.error}.` })
  else findings.push({ id: 'simulation', level: 'ok', title: 'Simulation passed', detail: 'Solana ran this exact transaction without sending it.' })

  const out = findings.sort((a, b) => ORDER[a.level] - ORDER[b.level])
  return {
    kind: 'transaction' as const,
    transaction: res.transaction,
    message: typeof res.message === 'string' ? res.message : null,
    host: href.hostname,
    programs: [...new Set(tx.ixs.map((i) => i.program))],
    simulation: sim,
    findings: out,
    gate: gate(out),
  }
}

// Sends a signed transaction and waits for confirmation.
export async function sendSigned(env: GuardEnv, body: any) {
  if (typeof body?.signedTransaction !== 'string') throw fail(400, 'signedTransaction is required')
  const signature = await rpc<string>(env, 'sendTransaction', [body.signedTransaction, { encoding: 'base64', maxRetries: 3, preflightCommitment: 'confirmed' }])
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 1500))
    const st = await rpc<{ value: ({ err: unknown; confirmationStatus: string } | null)[] }>(env, 'getSignatureStatuses', [[signature]])
    const s = st.value[0]
    if (s?.err) return { signature, status: 'failed' as const, error: JSON.stringify(s.err) }
    if (s && (s.confirmationStatus === 'confirmed' || s.confirmationStatus === 'finalized')) return { signature, status: 'confirmed' as const, error: null }
  }
  return { signature, status: 'pending' as const, error: null }
}
