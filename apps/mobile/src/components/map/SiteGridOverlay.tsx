import React from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useDispatch, useSelector } from 'react-redux'
import i18next from 'i18next'
import { RootState } from 'src/store'
import { setShowSiteGrid } from 'src/store/slice/appStateSlice'
import useSiteGrids, { useUserGridCell } from 'src/hooks/useSiteGrids'
import { Colors, Typography } from 'src/utils/constants'
import { scaleSize } from 'src/utils/constants/mixins'

// Home map controls for site grids: a show/hide button above the satellite
// button, and a "You are in D4" chip under the header. Both stay hidden until
// an admin has turned a grid on for a site this device knows about, so most
// users never see them. Works offline: the grid is stored on the phone and the
// cell comes from the GPS fix alone.
// Under the home header, never on it. HomeHeader is absolutely placed at a
// fixed top: 80 with height 50, not offset by the safe area, so the chip used
// to sit inside that row on short phones (iPhone SE) and cover the project and
// site picker. Keep these in step with HomeHeader's styles.
const HOME_HEADER_TOP = 80
const HOME_HEADER_HEIGHT = 50
const CHIP_TOP = HOME_HEADER_TOP + HOME_HEADER_HEIGHT + 10

const SiteGridOverlay = ({ hideChip = false }: { hideChip?: boolean }) => {
  const dispatch = useDispatch()
  const sites = useSiteGrids()
  const show = useSelector((state: RootState) => state.appState.showSiteGrid !== false)
  // Live GPS, the site's real outline, and the selected site first when sites
  // overlap: see useUserGridCell.
  const hit = useUserGridCell(sites)

  if (!sites.length) return null

  const label = show ? i18next.t('label.site_grid_hide') : i18next.t('label.site_grid_show')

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
      {show && !hideChip && hit && (
        <View pointerEvents="none" style={[styles.chipWrap, { top: CHIP_TOP }]}>
          <View style={styles.chip} accessibilityLiveRegion="polite">
            <Ionicons name="grid" size={13} color="#92400e" />
            <Text style={styles.chipText} numberOfLines={1}>
              {i18next.t('label.site_grid_you_are_in', { cell: hit.label })}
            </Text>
            {sites.length > 1 && !!hit.siteName && (
              <Text style={styles.chipSite} numberOfLines={1}>{hit.siteName}</Text>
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
