import React, { useMemo, useState } from 'react'
import { Alert, FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useNavigation } from '@react-navigation/native'
import { StackNavigationProp } from '@react-navigation/stack'
import { useObject, useQuery } from '@realm/react'
import { useSelector } from 'react-redux'
import { useToast } from 'react-native-toast-notifications'
import Header from 'src/components/common/Header'
import PatrolButton from 'src/components/patrol/PatrolButton'
import i18next from 'src/locales'
import { RootState } from 'src/store'
import { RealmSchema } from 'src/types/enum/db.enum'
import { RootStackParamList } from 'src/types/type/navigation.type'
import { Colors, Typography } from 'src/utils/constants'
import { createPatrol, durationSeconds, formatDistance, formatDuration, ownPatrols } from 'src/patrol/patrolStore'
import { startPatrolTracking } from 'src/patrol/patrolTracking'
import { requestPreciseLocation } from 'src/hooks/useLocationPermission'
import { syncPendingPatrols } from 'src/patrol/patrolSync'
import PatrolSyncBadge from 'src/components/patrol/PatrolSyncBadge'

const PatrolsView = () => {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>()
  const toast = useToast()
  const currentProject = useSelector((s: RootState) => s.projectState.currentProject)
  const selectedSite = useSelector((s: RootState) => s.projectState.projectSite)
  const project: any = useObject(RealmSchema.Projects, currentProject.projectId || '__none__')
  const sites: Array<{ id: string; name: string }> = useMemo(
    () => (project?.sites ? project.sites.map((s: any) => ({ id: s.id, name: s.name })) : []),
    [project],
  )

  const userId = useSelector((s: RootState) => s.userState.id) || ''
  const patrols = useQuery(RealmSchema.Patrol, (rows) => ownPatrols(rows, userId).sorted('started_at', true), [userId])
  const active: any = patrols.filtered('status == "ACTIVE"')[0]
  const pendingCount = patrols.filtered('status == "COMPLETED" AND sync_status != "SYNCED"').length

  // Default to the site picked on the map, if it belongs to this project.
  const [siteId, setSiteId] = useState<string>(() =>
    sites.some((s) => s.id === selectedSite.siteId) ? selectedSite.siteId : '',
  )
  const [starting, setStarting] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)

  const start = () => {
    if (!currentProject.projectId) {
      toast.show(i18next.t('label.patrol_select_project'))
      return
    }
    // Observers cannot upload a patrol. A question, not a block: the role on the
    // phone can be out of date, and out in the field it cannot be refreshed.
    if (project?.role === 'observer') {
      Alert.alert(i18next.t('label.patrol_view_only_title'), i18next.t('label.patrol_view_only_body'), [
        { text: i18next.t('label.patrol_cancel'), style: 'cancel' },
        { text: i18next.t('label.patrol_start_anyway'), onPress: () => void record() },
      ])
      return
    }
    void record()
  }

  const record = async () => {
    setStarting(true)
    // Start tracking before the patrol row exists, so a refused permission
    // does not leave an empty ACTIVE patrol behind.
    const result = await startPatrolTracking({ requirePrecise: true })
    if (!result.ok) {
      setStarting(false)
      if (result.reason === 'precise') {
        Alert.alert(i18next.t('label.patrol_precise_title'), i18next.t('label.gps_precise_off_message'), [
          { text: i18next.t('label.patrol_cancel'), style: 'cancel' },
          { text: i18next.t('label.gps_turn_on_precise'), onPress: () => void requestPreciseLocation() },
        ])
        return
      }
      const key =
        result.reason === 'permission'
          ? 'label.patrol_permission_denied'
          : result.reason === 'services'
            ? 'label.patrol_services_off'
            : 'label.patrol_start_failed'
      toast.show(i18next.t(key), { type: 'danger' })
      return
    }
    const site = sites.find((s) => s.id === siteId)
    const patrolId = createPatrol({
      userId,
      projectId: currentProject.projectId,
      projectName: currentProject.projectName,
      siteId: site?.id,
      siteName: site?.name,
    })
    setStarting(false)
    navigation.replace('ActivePatrol', { patrolId })
  }

  const syncAll = async () => {
    setSyncing(true)
    const r = await syncPendingPatrols(userId, (done, total) => setProgress({ done, total }))
    setSyncing(false)
    setProgress(null)
    if (r.failed) {
      toast.show(i18next.t('label.patrol_sync_some_failed', { failed: r.failed, total: r.total }), { type: 'danger' })
    } else if (r.total) {
      toast.show(i18next.t('label.patrol_sync_done_count', { count: r.synced }), { type: 'success' })
    }
  }

  // The one place patrols upload. Always shown, so it is clear where to go.
  const renderSync = () => (
    <View style={[styles.card, styles.syncCard]}>
      <View style={styles.flex}>
        <Text style={styles.cardTitle}>{i18next.t('label.patrol_sync_title')}</Text>
        <Text style={styles.muted}>
          {syncing && progress
            ? i18next.t('label.patrol_sync_progress', { done: progress.done, total: progress.total })
            : pendingCount > 0
              ? i18next.t('label.patrol_sync_pending', { count: pendingCount })
              : i18next.t('label.patrol_sync_none')}
        </Text>
      </View>
      <PatrolButton
        label={i18next.t('label.patrol_sync')}
        onPress={syncAll}
        loading={syncing}
        disabled={syncing || pendingCount === 0}
        style={styles.syncButton}
      />
    </View>
  )

  const renderStart = () => {
    if (active) {
      return (
        <View style={styles.card}>
          <View style={styles.row}>
            <View style={styles.liveDot} />
            <Text style={styles.cardTitle}>{i18next.t('label.patrol_recording')}</Text>
          </View>
          <Text style={styles.muted}>
            {active.project_name}
            {active.site_name ? ` · ${active.site_name}` : ''}
          </Text>
          <PatrolButton
            label={i18next.t('label.patrol_resume')}
            onPress={() => navigation.navigate('ActivePatrol', { patrolId: active.patrol_id })}
            style={styles.button}
          />
        </View>
      )
    }
    return (
      <View style={styles.card}>
        <Text style={styles.label}>{i18next.t('label.patrol_project')}</Text>
        <Text style={styles.cardTitle}>{currentProject.projectName || '-'}</Text>
        {sites.length > 0 && (
          <>
            <Text style={[styles.label, styles.spaced]}>{i18next.t('label.patrol_site')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {[{ id: '', name: i18next.t('label.patrol_site_none') }, ...sites].map((s) => (
                <Pressable
                  key={s.id || 'none'}
                  onPress={() => setSiteId(s.id)}
                  style={[styles.chip, siteId === s.id && styles.chipSelected]}>
                  <Text style={[styles.chipText, siteId === s.id && styles.chipTextSelected]}>{s.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </>
        )}
        <PatrolButton
          label={i18next.t('label.patrol_start')}
          onPress={start}
          loading={starting}
          disabled={starting}
          style={styles.button}
        />
      </View>
    )
  }

  const history = patrols.filtered('status == "COMPLETED"')

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Header label={i18next.t('label.patrols')} />
      <FlatList
        data={history}
        keyExtractor={(item: any) => item.patrol_id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <>
            {renderStart()}
            {renderSync()}
            <Text style={[styles.label, styles.section]}>{i18next.t('label.patrol_history')}</Text>
          </>
        }
        ListEmptyComponent={<Text style={styles.empty}>{i18next.t('label.patrol_none')}</Text>}
        renderItem={({ item }: { item: any }) => (
          <Pressable
            style={styles.item}
            onPress={() => navigation.navigate('PatrolDetail', { patrolId: item.patrol_id })}>
            <View style={styles.row}>
              <Text style={styles.itemTitle}>
                {new Date(item.started_at).toLocaleDateString()}{' '}
                {new Date(item.started_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </Text>
              <PatrolSyncBadge status={item.sync_status} />
            </View>
            <Text style={styles.muted}>
              {formatDuration(durationSeconds(item))} · {formatDistance(item.distance_m)} · {item.photos.length}{' '}
              {i18next.t('label.patrol_photos').toLowerCase()}
            </Text>
            <Text style={styles.muted} numberOfLines={1}>
              {item.project_name}
              {item.site_name ? ` · ${item.site_name}` : ''}
            </Text>
          </Pressable>
        )}
      />
    </SafeAreaView>
  )
}

export default PatrolsView

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.BACKDROP_COLOR },
  list: { padding: 16, paddingBottom: 40 },
  card: {
    backgroundColor: Colors.WHITE,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.GRAY_LIGHT,
    padding: 16,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  label: {
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    fontSize: Typography.FONT_SIZE_12,
    color: Colors.TEXT_LIGHT,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  spaced: { marginTop: 16 },
  section: { marginTop: 24, marginBottom: 8 },
  cardTitle: { fontFamily: Typography.FONT_FAMILY_BOLD, fontSize: Typography.FONT_SIZE_16, color: Colors.DARK_TEXT, flex: 1 },
  muted: { fontFamily: Typography.FONT_FAMILY_REGULAR, fontSize: Typography.FONT_SIZE_14, color: Colors.TEXT_COLOR, marginTop: 2 },
  chips: { gap: 8, paddingVertical: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.LIGHT_BORDER_COLOR,
    backgroundColor: Colors.WHITE,
  },
  chipSelected: { borderColor: Colors.NEW_PRIMARY, backgroundColor: Colors.LIGHT_PRIMARY },
  chipText: { fontFamily: Typography.FONT_FAMILY_SEMI_BOLD, fontSize: Typography.FONT_SIZE_14, color: Colors.TEXT_COLOR },
  chipTextSelected: { color: Colors.NEW_PRIMARY },
  button: { width: '100%', marginTop: 16 },
  liveDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: Colors.BACKDROP_RED },
  item: {
    backgroundColor: Colors.WHITE,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.GRAY_LIGHT,
    padding: 14,
    marginBottom: 10,
  },
  itemTitle: { fontFamily: Typography.FONT_FAMILY_BOLD, fontSize: Typography.FONT_SIZE_14, color: Colors.DARK_TEXT, flex: 1 },
  empty: { fontFamily: Typography.FONT_FAMILY_REGULAR, fontSize: Typography.FONT_SIZE_14, color: Colors.TEXT_LIGHT, textAlign: 'center', marginTop: 16 },
  flex: { flex: 1 },
  syncCard: { marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  syncButton: { minWidth: 110 },
})
