import { StyleSheet, Pressable, useWindowDimensions } from 'react-native'
import React from 'react'
import AddOptionModal from './AddOptionModal'
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
  withTiming,
} from 'react-native-reanimated'

import AddTabIcon from 'assets/images/svg/AddTabIcon.svg'
import { Colors } from 'src/utils/constants'
import { ctaHaptic } from 'src/utils/helpers/hapticFeedbackHelper'
import GuideTarget from 'src/components/guide/GuideTarget'
import { GUIDE_FACTS, GUIDE_TARGETS } from 'src/guide/guides'
import { useGuideSignal } from 'src/guide/guideStore'
import { TabBarGeometry } from './tabBarGeometry'

interface Props {
  geometry: TabBarGeometry
  open: boolean
  setOpen: (next: boolean) => void
}

/**
 * The floating "+" button and the menu it opens.
 *
 * It no longer draws any part of the bar. The bite it sits in belongs to
 * `TabBarBackground`, and both read the same geometry, so the ring of map
 * around the button is even on every screen instead of only on the one it was
 * tuned for.
 */
const AddBottomTabIcon = (props: Props) => {
  const { geometry, open, setOpen } = props
  const { height: windowHeight } = useWindowDimensions()
  // Four walkthroughs open with this button: "tap +" while it is shut, then
  // "choose a row" while it is open. Closing it brings the first step back.
  useGuideSignal(GUIDE_FACTS.ADD_MENU_OPEN, open)

  const rotation = useDerivedValue(() => {
    return withTiming(open ? '135deg' : '0deg')
  }, [open])

  const rotationStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: rotation.value }],
  }))

  const onAddPress = () => {
    ctaHaptic()
    setOpen(!open)
  }

  return (
    <>
      {open && (
        <Pressable
          onPress={() => {
            setOpen(false)
          }}
          style={[
            styles.backdrop,
            { top: -windowHeight, height: windowHeight + geometry.containerHeight },
          ]}
        />
      )}
      <GuideTarget
        id={GUIDE_TARGETS.ADD_BUTTON}
        style={[
          styles.addIconContainer,
          {
            left: geometry.fabLeft,
            top: geometry.fabTop,
            width: geometry.fabDiameter,
            height: geometry.fabDiameter,
            borderRadius: geometry.fabRadius,
          },
        ]}>
        <Pressable style={styles.addIconFill} onPress={onAddPress}>
          <Animated.View style={rotationStyle}>
            {/* Sized off the button rather than left at the asset's own
                30dp, so the glyph keeps the same weight inside the circle
                when the circle scales. */}
            <AddTabIcon
              width={geometry.fabGlyphSize}
              height={geometry.fabGlyphSize}
            />
          </Animated.View>
          <AddOptionModal setVisible={setOpen} visible={open} />
        </Pressable>
      </GuideTarget>
    </>
  )
}

export default AddBottomTabIcon

const styles = StyleSheet.create({
  addIconContainer: {
    position: 'absolute',
    backgroundColor: Colors.WHITE,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: Colors.GRAY_DARK,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 4,
    zIndex: 10,
  },
  addIconFill: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  backdrop: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 1,
  },
})
