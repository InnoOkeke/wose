import { Ionicons } from '@expo/vector-icons'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { Animated, AppState, Linking, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, GUTTER, NavBar, Tap } from '../components/primitives'
import { extractAddress } from '../lib/address'
import { isBlinkUrl } from '../lib/blink'
import { listenForLinks, NfcState, nfcStatus, openNfcSettings } from '../lib/nfc'
import { isPayUrl } from '../lib/solanaPay'
import { colors, type } from '../theme'

const FRAME = 250
const CORNER = 28

export default function Scan() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const [permission, requestPermission] = useCameraPermissions()
  const [torch, setTorch] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [nfcState, setNfcState] = useState<NfcState>('unsupported')
  const handled = useRef(false)
  const line = useRef(new Animated.Value(0)).current

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(line, { toValue: 1, duration: 1500, useNativeDriver: true }),
        Animated.timing(line, { toValue: 0, duration: 1500, useNativeDriver: true }),
      ]),
    )
    loop.start()
    return () => loop.stop()
  }, [line])

  // Check NFC state on mount and when returning from system settings.
  useEffect(() => {
    let mounted = true
    const sync = () => {
      void nfcStatus().then((s) => {
        if (mounted) setNfcState(s)
      })
    }
    sync()
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') sync()
    })
    return () => {
      mounted = false
      sub.remove()
    }
  }, [])

  // NFC: holding another phone running Wose Receive or an NFC tag to this phone works like scanning its QR.
  useEffect(() => {
    if (nfcState !== 'ready') return
    let active = true
    let stop: (() => void) | null = null
    void listenForLinks((link) => found(link), setMessage).then((s) => {
      if (active) stop = s
      else s()
    })
    return () => {
      active = false
      stop?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nfcState])

  function found(text: string) {
    if (handled.current) return
    // Blinks and Solana Pay transaction requests open the Action review.
    if (isBlinkUrl(text)) {
      handled.current = true
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      router.replace({ pathname: '/blink', params: { url: text.trim() } })
      return
    }
    if (isPayUrl(text)) {
      handled.current = true
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      router.replace({ pathname: '/pay', params: { url: text } })
      return
    }
    const mint = extractAddress(text)
    if (!mint) {
      setMessage('That QR code has no Solana token address.')
      return
    }
    handled.current = true
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    router.replace({ pathname: '/token/[mint]', params: { mint } })
  }

  async function paste() {
    const text = await Clipboard.getStringAsync()
    if (text) found(text)
    else setMessage('Your clipboard is empty.')
  }

  if (!permission?.granted) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <NavBar top={insets.top} onBack={() => router.back()} />
        <View style={styles.permBody}>
          <View style={styles.permIcon}>
            <Ionicons name="camera-outline" size={34} color={colors.accent} />
          </View>
          <Text style={styles.permTitle}>Scan token QR codes</Text>
          <Text style={styles.permText}>Wose reads token addresses from QR codes with your camera. Nothing is recorded.</Text>
          {permission && !permission.canAskAgain ? (
            <Button title="Open Settings" style={styles.permBtn} onPress={() => void Linking.openSettings()} />
          ) : (
            <Button title="Allow camera" style={styles.permBtn} onPress={() => void requestPermission()} />
          )}
          <Button title="Paste an address instead" kind="plain" style={styles.permBtn} onPress={() => void paste()} />
          {message ? <Text style={styles.permMsg}>{message}</Text> : null}
        </View>
      </View>
    )
  }

  const translateY = line.interpolate({ inputRange: [0, 1], outputRange: [0, FRAME - 2] })

  return (
    <View style={styles.root}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        enableTorch={torch}
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={(r) => found(r.data)}
      />
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <View style={styles.shade} />
        <View style={{ flexDirection: 'row' }}>
          <View style={styles.shade} />
          <View style={styles.frame}>
            {(['tl', 'tr', 'bl', 'br'] as const).map((c) => (
              <View key={c} style={[styles.corner, styles[c]]} />
            ))}
            <Animated.View style={[styles.laser, { transform: [{ translateY }] }]} />
          </View>
          <View style={styles.shade} />
        </View>
        <View style={[styles.shade, { alignItems: 'center', paddingTop: 28, paddingHorizontal: 32 }]}>
          <Text style={styles.hint}>{nfcState === 'unsupported' ? 'Scan a QR code' : 'Scan a QR or tap another phone / NFC tag'}</Text>
          {message ? <Text style={styles.msg}>{message}</Text> : null}
        </View>
      </View>

      <View style={[styles.top, { top: insets.top + 8 }]}>
        <Tap onPress={() => router.back()} style={styles.round} scale={0.9}>
          <Ionicons name="close" size={22} color={colors.white} />
        </Tap>
        <Tap onPress={() => setTorch(!torch)} style={[styles.round, torch && { backgroundColor: colors.white }]} scale={0.9}>
          <Ionicons name={torch ? 'flashlight' : 'flashlight-outline'} size={20} color={torch ? colors.black : colors.white} />
        </Tap>
      </View>

      <View style={[styles.bottom, { bottom: insets.bottom + 28 }]}>
        {nfcState === 'disabled' ? (
          <Tap onPress={() => void openNfcSettings()} style={styles.nfcBtn}>
            <Ionicons name="radio-outline" size={16} color={colors.white} />
            <Text style={styles.nfcBtnText}>NFC is off · Turn on</Text>
          </Tap>
        ) : null}
        <Tap onPress={() => void paste()} style={styles.pasteBtn}>
          <Ionicons name="clipboard-outline" size={18} color={colors.white} />
          <Text style={styles.pasteText}>Paste address</Text>
        </Tap>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.black },
  shade: { flex: 1, backgroundColor: colors.scanShade, opacity: 0.6 },
  frame: { width: FRAME, height: FRAME },
  corner: { position: 'absolute', width: CORNER, height: CORNER, borderColor: colors.white },
  tl: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 16 },
  tr: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 16 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 16 },
  br: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 16 },
  laser: { position: 'absolute', left: 14, right: 14, height: 2, borderRadius: 1, backgroundColor: colors.silver },
  hint: { ...type.headline, color: colors.white },
  msg: { ...type.footnote, color: colors.downSoft, marginTop: 8, textAlign: 'center' },
  top: { position: 'absolute', left: GUTTER, right: GUTTER, flexDirection: 'row', justifyContent: 'space-between' },
  round: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.scanControl, alignItems: 'center', justifyContent: 'center' },
  bottom: { position: 'absolute', left: 0, right: 0, alignItems: 'center', gap: 10 },
  nfcBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.scanShade, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  nfcBtnText: { ...type.footnote, color: colors.white },
  pasteBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.scanControl, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 999 },
  pasteText: { ...type.headline, color: colors.white },
  permBody: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingBottom: 60 },
  permIcon: { width: 76, height: 76, borderRadius: 38, backgroundColor: colors.fill, alignItems: 'center', justifyContent: 'center' },
  permTitle: { ...type.title2, color: colors.ink, marginTop: 16 },
  permText: { ...type.subhead, color: colors.inkSoft, textAlign: 'center', marginTop: 6, lineHeight: 20 },
  permBtn: { alignSelf: 'stretch', marginTop: 12 },
  permMsg: { ...type.footnote, color: colors.down, marginTop: 12 },
})
