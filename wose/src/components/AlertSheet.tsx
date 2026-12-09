import { Ionicons } from '@expo/vector-icons'
import * as Haptics from 'expo-haptics'
import { useEffect, useState } from 'react'
import { Keyboard, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { AlertKind, api } from '../lib/api'
import { compact, price } from '../lib/format'
import { getPushToken } from '../lib/notifications'
import { colors, font, radius, type } from '../theme'
import { formatError } from '../utils/format-error'
import { Button, GUTTER, Segmented } from './primitives'

const KIND: Record<AlertKind, { label: string; hint: string; unit: 'usd' | 'pct' }> = {
  price_above: { label: 'Rises to', hint: 'Alert when the price reaches this level.', unit: 'usd' },
  price_below: { label: 'Falls to', hint: 'Alert when the price drops to this level.', unit: 'usd' },
  drop_24h: { label: 'Drops %', hint: 'Alert when it falls this much in 24 hours.', unit: 'pct' },
  liquidity_below: { label: 'Liquidity', hint: 'Alert when pool liquidity falls below this. Often a sign of a rug.', unit: 'usd' },
}

export function AlertSheet({
  visible,
  onClose,
  mint,
  symbol,
  priceUsd,
  liquidityUsd,
}: {
  visible: boolean
  onClose: () => void
  mint: string
  symbol: string
  priceUsd: number | null
  liquidityUsd: number | null
}) {
  const insets = useSafeAreaInsets()
  const [kind, setKind] = useState<AlertKind>('price_above')
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [kb, setKb] = useState(0)

  // Modals ignore the window's soft-input resizing on edge-to-edge Android, so lift the sheet by the keyboard height.
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (e) => setKb(e.endCoordinates.height))
    const hide = Keyboard.addListener('keyboardDidHide', () => setKb(0))
    return () => {
      show.remove()
      hide.remove()
    }
  }, [])

  useEffect(() => {
    if (!visible) return
    setValue('')
    setError(null)
    setSaved(false)
  }, [visible, kind])

  const n = Number(value)
  const valid = value.trim() !== '' && Number.isFinite(n) && n > 0 && (kind !== 'drop_24h' || n < 100)
  const current = kind === 'liquidity_below' ? liquidityUsd : kind === 'drop_24h' ? null : priceUsd

  async function save() {
    setBusy(true)
    setError(null)
    try {
      const pushToken = await getPushToken()
      await api.createAlert({ pushToken, mint, symbol, kind, value: n })
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      setSaved(true)
    } catch (e) {
      setError(formatError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={[styles.sheet, { bottom: kb, paddingBottom: (kb > 0 ? 0 : insets.bottom) + 16 }]}>
        <View style={styles.grabber} />
        <View style={styles.header}>
          <Text style={styles.title}>Alert for {symbol}</Text>
          <Pressable onPress={onClose} hitSlop={12} style={styles.close}>
            <Ionicons name="close" size={18} color={colors.inkSoft} />
          </Pressable>
        </View>

        {saved ? (
          <View style={styles.done}>
            <Ionicons name="notifications" size={44} color={colors.accent} />
            <Text style={styles.doneTitle}>Alert set</Text>
            <Text style={styles.doneText}>Wose checks every 2 minutes and notifies you once when it triggers.</Text>
            <Button title="Done" style={{ alignSelf: 'stretch', marginTop: 20 }} onPress={onClose} />
          </View>
        ) : (
          <>
            <Segmented
              value={kind}
              onChange={setKind}
              options={(Object.keys(KIND) as AlertKind[]).map((k) => ({ key: k, label: KIND[k].label }))}
            />
            <Text style={styles.hint}>{KIND[kind].hint}</Text>
            <View style={styles.field}>
              {KIND[kind].unit === 'usd' ? <Text style={styles.affix}>$</Text> : null}
              <TextInput
                value={value}
                onChangeText={setValue}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={colors.inkFaint}
                style={styles.input}
                autoFocus
              />
              {KIND[kind].unit === 'pct' ? <Text style={styles.affix}>%</Text> : null}
            </View>
            {current !== null ? (
              <Text style={styles.current}>
                Now {kind === 'liquidity_below' ? compact(current) : price(current)}
              </Text>
            ) : null}
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Button title="Set alert" icon="notifications-outline" busy={busy} disabled={!valid} onPress={() => void save()} style={{ marginTop: 16 }} />
          </>
        )}
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: colors.scrim, opacity: 0.4 },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: GUTTER, paddingTop: 8 },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: colors.fillStrong, marginBottom: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  title: { ...type.title3, color: colors.ink },
  close: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.fill, alignItems: 'center', justifyContent: 'center' },
  hint: { ...type.footnote, color: colors.inkSoft, marginTop: 12 },
  field: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: 16, marginTop: 12, height: 64 },
  affix: { fontSize: 28, fontFamily: font.display, color: colors.inkFaint },
  input: { flex: 1, fontSize: 32, fontFamily: font.display, color: colors.ink, paddingVertical: 0, paddingHorizontal: 4 },
  current: { ...type.footnote, color: colors.inkSoft, marginTop: 8, marginLeft: 4 },
  error: { ...type.footnote, color: colors.down, marginTop: 10 },
  done: { alignItems: 'center', paddingVertical: 16 },
  doneTitle: { ...type.title2, color: colors.ink, marginTop: 10 },
  doneText: { ...type.subhead, color: colors.inkSoft, textAlign: 'center', marginTop: 4 },
})
