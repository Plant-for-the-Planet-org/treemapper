import React from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useQuery } from '@realm/react'
import { useDispatch, useSelector } from 'react-redux'
import i18next from 'src/locales/index'
import { RootState } from 'src/store'
import { updateRemeasurementFilter } from 'src/store/slice/displayMapSlice'
import { RealmSchema } from 'src/types/enum/db.enum'
import { SampleTree } from 'src/types/interface/slice.interface'
import { Colors, Typography } from 'src/utils/constants'

// Under the home header and the "You are in D4" chip (see SiteGridOverlay).
const CHIP_TOP = 180

/**
 * Says that the map shows only the trees to measure, and ends that. A tapped
 * reminder turns the filter on by itself, and the simple view has no filter
 * button, so without this most trees would just seem to be gone.
 */
const DueFilterChip = () => {
  const dispatch = useDispatch()
  const isOn = useSelector((state: RootState) => state.displayMapState.onlyRemeasurement)
  const due = useQuery<SampleTree>(
    RealmSchema.TreeDetail,
    trees => trees.filtered('remeasurement_requires == true'),
  )
  if (!isOn) return null

  return (
    <View pointerEvents="box-none" style={styles.wrap}>
      <TouchableOpacity
        style={styles.chip}
        onPress={() => dispatch(updateRemeasurementFilter(false))}
        accessibilityRole="button"
        accessibilityHint={i18next.t('label.remeasure_show_all')}
      >
        <Text style={styles.text} numberOfLines={1}>
          {due.length > 0
            ? i18next.t('label.remeasure_only_due', { number: due.length })
            : i18next.t('label.remeasure_none_due')}
        </Text>
        <Ionicons name="close" size={16} color={Colors.TEXT_COLOR} />
      </TouchableOpacity>
    </View>
  )
}

export default DueFilterChip

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: CHIP_TOP,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 1,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    maxWidth: '85%',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: Colors.WHITE,
  },
  text: {
    flexShrink: 1,
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    fontSize: Typography.FONT_SIZE_14,
    color: Colors.TEXT_COLOR,
  },
})
