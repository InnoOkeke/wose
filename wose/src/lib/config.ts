const apiUrl = process.env.EXPO_PUBLIC_API_URL
if (!apiUrl) {
  throw new Error('EXPO_PUBLIC_API_URL is not set. Set it to your deployed Wose proxy URL in .env.')
}

export const API_URL = apiUrl.replace(/\/+$/, '')

// Wrapped SOL mint. Jupiter swaps native SOL through this mint.
export const SOL_MINT = 'So11111111111111111111111111111111111111112'
export const SOL_DECIMALS = 9
