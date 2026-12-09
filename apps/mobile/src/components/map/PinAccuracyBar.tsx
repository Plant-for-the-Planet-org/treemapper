import { StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native'
import React from 'react'
import i18next from 'i18next'
import { Colors, Typography } from 'src/utils/constants'
import useGpsStatus from 'src/hooks/useGpsStatus'
import { formatAccuracy } from 'src/gps/provenance'
import { GOOD_ACCURACY_M, POOR_ACCURACY_M } from 'src/gps/constants'

export type PinSource = 'gps' | 'average' | 'map' | 'garmin'

interface Props {
  // 'planned': a planned tree's own saved spot, not yet moved.
  source: PinSource | 'planned' | null
  accuracy: number | null
  readings?: number
  onAverage: () => void
  style?: ViewStyle
}

const colorFor = (accuracy: number | null) =>
  accuracy === null
    ? Colors.GRAY_LIGHTEST
    : accuracy < GOOD_ACCURACY_M
      ? Colors.NEW_PRIMARY
      : accuracy < POOR_ACCURACY_M
        ? Colors.LIGHT_AMBER
        : Colors.LIGHT_RED

/**
 * What the confirm button is about to save, said next to it.
 *
 * The header tile shows the GPS right now; this shows the pin. They used to be
 * the same question asked of different readings, which is how a pin dropped on
 * a 60 m first fix was saved under a green "4 m" tile. The Average button sits
 * here because this is where the person decides the point is good enough.
 *
 * Screens that mark a point the moment the button is pressed (boundary and
 * site corners, the plot centre, a plot plant) have no pin. They pass
 * `source="gps"` with the live accuracy, so the bar shows the GPS the next mark
 * and the Average sheet both read from, and averaging commits the point.
 */
const PinAccuracyBar = ({ source, accuracy, readings, onAverage, style }: Props) => {
  const status = useGpsStatus()
  const gpsLive = status.kind !== 'searching' && status.kind !== 'off' && status.kind !== 'waiting'

  let dot = Colors.GRAY_LIGHTEST
  let text: string
  if (source === 'average' && accuracy !== null) {
    dot = colorFor(accuracy)
    text = i18next.t('label.gps_pin_averaged', { accuracy: formatAccuracy(accuracy), readings: readings ?? 0 })
  } else if (source === 'map') {
    text = i18next.t('label.gps_pin_map')
  } else if (source === 'planned') {
    text = i18next.t('label.gps_pin_planned')
  } else if (source === 'garmin') {
    dot = Colors.NEW_PRIMARY
    text = i18next.t('label.gps_pin_garmin')
  } else if (source === 'gps' && accuracy !== null && gpsLive) {
    dot = colorFor(accuracy)
    text = i18next.t('label.gps_pin_gps', { accuracy: formatAccuracy(accuracy) })
  } else {
    text = i18next.t('label.gps_pin_waiting')
  }

  return (
    <View style={[styles.bar, style]}>
      <View style={[styles.dot, { backgroundColor: dot }]} />
      <Text style={styles.text} numberOfLines={1}>{text}</Text>
      <TouchableOpacity onPress={onAverage} style={styles.button} accessibilityRole="button">
        <Text style={styles.buttonText}>
          {source === 'average' ? i18next.t('label.gps_average_again') : i18next.t('label.gps_average')}
        </Text>
      </TouchableOpacity>
    </View>
  )
}

export default PinAccuracyBar

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    maxWidth: '78%',
    paddingLeft: 12,
    paddingRight: 4,
    paddingVertical: 4,
    borderRadius: 20,
    backgroundColor: Colors.WHITE,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  text: {
    flexShrink: 1,
    color: Colors.TEXT_COLOR,
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    fontSize: Typography.FONT_SIZE_14,
    marginRight: 8,
  },
  button: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: Colors.NEW_PRIMARY + '1A',
  },
  buttonText: {
    color: Colors.NEW_PRIMARY,
    fontFamily: Typography.FONT_FAMILY_BOLD,
    fontSize: Typography.FONT_SIZE_14,
  },
})
