import { Tabs } from 'expo-router'

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: '#f2e6d3' },
        headerTintColor: '#3a2a20',
        sceneStyle: { backgroundColor: '#f2e6d3' },
        tabBarStyle: { backgroundColor: '#faf4ea', borderTopColor: '#e6d3b6' },
        tabBarActiveTintColor: '#c4572f',
        tabBarInactiveTintColor: '#7a6454',
        tabBarLabelStyle: { fontSize: 13, fontWeight: '600' },
        tabBarIconStyle: { display: 'none' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Scan' }} />
      <Tabs.Screen name="portfolio" options={{ title: 'Portfolio' }} />
    </Tabs>
  )
}
