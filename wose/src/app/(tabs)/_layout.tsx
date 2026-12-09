import { Tabs } from 'expo-router'
import { TabBar } from '../../components/TabBar'
import { colors } from '../../theme'

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="market" />
      <Tabs.Screen name="earn" />
      <Tabs.Screen name="wallet" />
    </Tabs>
  )
}
