import { CameraView, useCameraPermissions } from 'expo-camera'
import { useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import { ScrollView, Text, TextInput, View } from 'react-native'
import { Button, ErrorText } from '../../components/ui'
import { extractAddress } from '../../lib/address'

export default function Scan() {
  const router = useRouter()
  const [permission, requestPermission] = useCameraPermissions()
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const handled = useRef(false)

  function open(raw: string) {
    const mint = extractAddress(raw)
    if (!mint) {
      setError('No Solana token address found in that text.')
      return
    }
    setError(null)
    router.push({ pathname: '/token/[mint]', params: { mint } })
  }

  function onScanned(data: string) {
    if (handled.current) return
    handled.current = true
    open(data)
    // Allow scanning again after returning to this screen.
    setTimeout(() => {
      handled.current = false
    }, 2000)
  }

  return (
    <ScrollView contentContainerClassName="p-4" keyboardShouldPersistTaps="handled">
      <Text className="text-ink text-2xl font-extrabold mb-1">Check before you buy</Text>
      <Text className="text-ink-soft mb-4">Scan a token QR code or paste a token address.</Text>

      <View className="rounded-2xl overflow-hidden h-80 bg-sand-300 mb-4 items-center justify-center">
        {permission?.granted ? (
          <CameraView
            style={{ width: '100%', height: '100%' }}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={(r) => onScanned(r.data)}
          />
        ) : (
          <View className="p-6 items-center">
            <Text className="text-ink text-center mb-4">
              {permission === null ? 'Checking camera access...' : 'Camera access is needed to scan token QR codes.'}
            </Text>
            {permission?.canAskAgain === false ? (
              <Text className="text-ink-soft text-center">Enable the camera for Wose in system settings.</Text>
            ) : (
              <Button title="Allow camera" onPress={() => void requestPermission()} />
            )}
          </View>
        )}
      </View>

      <Text className="text-ink font-semibold mb-2">Or paste an address</Text>
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder="Token mint address"
        placeholderTextColor="#7a6454"
        autoCapitalize="none"
        autoCorrect={false}
        className="bg-sand-50 border border-sand-200 rounded-xl px-4 py-3 text-ink mb-3"
      />
      <Button title="Check token" onPress={() => open(text)} disabled={!text.trim()} />
      <ErrorText message={error} />
    </ScrollView>
  )
}
