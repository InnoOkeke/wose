import * as Haptics from 'expo-haptics'
import { useMemo, useRef, useState } from 'react'
import { LayoutChangeEvent, PanResponder, StyleSheet, Text, View } from 'react-native'
import Svg, { Circle, Line, Path } from 'react-native-svg'
import type { ChartPoint } from '../lib/api'
import { price } from '../lib/format'
import { colors, font, W } from '../theme'

function buildPath(values: number[], w: number, h: number, pad = 4) {
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const step = values.length > 1 ? w / (values.length - 1) : 0
  const pts = values.map((v, i) => [i * step, pad + (h - pad * 2) * (1 - (v - min) / span)] as const)
  // Smooth the line with a simple cubic curve through midpoints.
  let d = `M${pts[0][0]},${pts[0][1]}`
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1]
    const [x1, y1] = pts[i]
    const cx = (x0 + x1) / 2
    d += ` C${cx},${y0} ${cx},${y1} ${x1},${y1}`
  }
  return { d, pts, min, max }
}

export function Sparkline({ values, width = 72, height = 30 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return <View style={{ width, height }} />
  const up = values[values.length - 1] >= values[0]
  const stroke = up ? colors.up : colors.down
  const { d } = buildPath(values, width, height, 3)
  return (
    <Svg width={width} height={height}>
      <Path d={d} stroke={stroke} strokeWidth={1.6} fill="none" strokeLinecap="round" />
    </Svg>
  )
}

function timeLabel(t: number, spanMs: number) {
  const d = new Date(t)
  if (spanMs <= 2 * 86400000) return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  if (spanMs <= 40 * 86400000)
    return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric' })
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

// Interactive price chart. Drag a finger across to read the price at any point.
export function PriceChart({
  points,
  height = 220,
  onScrub,
}: {
  points: ChartPoint[]
  height?: number
  onScrub?: (p: ChartPoint | null) => void
}) {
  const [width, setWidth] = useState(0)
  const [idx, setIdx] = useState<number | null>(null)
  const last = useRef<number | null>(null)

  const values = useMemo(() => points.map((p) => p.c), [points])
  const geo = useMemo(() => (width && values.length > 1 ? buildPath(values, width, height, 16) : null), [values, width, height])
  const up = values.length > 1 && values[values.length - 1] >= values[0]
  const stroke = up ? colors.up : colors.down

  const pick = (x: number) => {
    if (!geo) return
    const i = Math.max(0, Math.min(points.length - 1, Math.round((x / width) * (points.length - 1))))
    if (i !== last.current) {
      last.current = i
      setIdx(i)
      onScrub?.(points[i])
      void Haptics.selectionAsync()
    }
  }
  const end = () => {
    last.current = null
    setIdx(null)
    onScrub?.(null)
  }

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => pick(e.nativeEvent.locationX),
      onPanResponderMove: (e) => pick(e.nativeEvent.locationX),
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    }),
  )
  // Keep handlers pointed at the latest geometry.
  pan.current = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => pick(e.nativeEvent.locationX),
        onPanResponderMove: (e) => pick(e.nativeEvent.locationX),
        onPanResponderRelease: end,
        onPanResponderTerminate: end,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [geo, points, width],
  )

  const span = points.length > 1 ? points[points.length - 1].t - points[0].t : 0
  const sel = idx !== null && geo ? geo.pts[idx] : null

  return (
    <View onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)} style={{ height }} {...pan.current.panHandlers}>
      {geo ? (
        <>
          <Svg width={width} height={height}>
            <Path d={geo.d} stroke={stroke} strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
            {sel ? (
              <>
                <Line x1={sel[0]} y1={0} x2={sel[0]} y2={height} stroke={colors.inkFaint} strokeWidth={1} strokeDasharray="4,4" />
                <Circle cx={sel[0]} cy={sel[1]} r={9} fill={stroke} opacity={0.2} />
                <Circle cx={sel[0]} cy={sel[1]} r={4.5} fill={stroke} stroke={colors.surface} strokeWidth={2} />
              </>
            ) : (
              <Circle
                cx={geo.pts[geo.pts.length - 1][0] - 1}
                cy={geo.pts[geo.pts.length - 1][1]}
                r={4}
                fill={stroke}
                stroke={colors.surface}
                strokeWidth={2}
              />
            )}
          </Svg>
          <Text style={[styles.axis, { top: 0 }]}>{price(geo.max)}</Text>
          <Text style={[styles.axis, { bottom: 0 }]}>{price(geo.min)}</Text>
          {idx !== null ? (
            <View style={[styles.tip, { left: Math.min(Math.max((sel?.[0] ?? 0) - 60, 0), width - 120) }]}>
              <Text style={styles.tipText}>{timeLabel(points[idx].t, span)}</Text>
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  axis: { position: 'absolute', right: 0, fontSize: 10, color: colors.inkFaint, fontFamily: W['600'] },
  tip: {
    position: 'absolute',
    top: -4,
    width: 120,
    alignItems: 'center',
  },
  tipText: {
    fontSize: 11,
    fontFamily: W['700'],
    color: colors.inkSoft,
    backgroundColor: colors.surface,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    overflow: 'hidden',
  },
})
