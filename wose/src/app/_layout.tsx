import '../global.css'
import { Stack } from 'expo-router'
import { AppIdentity, createSolanaMainnet, MobileWalletProvider } from '@wallet-ui/react-native-kit'

const rpcUrl = process.env.EXPO_PUBLIC_SOLANA_RPC_URL
if (!rpcUrl) {
  throw new Error('EXPO_PUBLIC_SOLANA_RPC_URL is not set. Copy .env.example to .env and set it.')
}

const cluster = createSolanaMainnet({ url: rpcUrl, label: 'Solana Mainnet' })
const identity: AppIdentity = { name: 'Wose' }

export default function Layout() {
  return (
    <MobileWalletProvider cluster={cluster} identity={identity}>
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: '#f2e6d3' },
          headerTintColor: '#3a2a20',
          contentStyle: { backgroundColor: '#f2e6d3' },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="token/[mint]" options={{ title: 'Token check' }} />
      </Stack>
    </MobileWalletProvider>
  )
}
