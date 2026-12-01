import React from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, ViewStyle } from 'react-native'
import { Colors, Typography } from 'src/utils/constants'

interface Props {
  label: string
  onPress: () => void
  loading?: boolean
  disabled?: boolean
  style?: ViewStyle
}

/**
 * A fixed-height primary button for the patrol screens. The shared
 * CustomButton is built for full-height bottom bars (height: 100% plus a fade
 * background), so inside a card it stretches to fill all free space.
 */
const PatrolButton = ({ label, onPress, loading, disabled, style }: Props) => (
  <Pressable
    onPress={onPress}
    disabled={disabled || loading}
    style={({ pressed }) => [styles.button, (disabled || loading) && styles.disabled, pressed && styles.pressed, style]}>
    {loading ? <ActivityIndicator color={Colors.WHITE} /> : <Text style={styles.label}>{label}</Text>}
  </Pressable>
)

export default PatrolButton

const styles = StyleSheet.create({
  button: {
    height: 50,
    borderRadius: 10,
    backgroundColor: Colors.NEW_PRIMARY,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  disabled: { opacity: 0.7 },
  pressed: { opacity: 0.85 },
  label: { fontFamily: Typography.FONT_FAMILY_BOLD, fontSize: Typography.FONT_SIZE_16, color: Colors.WHITE },
})
