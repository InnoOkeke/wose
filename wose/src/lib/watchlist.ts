import AsyncStorage from '@react-native-async-storage/async-storage'
import { useEffect, useState } from 'react'
import { updateWidget } from '../widget/data'

const KEY = 'wose.watchlist.v1'

let cache: string[] | null = null
const listeners = new Set<(list: string[]) => void>()

async function read(): Promise<string[]> {
  if (cache) return cache
  const raw = await AsyncStorage.getItem(KEY)
  cache = raw ? (JSON.parse(raw) as string[]) : []
  return cache
}

async function write(list: string[]) {
  cache = list
  await AsyncStorage.setItem(KEY, JSON.stringify(list))
  listeners.forEach((l) => l(list))
}

export async function toggleWatch(mint: string): Promise<boolean> {
  const list = await read()
  const has = list.includes(mint)
  await write(has ? list.filter((m) => m !== mint) : [mint, ...list])
  updateWidget()
  return !has
}

export function useWatchlist(): { list: string[]; ready: boolean } {
  const [list, setList] = useState<string[]>(cache ?? [])
  const [ready, setReady] = useState(cache !== null)
  useEffect(() => {
    let alive = true
    void read().then((l) => {
      if (alive) {
        setList(l)
        setReady(true)
      }
    })
    listeners.add(setList)
    return () => {
      alive = false
      listeners.delete(setList)
    }
  }, [])
  return { list, ready }
}
