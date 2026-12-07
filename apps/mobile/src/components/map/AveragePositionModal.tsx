import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import React, { useEffect, useRef, useState } from 'react'
import Modal from 'react-native-modal'
import i18next from 'i18next'
import { Colors, Mixins, Typography } from 'src/utils/constants'
import useLocationPermission, { subscribeToLiveFixes } from 'src/hooks/useLocationPermission'
import { AveragedPosition, AveragingSample, averagePosition } from 'src/gps/averaging'
import { formatAccuracy } from 'src/gps/provenance'
import { GOOD_ACCURACY_M, POOR_ACCURACY_M } from 'src/gps/constants'

interface Props {
  visible: boolean
  onCancel: () => void
  onUse: (result: AveragedPosition) => void
}

// Readings needed before the point may be used. Fewer than this is a single
// reading with extra steps.
const MIN_READINGS = 5
// Where the progress bar fills. Past about half a minute each extra second
// buys very little, because the error drifts slowly (see averaging.ts).
const TARGET_S = 30
// Collection stops here and the result is kept, so a sheet left open in a
// pocket does not run forever.
const MAX_S = 60

/**
 * "Stand still at the tree and let the phone average." A sheet rather than a
 * screen: the map and the pin stay underneath, and the person is told plainly
 * what is happening and when the point is good enough to use.
 *
 * Collects every live reading from the shared watch, including the ones the
 * store passes over, and recomputes the average as each one lands.
 */
const AveragePositionModal = ({ visible, onCancel, onUse }: Props) => {
  // Keeps the shared watch running while the sheet is open, whatever else on
  // the screen does.
  useLocationPermission({ track: visible })
  const samplesRef = useRef<AveragingSample[]>([])
  const startedAtRef = useRef(0)
  const [result, setResult] = useState<AveragedPosition | null>(null)
  const [total, setTotal] = useState(0)
  const [elapsedS, setElapsedS] = useState(0)
  const [collecting, setCollecting] = useState(false)

  useEffect(() => {
    if (!visible) {
      setCollecting(false)
      return
    }
    samplesRef.current = []
    startedAtRef.current = Date.now()
    setResult(null)
    setTotal(0)
    setElapsedS(0)
    setCollecting(true)
  }, [visible])

  useEffect(() => {
    if (!collecting) return
    const unsubscribe = subscribeToLiveFixes(fix => {
      samplesRef.current.push({
        lng: fix.coords[0],
        lat: fix.coords[1],
        accuracy: fix.accuracy,
        timestamp: fix.timestamp,
        mocked: fix.mocked,
      })
      setTotal(samplesRef.current.length)
      setResult(averagePosition(samplesRef.current))
    })
    const timer = setInterval(() => {
      const seconds = (Date.now() - startedAtRef.current) / 1000
      setElapsedS(seconds)
      if (seconds >= MAX_S) setCollecting(false)
    }, 500)
    return () => {
      unsubscribe()
      clearInterval(timer)
    }
  }, [collecting])

  const readings = result?.readings ?? 0
  const canUse = result !== null && readings >= MIN_READINGS
  const progress = Math.min(1, elapsedS / TARGET_S)
  const accuracyColor = !result
    ? Colors.GRAY_LIGHTEST
    : result.accuracy < GOOD_ACCURACY_M
      ? Colors.NEW_PRIMARY
      : result.accuracy < POOR_ACCURACY_M
        ? Colors.TEXT_COLOR
        : Colors.LIGHT_RED

  const statusLine = () => {
    if (!collecting && elapsedS >= MAX_S) return i18next.t('label.gps_average_done')
    if (total === 0) return i18next.t('label.gps_average_waiting')
    if (!result) return i18next.t('label.gps_average_all_weak')
    if (result.moving) return i18next.t('label.gps_average_moving')
    if (progress >= 1) return i18next.t('label.gps_average_good')
    return i18next.t('label.gps_average_hold_still')
  }

  const handleUse = () => {
    if (canUse && result) {
      setCollecting(false)
      onUse(result)
    }
  }

  return (
    <Modal isVisible={visible} style={styles.modal} onBackButtonPress={onCancel}>
      <View style={styles.card}>
        <Text style={styles.title}>{i18next.t('label.gps_average_title')}</Text>
        <Text style={[styles.accuracy, { color: accuracyColor }]}>
          {result ? formatAccuracy(result.accuracy) : '--'}
        </Text>
        <Text style={styles.meta}>
          {i18next.t('label.gps_average_progress', { readings, seconds: Math.floor(elapsedS) })}
        </Text>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${progress * 100}%` }]} />
        </View>
        <Text style={[styles.status, result?.moving ? styles.warn : null]}>{statusLine()}</Text>
        {!!result?.skipped && (
          <Text style={styles.meta}>
            {i18next.t('label.gps_average_skipped', { n: result.skipped })}
          </Text>
        )}
        <View style={styles.actions}>
          <TouchableOpacity onPress={onCancel} style={styles.secondary} accessibilityRole="button">
            <Text style={styles.secondaryText}>{i18next.t('label.cancel')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleUse}
            disabled={!canUse}
            style={[styles.primary, !canUse && styles.primaryDisabled]}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canUse }}>
            <Text style={styles.primaryText}>{i18next.t('label.gps_average_use')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  )
}

export default AveragePositionModal

const styles = StyleSheet.create({
  modal: {
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxWidth: Mixins.MAX_DIALOG_WIDTH,
    backgroundColor: Colors.WHITE,
    borderRadius: 16,
    padding: 20,
    marginBottom: 12,
  },
  title: {
    fontFamily: Typography.FONT_FAMILY_BOLD,
    fontSize: Typography.FONT_SIZE_18,
    color: Colors.TEXT_COLOR,
  },
  accuracy: {
    fontFamily: Typography.FONT_FAMILY_BOLD,
    fontSize: Typography.FONT_SIZE_30,
    marginTop: 12,
  },
  meta: {
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    fontSize: Typography.FONT_SIZE_14,
    color: Colors.GRAY_LIGHTEST,
    marginTop: 4,
  },
  track: {
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.GRAY_BACKDROP,
    marginTop: 14,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    backgroundColor: Colors.NEW_PRIMARY,
  },
  status: {
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    fontSize: Typography.FONT_SIZE_14,
    color: Colors.TEXT_COLOR,
    marginTop: 12,
  },
  warn: {
    color: Colors.LIGHT_RED,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    marginTop: 20,
    gap: 12,
  },
  secondary: {
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  secondaryText: {
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    fontSize: Typography.FONT_SIZE_16,
    color: Colors.TEXT_COLOR,
  },
  primary: {
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 10,
    backgroundColor: Colors.NEW_PRIMARY,
  },
  primaryDisabled: {
    backgroundColor: Colors.GRAY_BACKDROP,
  },
  primaryText: {
    fontFamily: Typography.FONT_FAMILY_BOLD,
    fontSize: Typography.FONT_SIZE_16,
    color: Colors.WHITE,
  },
})
