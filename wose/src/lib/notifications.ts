import Constants from 'expo-constants'
import * as Device from 'expo-device'
import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'

// Show alerts while the app is open too.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
})

// Register one-tap Buy / Sell / Check safety action buttons on push notifications.
if (Platform.OS !== 'web') {
  void Notifications.setNotificationCategoryAsync('trade_alert', [
    { identifier: 'buy', buttonTitle: 'Buy', options: { opensAppToForeground: true } },
    { identifier: 'sell', buttonTitle: 'Sell', options: { opensAppToForeground: true } },
  ]).catch(() => undefined)
  void Notifications.setNotificationCategoryAsync('safety_alert', [
    { identifier: 'safety', buttonTitle: 'Check safety', options: { opensAppToForeground: true } },
    { identifier: 'sell', buttonTitle: 'Sell', options: { opensAppToForeground: true } },
  ]).catch(() => undefined)
}

let cached: string | null = null

// Asks for permission once and returns this device's Expo push token.
export async function getPushToken(): Promise<string> {
  if (cached) return cached
  if (!Device.isDevice) throw new Error('Push notifications need a real device.')
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('alerts', {
      name: 'Price and safety alerts',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 200, 120, 200],
    })
  }
  const current = await Notifications.getPermissionsAsync()
  const status = current.granted ? 'granted' : (await Notifications.requestPermissionsAsync()).status
  if (status !== 'granted') throw new Error('Notifications are turned off for Wose. Turn them on in system settings to get alerts.')
  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined
  if (!projectId) throw new Error('EAS projectId is missing from app config.')
  const token = await Notifications.getExpoPushTokenAsync({ projectId })
  cached = token.data
  return cached
}
