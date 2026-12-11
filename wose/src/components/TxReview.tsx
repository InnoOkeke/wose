import { Ionicons } from '@expo/vector-icons'
import { getTransactionDecoder, getTransactionEncoder } from '@solana/kit'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Haptics from 'expo-haptics'
import * as WebBrowser from 'expo-web-browser'
import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { fromByteArray, toByteArray } from 'react-native-quick-base64'
import { api, BlinkTx, TokenInfo } from '../lib/api'
import { SOL_MINT } from '../lib/config'
import { amount, shortAddress } from '../lib/format'
import { useAsync } from '../lib/hooks'
import { colors, radius, type, W } from '../theme'
import { formatError } from '../utils/format-error'
import { FindingList, GateBanner, HoldButton } from './guard'
import { Button, TokenLogo } from './primitives'

export type TxReview = Extract<BlinkTx, { kind: 'transaction' }>

// Shows what a reviewed transaction would change, then signs it with the wallet and sends it.
export function TxReviewPanel({ review, onCancel, onDone }: { review: TxReview; onCancel: () => void; onDone?: () => void }) {
  const { signTransaction } = useMobileWallet()
  const [phase, setPhase] = useState<'review' | 'signing' | 'sending' | 'done'>('review')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ signature: string; status: string } | null>(null)
  const mints = review.simulation.changes.map((c) => c.mint)
  const tokens = useAsync(() => api.tokens(mints).then((r) => new Map<string, TokenInfo>(r.tokens.map((t) => [t.address, t]))), [mints.join(',')], mints.length > 0)

  async function confirm() {
    setError(null)
    try {
      setPhase('signing')
      const tx = getTransactionDecoder().decode(toByteArray(review.transaction))
      const signed = await signTransaction(tx)
      setPhase('sending')
      const res = await api.sendSigned(fromByteArray(new Uint8Array(getTransactionEncoder().encode(signed))))
      if (res.status === 'failed') throw new Error(`Transaction failed on Solana: ${res.error}`)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      setDone({ signature: res.signature, status: res.status })
      setPhase('done')
      onDone?.()
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
      setError(formatError(e))
      setPhase('review')
    }
  }

  if (phase === 'done' && done) {
    return (
      <View style={styles.done}>
        <Ionicons name="checkmark-circle" size={44} color={colors.up} />
        <Text style={styles.doneTitle}>{done.status === 'confirmed' ? 'Confirmed on Solana' : 'Sent. Waiting for confirmation'}</Text>
        <Button title="View on Solscan" kind="tinted" icon="open-outline" onPress={() => void WebBrowser.openBrowserAsync(`https://solscan.io/tx/${done.signature}`)} style={{ alignSelf: 'stretch', marginTop: 14 }} />
        <Button title="Done" kind="plain" onPress={onCancel} style={{ alignSelf: 'stretch' }} />
      </View>
    )
  }

  const busy = phase === 'signing' || phase === 'sending'
  return (
    <View style={{ gap: 12 }}>
      <GateBanner gate={review.gate} />
      {review.simulation.ok ? (
        <View style={styles.box}>
          <Text style={styles.boxLabel}>What changes in your wallet</Text>
          {review.simulation.changes.length ? (
            review.simulation.changes
              .slice()
              .sort((x, y) => x.change - y.change)
              .map((c) => {
                const t = tokens.data?.get(c.mint)
                return (
                  <View key={c.mint} style={styles.changeRow}>
                    <TokenLogo uri={t?.imageUrl} size={22} />
                    <Text style={styles.changeSym}>{c.mint === SOL_MINT ? 'SOL' : (t?.symbol ?? shortAddress(c.mint))}</Text>
                    <Text style={[styles.changeAmt, { color: c.change >= 0 ? colors.up : colors.down }]}>
                      {c.change >= 0 ? '+' : '−'}
                      {amount(Math.abs(c.change))}
                    </Text>
                  </View>
                )
              })
          ) : (
            <Text style={styles.boxNote}>No balance changes.</Text>
          )}
          <Text style={styles.boxNote}>
            From Solana simulating this exact transaction. Built by {review.host}, touches {review.programs.length} program{review.programs.length === 1 ? '' : 's'}.
          </Text>
        </View>
      ) : null}
      <View style={[styles.box, { padding: 0, paddingVertical: 4 }]}>
        <FindingList findings={review.findings} />
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {review.gate === 'block' ? (
        <Button title="Blocked for your safety" icon="hand-left" disabled onPress={() => undefined} />
      ) : review.gate === 'danger' && !busy ? (
        <HoldButton title="Hold to sign anyway" onConfirm={() => void confirm()} />
      ) : (
        <Button title={phase === 'signing' ? 'Approve in your wallet…' : phase === 'sending' ? 'Confirming on Solana…' : 'Sign and send'} busy={busy} onPress={() => void confirm()} />
      )}
      {!busy ? <Button title="Cancel" kind="plain" onPress={onCancel} /> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  error: { ...type.footnote, color: colors.down },
  box: { borderRadius: radius.lg, backgroundColor: colors.bg, padding: 12, gap: 8 },
  boxLabel: { ...type.footnote, color: colors.inkSoft, fontFamily: W['600'] },
  boxNote: { ...type.caption, color: colors.inkSoft },
  changeRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  changeSym: { ...type.subhead, color: colors.ink, flex: 1 },
  changeAmt: { ...type.subhead, fontFamily: W['600'], fontVariant: ['tabular-nums'] },
  done: { alignItems: 'center', paddingVertical: 12 },
  doneTitle: { ...type.title3, color: colors.ink, marginTop: 8 },
})
