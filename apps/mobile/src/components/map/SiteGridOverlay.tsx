import React from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useDispatch, useSelector } from 'react-redux'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import i18next from 'i18next'
import { RootState } from 'src/store'
import { setShowSiteGrid } from 'src/store/slice/appStateSlice'
import useSiteGrids, { useCurrentGridCell } from 'src/hooks/useSiteGrids'
import { Colors, Typography } from 'src/utils/constants'
import { scaleSize } from 'src/utils/constants/mixins'

// Home map controls for site grids: a show/hide button above the satellite
// button, and a "You are in D4" chip under the header. Both stay hidden until
// an admin has turned a grid on for a site this device knows about, so most
// users never see them. Works offline: the grid is stored on the phone and the
// cell comes from the GPS fix alone.
const SiteGridOverlay = ({ hideChip = false }: { hideChip?: boolean }) => {
  const dispatch = useDispatch()
  const insets = useSafeAreaInsets()
  const sites = useSiteGrids()
  const show = useSelector((state: RootState) => state.appState.showSiteGrid !== false)
  const location = useSelector((state: RootState) => state.gpsState.user_location)
  const hit = useCurrentGridCell(sites, location)

  if (!sites.length) return null

  const label = show ? i18next.t('label.site_grid_hide') : i18next.t('label.site_grid_show')
  const inCell = hit?.inSite

  return (
    <>
      <TouchableOpacity
        style={[styles.toggle, { bottom: scaleSize(270) }]}
        onPress={() => dispatch(setShowSiteGrid(!show))}
        accessibilityRole="switch"
        accessibilityState={{ checked: show }}
        accessibilityLabel={label}
      >
        <Ionicons name={show ? 'grid' : 'grid-outline'} size={20} color={show ? Colors.PRIMARY_DARK : Colors.TEXT_COLOR} />
      </TouchableOpacity>
      {show && !hideChip && inCell && (
        <View pointerEvents="none" style={[styles.chipWrap, { top: insets.top + scaleSize(76) }]}>
          <View style={styles.chip} accessibilityLiveRegion="polite">
            <Ionicons name="grid" size={13} color="#92400e" />
            <Text style={styles.chipText} numberOfLines={1}>
              {i18next.t('label.site_grid_you_are_in', { cell: hit!.label })}
            </Text>
            {sites.length > 1 && !!hit!.siteName && (
              <Text style={styles.chipSite} numberOfLines={1}>{hit!.siteName}</Text>
            )}
          </View>
        </View>
      )}
    </>
  )
}

export default SiteGridOverlay

const styles = StyleSheet.create({
  toggle: {
    position: 'absolute',
    zIndex: 1,
    right: '9%',
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.WHITE,
    borderRadius: 12,
  },
  chipWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 1,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '80%',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  chipText: {
    fontFamily: Typography.FONT_FAMILY_BOLD,
    fontSize: 14,
    color: '#92400e',
  },
  chipSite: {
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    fontSize: 12,
    color: '#92400e',
    flexShrink: 1,
  },
})
