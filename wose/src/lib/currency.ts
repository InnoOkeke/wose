import AsyncStorage from '@react-native-async-storage/async-storage'
import { useEffect, useState } from 'react'

// The local currency the user picked for Pay. Empty until they choose one.
const KEY = 'wose.currency.v1'
let cache: string | null | undefined
const listeners = new Set<(c: string | null) => void>()

export async function setCurrency(code: string) {
  cache = code
  await AsyncStorage.setItem(KEY, code)
  listeners.forEach((l) => l(code))
}

export function useCurrency(): { currency: string | null; ready: boolean } {
  const [currency, set] = useState<string | null>(cache ?? null)
  const [ready, setReady] = useState(cache !== undefined)
  useEffect(() => {
    let alive = true
    if (cache === undefined) {
      void AsyncStorage.getItem(KEY).then((v) => {
        cache = v
        if (alive) {
          set(v)
          setReady(true)
        }
      })
    }
    listeners.add(set)
    return () => {
      alive = false
      listeners.delete(set)
    }
  }, [])
  return { currency, ready }
}

export function money(amount: number, code: string): string {
  try {
    return amount.toLocaleString('en-US', { style: 'currency', currency: code.toUpperCase(), maximumFractionDigits: 2 })
  } catch {
    return `${amount.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${code.toUpperCase()}`
  }
}
