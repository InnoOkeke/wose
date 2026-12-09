// index.js
import './polyfill'
import { registerWidgetTaskHandler } from 'react-native-android-widget'
import { widgetTaskHandler } from './src/widget/data'
import 'expo-router/entry'

registerWidgetTaskHandler(widgetTaskHandler)
