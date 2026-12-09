import { useRouter } from 'expo-router'
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { colors, font, radius, type } from '../theme'
import { Button, GUTTER } from './primitives'

// Bottom sheet that starts the Buy or Sell flow.
export function RampSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const go = (mode: 'buy' | 'sell') => {
    onClose()
    router.push({ pathname: '/ramp', params: { mode } })
  }
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.scrim} onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 20 }]}>
        <View style={styles.grabber} />
        <Text style={styles.title}>Buy or sell crypto</Text>
        <Text style={styles.sub}>Pay or get paid in your local money.</Text>
        <View style={styles.row}>
          <Button title="BUY" icon="arrow-down" style={{ flex: 1 }} onPress={() => go('buy')} />
          <Button title="SELL" icon="arrow-up" kind="tinted" style={{ flex: 1 }} onPress={() => go('sell')} />
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: colors.scrim, opacity: 0.4 },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingHorizontal: GUTTER, paddingTop: 10 },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.fillStrong, marginBottom: 16 },
  title: { ...type.title2, color: colors.ink },
  sub: { ...type.subhead, color: colors.inkSoft, marginTop: 4, fontFamily: font.regular },
  row: { flexDirection: 'row', gap: 10, marginTop: 20 },
})
