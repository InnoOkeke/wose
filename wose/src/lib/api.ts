import { API_URL } from './config'

export type Level = 'ok' | 'warn' | 'danger' | 'unknown'

export interface Signal {
  id: string
  label: string
  level: Level
  value: string | number | null
  detail: string
}

export interface TokenCheck {
  mint: string
  name: string
  symbol: string
  decimals: number
  imageUrl: string | null
  priceUsd: string | null
  marketCapUsd: string | null
  fdvUsd: string | null
  volume24hUsd: string | null
  liquidityUsd: number | null
  gtScore: number | null
  verdict: Level
  signals: Signal[]
  topPools: { address: string; name: string; reserveUsd: string; createdAt: string }[]
  attribution: string
}

export interface TokenInfo {
  address: string
  name: string
  symbol: string
  decimals: number
  imageUrl: string | null
  priceUsd: string | null
}

export interface SwapOrder {
  transaction: string | null
  requestId: string
  outAmount: string
  router: string
  errorCode?: number
  errorMessage?: string
}

export interface SwapResult {
  status: 'Success' | 'Failed'
  signature: string
  code: number
  totalInputAmount: string
  totalOutputAmount: string
  error?: string
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, init)
  const text = await res.text()
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    throw new Error(`Server returned ${res.status} with a non-JSON body`)
  }
  if (!res.ok) {
    const message = (body as { error?: string }).error ?? `Request failed with ${res.status}`
    throw new Error(message)
  }
  return body as T
}

export const api = {
  checkToken: (mint: string) => request<TokenCheck>(`/v1/token/${mint}/check`),
  tokens: (addresses: string[]) =>
    request<{ tokens: TokenInfo[]; attribution: string }>(`/v1/tokens?addresses=${addresses.join(',')}`),
  swapOrder: (p: { inputMint: string; outputMint: string; amount: string; taker: string }) =>
    request<SwapOrder>(`/v1/swap/order?${new URLSearchParams(p)}`),
  swapExecute: (p: { signedTransaction: string; requestId: string }) =>
    request<SwapResult>('/v1/swap/execute', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(p),
    }),
}
