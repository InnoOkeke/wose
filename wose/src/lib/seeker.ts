import AsyncStorage from '@react-native-async-storage/async-storage'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useCallback, useEffect, useState } from 'react'
import { api, SeekerVerification } from './api'
import { useAsync } from './hooks'
import { formatError } from '../utils/format-error'

const SGT_STORAGE_KEY = 'wose.seeker.sgt.v1'

async function readStore(): Promise<Record<string, SeekerVerification>> {
  const raw = await AsyncStorage.getItem(SGT_STORAGE_KEY)
  if (!raw) return {}
  try {
    return JSON.parse(raw) as Record<string, SeekerVerification>
  } catch {
    return {}
  }
}

// Manages server-verified Seeker Genesis Token (SGT) status for the connected wallet.
// Verification uses Sign-in-with-Solana with a single-use server nonce; the result cached
// here comes directly from the Worker's response.
export function useSeekerVerification(walletAddress?: string) {
  const { signIn } = useMobileWallet()
  const [result, setResult] = useState<SeekerVerification | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setError(null)
    if (!walletAddress) {
      setResult(null)
      return
    }
    void readStore().then((map) => {
      if (active) setResult(map[walletAddress] ?? null)
    })
    return () => {
      active = false
    }
  }, [walletAddress])

  const verify = useCallback(async () => {
    if (!walletAddress) return
    setBusy(true)
    setError(null)
    try {
      const issued = await api.seekerNonce()
      const output = await signIn({ ...issued, address: walletAddress })
      const res = await api.seekerVerify({
        address: walletAddress,
        nonce: issued.nonce,
        signature: Array.from(output.signature),
        signedMessage: Array.from(output.signedMessage),
      })
      const map = await readStore()
      map[walletAddress] = res
      await AsyncStorage.setItem(SGT_STORAGE_KEY, JSON.stringify(map))
      setResult(res)
    } catch (e) {
      setError(formatError(e))
    } finally {
      setBusy(false)
    }
  }, [walletAddress, signIn])

  return { result, busy, error, verify }
}

// Resolves a wallet's .skr domain (primary name, or first owned). Fails quietly to null
// so UI always falls back to the truncated wallet address.
export function useSkrDomain(walletAddress?: string): string | null {
  const res = useAsync(
    () => (walletAddress ? api.seekerDomain(walletAddress).then((r) => r.domain) : Promise.resolve(null)),
    [walletAddress],
    !!walletAddress,
  )
  return res.data ?? null
}
