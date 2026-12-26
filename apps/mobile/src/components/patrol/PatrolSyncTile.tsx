import React from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { StackNavigationProp } from '@react-navigation/stack'
import { useQuery } from '@realm/react'
import { useSelector } from 'react-redux'
import UnSyncIcon from 'assets/images/svg/UnSyncIcon.svg'
import i18next from 'src/locales'
import { RootState } from 'src/store'
import { RealmSchema } from 'src/types/enum/db.enum'
import { RootStackParamList } from 'src/types/type/navigation.type'
import { Colors, Typography } from 'src/utils/constants'
import { ownPatrols } from 'src/patrol/patrolStore'
import usePatrolUpload from 'src/patrol/usePatrolUpload'

/**
 * On the home map: how many patrols wait to upload, and the button that sends
 * them. The text opens the Patrols screen. Gone when nothing is waiting.
 *
 * At the bottom, left of the map buttons. The top already holds the project
 * and plot sync tiles and the grid and reminder chips, which would cover it.
 */
const PatrolSyncTile = () => {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>()
  const userId = useSelector((s: RootState) => s.userState.id) || ''
  const waiting = useQuery(
    RealmSchema.Patrol,
    (rows) => ownPatrols(rows, userId).filtered('status == "COMPLETED" AND sync_status != "SYNCED"'),
    [userId],
  )
  const { batch, uploadingIds, uploadAll } = usePatrolUpload()
  const uploading = !!batch || uploadingIds.length > 0
  if (!waiting.length && !batch) return null

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <View style={styles.tile}>
        <Pressable
          style={styles.info}
          onPress={() => navigation.navigate('Patrols')}
          accessibilityRole="button"
          accessibilityHint={i18next.t('label.patrol_home_hint')}>
          <UnSyncIcon width={20} height={20} />
          <Text style={styles.text} numberOfLines={2}>
            {batch
              ? i18next.t('label.patrol_sync_progress', { done: batch.done, total: batch.total })
              : i18next.t('label.patrol_home_waiting', { number: waiting.length })}
          </Text>
        </Pressable>
        <Pressable
          style={[styles.button, uploading && styles.busy]}
          onPress={uploadAll}
          disabled={uploading}
          accessibilityRole="button">
          {uploading ? (
            <ActivityIndicator size="small" color={Colors.WHITE} />
          ) : (
            <Text style={styles.buttonText}>{i18next.t('label.patrol_sync')}</Text>
          )}
        </Pressable>
      </View>
    </View>
  )
}

export default PatrolSyncTile

const styles = StyleSheet.create({
  // Starts after the map credits button (left 20, bottom 120) and ends before
  // the column of map buttons and the "+" button on the right.
  wrap: { position: 'absolute', zIndex: 1, left: 52, right: '27%', bottom: 112, alignItems: 'flex-start' },
  tile: {
    maxWidth: 360,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 12,
    paddingRight: 6,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: Colors.WHITE,
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  info: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 },
  text: {
    flexShrink: 1,
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    fontSize: Typography.FONT_SIZE_13,
    color: Colors.TEXT_COLOR,
  },
  button: {
    minWidth: 70,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.NEW_PRIMARY,
  },
  busy: { opacity: 0.7 },
  buttonText: { fontFamily: Typography.FONT_FAMILY_BOLD, fontSize: Typography.FONT_SIZE_13, color: Colors.WHITE },
})
