import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import i18next from 'src/locales'
import { Colors, Typography } from 'src/utils/constants'
import { OfflineArea } from 'src/offlineMap/offlineAreaStore'
import { formatBytes } from 'src/offlineMap/tiles'

interface Props {
  area: OfflineArea
  onPress: () => void
  onContinue: () => void
  onDelete: () => void
}

const ICON: Record<OfflineArea['state'], { name: keyof typeof Ionicons.glyphMap; color: string; bg: string }> = {
  complete: { name: 'checkmark-circle', color: Colors.NEW_PRIMARY, bg: Colors.LIGHT_PRIMARY },
  downloading: { name: 'cloud-download-outline', color: Colors.NEW_PRIMARY, bg: Colors.LIGHT_PRIMARY },
  waiting: { name: 'cloud-offline-outline', color: Colors.WARNING, bg: '#FDF1E6' },
  stopped: { name: 'pause-circle-outline', color: Colors.TEXT_COLOR, bg: Colors.GRAY_LIGHT },
}

export const areaDetailLine = (area: OfflineArea) =>
  [
    area.meta.siteName,
    i18next.t(area.meta.detail === 'high' ? 'label.offline_detail_high' : 'label.offline_detail_standard'),
  ]
    .filter(Boolean)
    .join(' · ')

export const areaStatusLine = (area: OfflineArea) => {
  switch (area.state) {
    case 'complete':
      return `${i18next.t('label.offline_state_complete')} · ${formatBytes(area.bytes)}`
    case 'downloading':
      return `${i18next.t('label.offline_state_downloading', { percent: area.percentage })} · ${formatBytes(area.bytes)}`
    case 'waiting':
      return i18next.t('label.offline_state_waiting', { percent: area.percentage })
    case 'stopped':
      return i18next.t('label.offline_state_stopped', { percent: area.percentage })
  }
}

const OfflineAreaCard = ({ area, onPress, onContinue, onDelete }: Props) => {
  const icon = ICON[area.state]
  const inProgress = area.state === 'downloading' || area.state === 'waiting'
  return (
    <Pressable style={({ pressed }) => [styles.card, pressed && styles.pressed]} onPress={onPress}>
      <View style={styles.row}>
        <View style={[styles.icon, { backgroundColor: icon.bg }]}>
          <Ionicons name={icon.name} size={22} color={icon.color} />
        </View>
        <View style={styles.text}>
          <Text style={styles.title} numberOfLines={1}>
            {area.meta.name}
          </Text>
          <Text style={styles.muted} numberOfLines={1}>
            {areaDetailLine(area)}
          </Text>
        </View>
        <Pressable
          onPress={onDelete}
          hitSlop={10}
          style={styles.iconButton}
          accessibilityLabel={i18next.t(inProgress ? 'label.offline_cancel' : 'label.offline_delete')}>
          <Ionicons name={inProgress ? 'close' : 'trash-outline'} size={20} color={Colors.TEXT_COLOR} />
        </Pressable>
      </View>

      {inProgress && (
        <View style={styles.track}>
          <View
            style={[
              styles.fill,
              { width: `${Math.max(3, area.percentage)}%` },
              area.state === 'waiting' && styles.fillWaiting,
            ]}
          />
        </View>
      )}

      <View style={styles.footer}>
        <Text
          style={[
            styles.status,
            area.state === 'complete' && styles.statusDone,
            area.state === 'waiting' && styles.statusWaiting,
          ]}
          numberOfLines={1}>
          {areaStatusLine(area)}
        </Text>
        {area.state === 'stopped' ? (
          <Pressable onPress={onContinue} hitSlop={8} style={styles.linkButton}>
            <Text style={styles.link}>{i18next.t('label.offline_continue')}</Text>
          </Pressable>
        ) : (
          <Text style={styles.date}>{new Date(area.meta.createdAt).toLocaleDateString()}</Text>
        )}
      </View>
      {area.state === 'waiting' && (
        <Text style={styles.hint}>{i18next.t('label.offline_state_waiting_hint')}</Text>
      )}
    </Pressable>
  )
}

export default OfflineAreaCard

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.WHITE,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.GRAY_LIGHT,
    padding: 14,
    marginBottom: 10,
  },
  pressed: { opacity: 0.85 },
  row: { flexDirection: 'row', alignItems: 'center' },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, marginHorizontal: 12 },
  title: { fontFamily: Typography.FONT_FAMILY_BOLD, fontSize: Typography.FONT_SIZE_16, color: Colors.DARK_TEXT },
  muted: { fontFamily: Typography.FONT_FAMILY_REGULAR, fontSize: Typography.FONT_SIZE_13, color: Colors.TEXT_COLOR, marginTop: 1 },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.BACKDROP_COLOR,
  },
  track: {
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.GRAY_LIGHT,
    marginTop: 12,
    overflow: 'hidden',
  },
  fill: { height: 6, borderRadius: 3, backgroundColor: Colors.NEW_PRIMARY },
  fillWaiting: { backgroundColor: Colors.WARNING },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, gap: 8 },
  status: { flex: 1, fontFamily: Typography.FONT_FAMILY_SEMI_BOLD, fontSize: Typography.FONT_SIZE_13, color: Colors.TEXT_COLOR },
  statusDone: { color: Colors.NEW_PRIMARY },
  statusWaiting: { color: Colors.WARNING },
  date: { fontFamily: Typography.FONT_FAMILY_REGULAR, fontSize: Typography.FONT_SIZE_12, color: Colors.TEXT_LIGHT },
  linkButton: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: Colors.NEW_PRIMARY,
  },
  link: { fontFamily: Typography.FONT_FAMILY_BOLD, fontSize: Typography.FONT_SIZE_13, color: Colors.WHITE },
  hint: { fontFamily: Typography.FONT_FAMILY_REGULAR, fontSize: Typography.FONT_SIZE_12, color: Colors.TEXT_LIGHT, marginTop: 4 },
})
