import { StyleSheet } from 'react-native'
import React from 'react'
import { LinearGradient } from 'expo-linear-gradient'

// Decoration only, so it must never take a touch. It is twice the button's
// height and centred on it, so it reaches about 40 points above the button.
// It sits inside CustomButton's TouchableOpacity, and a child outside its
// parent's box still receives touches, so without `pointerEvents="none"` a tap
// on anything just above a button pressed the button. That is how the map
// screen's "Average" chip pressed "Select location & Continue".
const FadeBackground = () => {
  return (
    <LinearGradient
      pointerEvents="none"
      colors={['rgba(254, 254, 250,0)', 'rgba(254, 254, 250,1)']}
      style={styles.container}
      start={{ x: 0, y: 0 }}
      end={{ x: 0, y: 1 }}
    />
  )
}

export default FadeBackground

const styles = StyleSheet.create({
  container: {
    height: '200%',
    width: '100%',
    position: 'absolute',
    zIndex: -1,
    opacity:0.3
  },
})
