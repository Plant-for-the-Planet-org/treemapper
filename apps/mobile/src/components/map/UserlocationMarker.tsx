import { Dimensions, StyleSheet, TouchableOpacity } from 'react-native'
import React, { useEffect } from 'react'
import UserLocationIcon from 'assets/images/svg/UserLocationIcon.svg'
import useLocationPermission from 'src/hooks/useLocationPermission'
import { SCALE_20 } from 'src/utils/constants/spacing'
import { Colors } from 'src/utils/constants'


interface Props {
  stopAutoFocus?: boolean
  low?: boolean
  high?: boolean
  // Fires on every press, next to the fix request. A screen that has stopped
  // reacting to every GPS tick needs this to tell a deliberate re-centre from
  // the ~1 Hz fixes the shared watch delivers anyway: the dispatched fix looks
  // identical in both cases.
  onLocate?: () => void
  // The map is following the user. Shown on the button so the person can see
  // that a pan has turned it off and one press turns it back on.
  active?: boolean
}
const windowWidth = Dimensions.get('window').width;

const UserlocationMarker = (props: Props) => {
  const { stopAutoFocus, low, high, onLocate, active } = props
  // This marker is rendered on every screen that captures or shows a position,
  // so holding the shared watch here keeps the fix converging (and the accuracy
  // readout live) exactly where it matters, without tracking in the background.
  const { userCurrentLocation } = useLocationPermission({ track: true })


  useEffect(() => {
    if (!stopAutoFocus) {
      userCurrentLocation()
    }
  }, [stopAutoFocus])

  const handlePress = () => {
    onLocate?.()
    userCurrentLocation()
  }

  const isHigh = high ? windowWidth / 2.2 : windowWidth / 2.8
  return (
    <TouchableOpacity
      style={[styles.container, active && styles.active, { bottom: low ? windowWidth / 2.4 : isHigh }]}
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}>
      <UserLocationIcon width={SCALE_20} height={SCALE_20} onPress={handlePress} />
    </TouchableOpacity>
  )
}

export default UserlocationMarker

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    zIndex: 1,
    right: '9%',
    bottom: windowWidth / 2.4,
    width: 40,
    height: 40,
    borderRadius: 50,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.WHITE,

  },
  active: {
    backgroundColor: '#E5F2ED',
    borderWidth: 2,
    borderColor: Colors.NEW_PRIMARY,
  },
})
