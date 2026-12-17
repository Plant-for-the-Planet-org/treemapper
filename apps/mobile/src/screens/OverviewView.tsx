import React, { useMemo, useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useQuery } from '@realm/react'
import { useSelector } from 'react-redux'
import i18next from 'i18next'
import moment from 'moment'

import Header from 'src/components/common/Header'
import CustomDropDown from 'src/components/common/CustomDropDown'
import { RootState } from 'src/store'
import { RealmSchema } from 'src/types/enum/db.enum'
import { DropdownData, ProjectInterface } from 'src/types/interface/app.interface'
import { InterventionData } from 'src/types/interface/slice.interface'
import { Colors, Typography } from 'src/utils/constants'
import { formatRelativeTimeCustom } from 'src/utils/helpers/appHelper/dataAndTimeHelper'

/**
 * Overview: a read-only page of a project's basic numbers (TMP-88).
 *
 * Everything is counted from Realm, so it works offline and needs no server
 * call. That also means it only knows what this phone holds: the user's own
 * records plus whatever the intervention download has brought in. Editing
 * stays in each section's own screen; nothing here writes.
 */

// Drafts are not counted: they are not records yet. Planned trees are
// interventions, but not trees in the ground, so they add to the
// intervention count and not to the tree count.
const treesIn = (intervention: InterventionData) =>
  intervention.is_planned
    ? 0
    : (intervention.planted_species || []).reduce((sum, s) => sum + (s.count || 0), 0)

const siteStatusLabel = (status?: string | null) => {
  if (!status) return ''
  const clean = status.replace(/[_-]+/g, ' ').trim()
  return clean.charAt(0).toUpperCase() + clean.slice(1)
}

const lastUploadLabel = (time: number) => {
  if (!time) return i18next.t('label.overview_never')
  if (moment(time).isSame(moment(), 'day')) return i18next.t('label.overview_today')
  return moment(time).format('D MMM')
}

const formatNumber = (n: number) => n.toLocaleString()

const OverviewView = () => {
  const currentProjectId = useSelector(
    (state: RootState) => state.projectState.currentProject?.projectId,
  )
  const lastSyncDate = useSelector((state: RootState) => state.appState.lastSyncDate)
  // Older installs rehydrate without this field.
  const lastUploadDate = useSelector(
    (state: RootState) => state.appState.lastUploadDate ?? 0,
  )

  const projects = useQuery<ProjectInterface>(RealmSchema.Projects)
  const projectOptions: DropdownData[] = useMemo(
    () => projects.map((p, i) => ({ label: p.name, value: p.id, index: i })),
    [projects],
  )

  const [pickedId, setPickedId] = useState<string>('')
  const selectedId =
    pickedId ||
    (projectOptions.find(p => p.value === currentProjectId) || projectOptions[0])?.value ||
    ''
  const selectedOption =
    projectOptions.find(p => p.value === selectedId) || { label: '', value: '', index: 0 }
  const project = projects.find(p => p.id === selectedId)

  const interventions = useQuery<InterventionData>(
    RealmSchema.Intervention,
    data => data.filtered('project_id == $0 AND is_complete == true', selectedId),
    [selectedId],
  )

  const { treeCount, treesBySite } = useMemo(() => {
    let total = 0
    const bySite: Record<string, number> = {}
    interventions.forEach(el => {
      const n = treesIn(el)
      total += n
      if (el.site_id) bySite[el.site_id] = (bySite[el.site_id] || 0) + n
    })
    return { treeCount: total, treesBySite: bySite }
  }, [interventions])

  const sites = project?.sites ? Array.from(project.sites) : []

  const renderStat = (value: string, label: string) => (
    <View style={styles.statCard}>
      <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  )

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <Header label={i18next.t('label.overview')} />
      {projectOptions.length === 0 ? (
        <View style={styles.emptyWrapper}>
          <Text style={styles.emptyText}>{i18next.t('label.overview_no_project')}</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {projectOptions.length > 1 && (
            <CustomDropDown
              label={i18next.t('label.overview_project')}
              data={projectOptions}
              selectedValue={selectedOption}
              onSelect={item => setPickedId(item.value)}
            />
          )}

          <View style={styles.heroCard}>
            <View style={styles.heroTop}>
              <Text style={styles.projectName} numberOfLines={2}>
                {project?.name}
              </Text>
              <Text style={styles.readOnly}>{i18next.t('label.overview_read_only')}</Text>
            </View>
            <Text style={styles.heroValue}>{formatNumber(treeCount)}</Text>
            <Text style={styles.heroLabel}>{i18next.t('label.overview_trees')}</Text>
          </View>

          <View style={styles.statRow}>
            {renderStat(formatNumber(interventions.length), i18next.t('label.overview_interventions'))}
            {renderStat(formatNumber(sites.length), i18next.t('label.overview_sites'))}
            {renderStat(lastUploadLabel(lastUploadDate), i18next.t('label.overview_last_upload'))}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>{i18next.t('label.overview_sites')}</Text>
            {sites.length === 0 ? (
              <Text style={styles.cardEmpty}>{i18next.t('label.overview_no_sites')}</Text>
            ) : (
              sites.map(site => {
                const trees = treesBySite[site.id] || 0
                const status = siteStatusLabel(site.status)
                return (
                  <View key={site.id} style={styles.siteRow}>
                    <View style={styles.siteText}>
                      <Text style={styles.siteName} numberOfLines={1}>{site.name}</Text>
                      <Text style={styles.siteTrees}>
                        {trees === 1
                          ? i18next.t('label.overview_site_tree')
                          : i18next.t('label.overview_site_trees', { n: formatNumber(trees) })}
                      </Text>
                    </View>
                    {!!status && <Text style={styles.statusBadge}>{status}</Text>}
                  </View>
                )
              })
            )}
          </View>

          <Text style={styles.source}>
            {lastSyncDate
              ? i18next.t('label.overview_source', { time: formatRelativeTimeCustom(lastSyncDate) })
              : i18next.t('label.overview_source_never')}
          </Text>
          <Text style={styles.source}>{i18next.t('label.overview_offline_note')}</Text>
        </ScrollView>
      )}
    </SafeAreaView>
  )
}

export default OverviewView

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.BACKDROP_COLOR,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 40,
    gap: 12,
  },
  emptyWrapper: {
    flex: 1,
    padding: 24,
    justifyContent: 'center',
  },
  emptyText: {
    fontSize: Typography.FONT_SIZE_16,
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    color: Colors.DARK_TEXT,
    textAlign: 'center',
    lineHeight: 24,
  },
  heroCard: {
    backgroundColor: Colors.WHITE,
    borderWidth: 1,
    borderColor: Colors.GRAY_LIGHT,
    borderRadius: 12,
    padding: 16,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 8,
  },
  projectName: {
    flex: 1,
    fontSize: Typography.FONT_SIZE_16,
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    color: Colors.DARK_TEXT,
  },
  readOnly: {
    fontSize: Typography.FONT_SIZE_12,
    fontFamily: Typography.FONT_FAMILY_BOLD,
    color: Colors.NEW_PRIMARY,
    backgroundColor: Colors.LIGHT_PRIMARY,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
    overflow: 'hidden',
  },
  heroValue: {
    fontSize: Typography.FONT_SIZE_30,
    fontFamily: Typography.FONT_FAMILY_BOLD,
    color: Colors.NEW_PRIMARY,
  },
  heroLabel: {
    fontSize: Typography.FONT_SIZE_14,
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    color: Colors.DARK_TEXT,
  },
  statRow: {
    flexDirection: 'row',
    gap: 10,
  },
  statCard: {
    flex: 1,
    backgroundColor: Colors.WHITE,
    borderWidth: 1,
    borderColor: Colors.GRAY_LIGHT,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  statValue: {
    fontSize: Typography.FONT_SIZE_20,
    fontFamily: Typography.FONT_FAMILY_BOLD,
    color: Colors.DARK_TEXT,
  },
  statLabel: {
    fontSize: Typography.FONT_SIZE_13,
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    color: Colors.DARK_TEXT,
  },
  card: {
    backgroundColor: Colors.WHITE,
    borderWidth: 1,
    borderColor: Colors.GRAY_LIGHT,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 4,
  },
  cardTitle: {
    fontSize: Typography.FONT_SIZE_15,
    fontFamily: Typography.FONT_FAMILY_BOLD,
    color: Colors.DARK_TEXT,
    paddingBottom: 8,
  },
  cardEmpty: {
    fontSize: Typography.FONT_SIZE_14,
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    color: Colors.TEXT_LIGHT,
    paddingBottom: 10,
  },
  siteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 52,
    borderTopWidth: 1,
    borderTopColor: Colors.GRAY_LIGHT,
    paddingVertical: 6,
  },
  siteText: {
    flex: 1,
  },
  siteName: {
    fontSize: Typography.FONT_SIZE_15,
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    color: Colors.DARK_TEXT,
  },
  siteTrees: {
    fontSize: Typography.FONT_SIZE_13,
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    color: Colors.DARK_TEXT,
  },
  statusBadge: {
    fontSize: Typography.FONT_SIZE_12,
    fontFamily: Typography.FONT_FAMILY_BOLD,
    color: Colors.NEW_PRIMARY,
    backgroundColor: Colors.LIGHT_PRIMARY,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    overflow: 'hidden',
  },
  source: {
    fontSize: Typography.FONT_SIZE_13,
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    color: Colors.TEXT_LIGHT,
    paddingHorizontal: 2,
  },
})
