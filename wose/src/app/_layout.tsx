import '../global.css'
import {
  BricolageGrotesque_600SemiBold,
  BricolageGrotesque_700Bold,
  BricolageGrotesque_800ExtraBold,
} from '@expo-google-fonts/bricolage-grotesque'
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans'
import { AppIdentity, createSolanaMainnet, MobileWalletProvider, useMobileWallet } from '@wallet-ui/react-native-kit'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { updateWidget, WIDGET_WALLET_KEY } from '../widget/data'
import { useFonts } from 'expo-font'
import * as Notifications from 'expo-notifications'
import { Stack, useRouter } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import * as SystemUI from 'expo-system-ui'
import { useEffect, useRef } from 'react'
import { Text } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import '../lib/notifications'
import { colors, isDark } from '../theme'

void SplashScreen.preventAutoHideAsync()

const rpcUrl = process.env.EXPO_PUBLIC_SOLANA_RPC_URL
if (!rpcUrl) {
  throw new Error('EXPO_PUBLIC_SOLANA_RPC_URL is not set. Copy .env.example to .env and set it.')
}

const cluster = createSolanaMainnet({ url: rpcUrl, label: 'Solana Mainnet' })
const identity: AppIdentity = { name: 'Wose' }

export default function Layout() {
  const [loaded, error] = useFonts({
    BricolageGrotesque_600SemiBold,
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  })

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.bg)
  }, [])

  // Tapping an alert notification (or its Buy / Sell / Check safety action) opens that token.
  const router = useRouter()
  const last = Notifications.useLastNotificationResponse()
  const handledNotif = useRef<string | null>(null)
  useEffect(() => {
    if (!loaded || !last) return
    const id = `${last.notification.request.identifier}:${last.actionIdentifier}`
    if (handledNotif.current === id) return
    const data = last.notification.request.content.data as { mint?: unknown; kind?: unknown } | undefined
    const mint = data?.mint
    if (typeof mint !== 'string') return
    handledNotif.current = id

    const params: { mint: string; tab?: string; action?: string } = { mint }
    if (last.actionIdentifier === 'buy' || last.actionIdentifier === 'sell') {
      params.action = last.actionIdentifier
    } else if (last.actionIdentifier === 'safety') {
      params.tab = 'safety'
    } else if (data?.kind === 'liquidity_below') {
      params.tab = 'safety'
    } else if (data?.kind === 'price_above' || data?.kind === 'price_below') {
      params.action = 'buy'
    }
    router.push({ pathname: '/token/[mint]', params })
  }, [last, loaded, router])

  useEffect(() => {
    if (loaded || error) void SplashScreen.hideAsync()
  }, [loaded, error])

  // Fonts are bundled with the app, so a load error means a broken build. Show it rather than hide it.
  if (error) return <Text style={{ margin: 40 }}>Fonts failed to load: {error.message}</Text>
  if (!loaded) return null

  return (
    <SafeAreaProvider>
      <MobileWalletProvider cluster={cluster} identity={identity}>
        <WidgetSync />
        <StatusBar style={isDark ? "light" : "dark"} />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'slide_from_right' }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="token/[mint]" />
          <Stack.Screen name="stock/[id]" />
          <Stack.Screen name="profile" />
          <Stack.Screen name="health" />
          <Stack.Screen name="sweep" />
          <Stack.Screen name="alerts" />
          <Stack.Screen name="pay" />
          <Stack.Screen name="receive" />
        <Stack.Screen name="watchlist" />
        <Stack.Screen name="earn/[id]" />
        <Stack.Screen name="ramp/index" />
        <Stack.Screen name="ramp/[provider]" />
          <Stack.Screen name="sectors" />
          <Stack.Screen name="sector/[id]" />
      <Stack.Screen name="news" />
      <Stack.Screen name="blink" />
          <Stack.Screen name="search" options={{ animation: 'fade_from_bottom' }} />
          <Stack.Screen name="scan" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        </Stack>
      </MobileWalletProvider>
    </SafeAreaProvider>
  )
}

// Keeps the home-screen widget pointed at the connected wallet.
function WidgetSync() {
  const { account } = useMobileWallet()
  const address = account?.address ?? null
  useEffect(() => {
    void (address ? AsyncStorage.setItem(WIDGET_WALLET_KEY, address) : AsyncStorage.removeItem(WIDGET_WALLET_KEY)).then(updateWidget)
  }, [address])
  return null
}
