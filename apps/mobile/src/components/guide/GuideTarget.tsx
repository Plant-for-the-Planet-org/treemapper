import React, { useEffect } from 'react'
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native'
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'

import { useGuideState } from 'src/guide/guideStore'
import { Colors } from 'src/utils/constants'

interface Props {
  id: string
  style?: StyleProp<ViewStyle>
  children: React.ReactNode
}

/**
 * Marks a control a walkthrough step can point at. Renders a plain `View`
 * with the given style, so wrapping a control does not change its layout.
 *
 * While the current step names this id, a pulsing ring is drawn around the
 * children. The ring is a child of this view, not an overlay over the app:
 * nothing is measured, nothing is portalled, and it never takes a touch, so
 * the control under it works exactly as it does outside a walkthrough.
 */
const GuideTarget = ({ id, style, children }: Props) => {
  const active = useGuideState(
    s => s.view.kind === 'step' && s.view.step.target === id,
  )
  return (
    <View style={style}>
      {children}
      {active ? <PulseRing /> : null}
    </View>
  )
}

const PulseRing = () => {
  const pulse = useSharedValue(0)

  useEffect(() => {
    pulse.value = withRepeat(withTiming(1, { duration: 900 }), -1, true)
    return () => cancelAnimation(pulse)
  }, [pulse])

  const animatedStyle = useAnimatedStyle(() => ({
    // Never fades out fully: the ring is how the user finds the control.
    opacity: 0.4 + pulse.value * 0.6,
  }))

  return <Animated.View style={[styles.ring, animatedStyle]} />
}

export default GuideTarget

const styles = StyleSheet.create({
  ring: {
    position: 'absolute',
    top: -4,
    left: -4,
    right: -4,
    bottom: -4,
    borderWidth: 3,
    borderColor: Colors.NEW_PRIMARY,
    borderRadius: 12,
    pointerEvents: 'none',
  },
})
