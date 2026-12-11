const apiUrl = process.env.EXPO_PUBLIC_API_URL
if (!apiUrl) {
  throw new Error('EXPO_PUBLIC_API_URL is not set. Set it to your deployed Wose proxy URL in .env.')
}

export const API_URL = apiUrl.replace(/\/+$/, '')

// Wrapped SOL mint. Jupiter swaps native SOL through this mint.
export const SOL_MINT = 'So11111111111111111111111111111111111111112'
export const SOL_DECIMALS = 9

// Circle's USDC mint on Solana mainnet. Pay requests are settled in USDC.
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
export const USDC_DECIMALS = 6
export const TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'

// Seeker (SKR) ecosystem token on Solana mainnet.
export const SKR_MINT = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'
