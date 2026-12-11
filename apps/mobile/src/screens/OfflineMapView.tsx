import React, { useCallback } from 'react'
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import { StackNavigationProp } from '@react-navigation/stack'
import { useRealm } from '@realm/react'
import { useNetInfo } from '@react-native-community/netinfo'
import { useToast } from 'react-native-toast-notifications'
import { Ionicons } from '@expo/vector-icons'
import Header from 'src/components/common/Header'
import PatrolButton from 'src/components/patrol/PatrolButton'
import GuideTarget from 'src/components/guide/GuideTarget'
import OfflineAreaCard from 'src/components/offlineMap/OfflineAreaCard'
import { GUIDE_TARGETS } from 'src/guide/guides'
import i18next from 'src/locales'
import { RootStackParamList } from 'src/types/type/navigation.type'
import { Colors, Typography } from 'src/utils/constants'
import {
  LegacyArea,
  OfflineArea,
  continueOfflineArea,
  deleteOfflineArea,
  loadOfflineAreas,
  removeLegacyArea,
  useOfflineAreas,
} from 'src/offlineMap/offlineAreaStore'
import { confirmDeleteArea } from 'src/offlineMap/confirmDelete'
import { formatBytes } from 'src/offlineMap/tiles'

const OfflineMapView = () => {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>()
  const realm = useRealm()
  const toast = useToast()
  const net = useNetInfo()
  const { loaded, areas, legacy } = useOfflineAreas()

  // Every visit re-reads the packs, so the list is right after a download
  // finished elsewhere or the app was restarted mid-download.
  useFocusEffect(
    useCallback(() => {
      loadOfflineAreas(realm)
    }, [realm]),
  )

  const totalBytes = areas.reduce((sum, a) => sum + a.bytes, 0)

  const onContinue = async (area: OfflineArea) => {
    const result = await continueOfflineArea(area.id)
    if (result === 'offline') toast.show(i18next.t('label.offline_continue_offline'))
    else if (result === 'failed') toast.show(i18next.t('label.offline_continue_failed'), { type: 'danger' })
  }

  const onDelete = (area: OfflineArea) =>
    confirmDeleteArea(area, async () => {
      const ok = await deleteOfflineArea(area.id)
      if (!ok) toast.show(i18next.t('label.offline_delete_failed'), { type: 'danger' })
    })

  const renderHeader = () => (
    <>
      {net.isConnected === false && (
        <View style={styles.banner}>
          <Ionicons name="cloud-offline-outline" size={18} color={Colors.WARNING} />
          <Text style={styles.bannerText}>{i18next.t('label.offline_you_are_offline')}</Text>
        </View>
      )}
      <View style={styles.intro}>
        <Text style={styles.introText}>{i18next.t('label.offline_intro')}</Text>
        <GuideTarget id={GUIDE_TARGETS.OFFLINE_ADD}>
          <PatrolButton
            label={i18next.t('label.offline_add_area')}
            onPress={() => navigation.navigate('OfflineMapSelection')}
            style={styles.addButton}
          />
        </GuideTarget>
      </View>
      {areas.length > 0 && (
        <View style={styles.sectionRow}>
          <Text style={styles.section}>{i18next.t('label.offline_saved_areas')}</Text>
          <Text style={styles.total}>
            {i18next.t('label.offline_total', { size: formatBytes(totalBytes) })}
          </Text>
        </View>
      )}
    </>
  )

  const renderEmpty = () =>
    loaded ? (
      legacy.length === 0 ? (
        <Text style={styles.empty}>{i18next.t('label.offline_empty')}</Text>
      ) : null
    ) : (
      <ActivityIndicator style={styles.loader} color={Colors.NEW_PRIMARY} />
    )

  const renderLegacy = () =>
    legacy.length === 0 ? null : (
      <View style={styles.legacy}>
        <Text style={styles.section}>{i18next.t('label.offline_legacy_title')}</Text>
        <Text style={styles.legacyNote}>{i18next.t('label.offline_legacy_note')}</Text>
        {legacy.map((item: LegacyArea) => (
          <View key={item.id} style={styles.legacyCard}>
            <Ionicons name="map-outline" size={20} color={Colors.TEXT_LIGHT} />
            <Text style={styles.legacyName} numberOfLines={1}>
              {item.name}
            </Text>
            <Pressable
              hitSlop={8}
              onPress={() =>
                navigation.navigate('OfflineMapSelection', {
                  bounds: item.bounds ?? undefined,
                  name: item.name,
                  legacyId: item.id,
                })
              }>
              <Text style={styles.legacyAction}>{i18next.t('label.offline_save_again')}</Text>
            </Pressable>
            <Pressable hitSlop={8} onPress={() => removeLegacyArea(realm, item.id)}>
              <Text style={styles.legacyRemove}>{i18next.t('label.offline_remove')}</Text>
            </Pressable>
          </View>
        ))}
      </View>
    )

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Header label={i18next.t('label.offline_maps_title')} />
      <FlatList
        data={areas}
        keyExtractor={(a) => a.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={renderHeader()}
        ListEmptyComponent={renderEmpty()}
        ListFooterComponent={renderLegacy()}
        renderItem={({ item }) => (
          <OfflineAreaCard
            area={item}
            onPress={() => navigation.navigate('OfflineArea', { areaId: item.id })}
            onContinue={() => onContinue(item)}
            onDelete={() => onDelete(item)}
          />
        )}
      />
    </SafeAreaView>
  )
}

export default OfflineMapView

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.BACKDROP_COLOR },
  list: { padding: 16, paddingBottom: 40 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FDF1E6',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  bannerText: {
    flex: 1,
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    fontSize: Typography.FONT_SIZE_13,
    color: Colors.DARK_TEXT,
  },
  intro: {
    backgroundColor: Colors.WHITE,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.GRAY_LIGHT,
    padding: 16,
  },
  introText: {
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    fontSize: Typography.FONT_SIZE_14,
    color: Colors.TEXT_COLOR,
    lineHeight: 20,
  },
  addButton: { marginTop: 14 },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: 24,
    marginBottom: 8,
  },
  section: {
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    fontSize: Typography.FONT_SIZE_12,
    color: Colors.TEXT_LIGHT,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  total: { fontFamily: Typography.FONT_FAMILY_REGULAR, fontSize: Typography.FONT_SIZE_12, color: Colors.TEXT_LIGHT },
  empty: {
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    fontSize: Typography.FONT_SIZE_14,
    color: Colors.TEXT_LIGHT,
    textAlign: 'center',
    marginTop: 32,
    paddingHorizontal: 24,
  },
  loader: { marginTop: 32 },
  legacy: { marginTop: 24 },
  legacyNote: {
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    fontSize: Typography.FONT_SIZE_13,
    color: Colors.TEXT_COLOR,
    marginTop: 4,
    marginBottom: 10,
  },
  legacyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.WHITE,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.GRAY_LIGHT,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 8,
  },
  legacyName: { flex: 1, fontFamily: Typography.FONT_FAMILY_SEMI_BOLD, fontSize: Typography.FONT_SIZE_14, color: Colors.TEXT_COLOR },
  legacyAction: { fontFamily: Typography.FONT_FAMILY_BOLD, fontSize: Typography.FONT_SIZE_13, color: Colors.NEW_PRIMARY },
  legacyRemove: { fontFamily: Typography.FONT_FAMILY_SEMI_BOLD, fontSize: Typography.FONT_SIZE_13, color: Colors.TEXT_LIGHT },
})
