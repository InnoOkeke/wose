import AsyncStorage from '@react-native-async-storage/async-storage'
import { useEffect, useState } from 'react'

// User-provided profile. Stored only on this device. Empty until the user sets it.
export interface Profile {
  name: string | null
  avatarUri: string | null
}

const KEY = 'wose.profile.v1'
const EMPTY: Profile = { name: null, avatarUri: null }

let cache: Profile | null = null
const listeners = new Set<(p: Profile) => void>()

async function read(): Promise<Profile> {
  if (cache) return cache
  const raw = await AsyncStorage.getItem(KEY)
  cache = raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<Profile>) } : EMPTY
  return cache
}

export async function saveProfile(p: Profile) {
  const clean: Profile = { name: p.name?.trim() || null, avatarUri: p.avatarUri || null }
  cache = clean
  await AsyncStorage.setItem(KEY, JSON.stringify(clean))
  listeners.forEach((l) => l(clean))
}

export function useProfile(): { profile: Profile; ready: boolean } {
  const [profile, setProfile] = useState<Profile>(cache ?? EMPTY)
  const [ready, setReady] = useState(cache !== null)
  useEffect(() => {
    let alive = true
    void read().then((p) => {
      if (alive) {
        setProfile(p)
        setReady(true)
      }
    })
    listeners.add(setProfile)
    return () => {
      alive = false
      listeners.delete(setProfile)
    }
  }, [])
  return { profile, ready }
}
