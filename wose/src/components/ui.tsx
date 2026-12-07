import { ReactNode } from 'react'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import type { Level } from '../lib/api'

export const LEVEL_STYLE: Record<Level, { label: string; bg: string; text: string }> = {
  ok: { label: 'Looks OK', bg: 'bg-emerald-100', text: 'text-emerald-800' },
  warn: { label: 'Caution', bg: 'bg-amber-100', text: 'text-amber-800' },
  danger: { label: 'High risk', bg: 'bg-red-100', text: 'text-red-800' },
  unknown: { label: 'Unknown', bg: 'bg-sand-200', text: 'text-ink-soft' },
}

export function Card({ children }: { children: ReactNode }) {
  return <View className="bg-sand-50 rounded-2xl p-4 mb-3 border border-sand-200">{children}</View>
}

export function Badge({ level, text }: { level: Level; text?: string }) {
  const s = LEVEL_STYLE[level]
  return (
    <View className={`${s.bg} px-3 py-1 rounded-full self-start`}>
      <Text className={`${s.text} font-semibold text-xs`}>{text ?? s.label}</Text>
    </View>
  )
}

export function Button({
  title,
  onPress,
  busy,
  disabled,
  variant = 'primary',
}: {
  title: string
  onPress: () => void
  busy?: boolean
  disabled?: boolean
  variant?: 'primary' | 'secondary'
}) {
  const off = busy || disabled
  const base = variant === 'primary' ? 'bg-clay-500 active:bg-clay-600' : 'bg-sand-300 active:bg-sand-200'
  const textColor = variant === 'primary' ? 'text-sand-50' : 'text-ink'
  return (
    <Pressable disabled={off} onPress={onPress} className={`${base} px-6 py-4 rounded-2xl items-center ${off ? 'opacity-50' : ''}`}>
      {busy ? <ActivityIndicator color={variant === 'primary' ? '#faf4ea' : '#3a2a20'} /> : <Text className={`${textColor} font-bold text-base`}>{title}</Text>}
    </Pressable>
  )
}

export function ErrorText({ message }: { message: string | null }) {
  return message ? <Text className="text-clay-700 mt-3">{message}</Text> : null
}

export function Attribution() {
  return <Text className="text-ink-soft text-xs text-center mt-2 mb-6">Data provided by CoinGecko</Text>
}

export function usd(value: string | number | null | undefined): string {
  const n = Number(value)
  if (value === null || value === undefined || !Number.isFinite(n)) return 'n/a'
  if (n !== 0 && Math.abs(n) < 0.01) return `$${n.toPrecision(3)}`
  return n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 })
}
