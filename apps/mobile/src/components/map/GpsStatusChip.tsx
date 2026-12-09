import { StyleSheet, Text, TouchableOpacity, ViewStyle } from 'react-native'
import React from 'react'
import i18next from 'i18next'
import GpsIcon from 'assets/images/svg/GPSIcon.svg'
import useGpsStatus from 'src/hooks/useGpsStatus'
import { Colors, Typography } from 'src/utils/constants'

interface Props {
  onPress: () => void
  style?: ViewStyle
}

// The GPS tile for full-screen maps that have no header to put it in, such as
// site creation. Same states and colours as GpsAccuracyTile, through the same
// hook, in a smaller floating pill.
const GpsStatusChip = ({ onPress, style }: Props) => {
  const status = useGpsStatus()
  return (
    <TouchableOpacity
      style={[styles.chip, style]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${i18next.t('label.gps_accuracy')}: ${status.label}`}>
      <GpsIcon width={16} height={16} fill={status.color} />
      <Text style={styles.label} numberOfLines={1}>
        {i18next.t('label.gps_status_title')} <Text style={[styles.value, { color: status.color === Colors.LIGHT_AMBER ? Colors.TEXT_COLOR : status.color }]}>{status.label}</Text>
      </Text>
    </TouchableOpacity>
  )
}

export default GpsStatusChip

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: Colors.WHITE,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  label: {
    color: Colors.TEXT_COLOR,
    fontFamily: Typography.FONT_FAMILY_BOLD,
    fontSize: Typography.FONT_SIZE_14,
  },
  value: {
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
  },
})
