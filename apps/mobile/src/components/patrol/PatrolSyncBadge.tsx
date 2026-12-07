import React from 'react'
import { StyleSheet, Text } from 'react-native'
import i18next from 'src/locales'
import { Colors, Typography } from 'src/utils/constants'

const LOOK: Record<string, { label: string; color: string; bg: string }> = {
  SYNCED: { label: 'label.patrol_synced', color: Colors.NEW_PRIMARY, bg: Colors.LIGHT_PRIMARY },
  FAILED: { label: 'label.patrol_sync_failed', color: '#B4372F', bg: Colors.PALE_RED },
  NOT_SYNCED: { label: 'label.patrol_not_synced', color: '#B86E00', bg: '#FBEFD9' },
}

const PatrolSyncBadge = ({ status }: { status: string }) => {
  const look = LOOK[status] ?? LOOK.NOT_SYNCED
  return (
    <Text style={[styles.badge, { color: look.color, backgroundColor: look.bg }]}>{i18next.t(look.label)}</Text>
  )
}

export default PatrolSyncBadge

const styles = StyleSheet.create({
  badge: {
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    fontSize: Typography.FONT_SIZE_12,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    overflow: 'hidden',
  },
})
