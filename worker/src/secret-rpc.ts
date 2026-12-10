// The RPC URL: a secret named SOLANA_RPC_URL if set (wrangler secret put), else the var from wrangler.toml.
export const SOLANA_RPC_URL = (env: { SOLANA_RPC_URL?: string; SOLANA_RPC_URL_VAR?: string }): string => env.SOLANA_RPC_URL || env.SOLANA_RPC_URL_VAR || ''
