import type { Realm } from '@realm/react'
import { RealmSchema } from 'src/types/enum/db.enum'
import { InterventionData, MonitoringPlot, SampleTree } from 'src/types/interface/slice.interface'
import { hasUnsentPlotWork, plotPhotos } from 'src/utils/helpers/monitoringPlotHelper/plotUnsentWork'

export interface GoneProjectsResult {
  /** Records, plots and patrols taken off the phone. */
  removed: number
  /** Photos of those that were stored on this phone. */
  photos: string[]
  /** Records whose own photo folder can go. */
  recordIds: string[]
}

const isLocal = (uri?: string | null): uri is string => !!uri && !/^https?:\/\//i.test(uri)

/** True when the phone holds something of this record that the server does not have. */
const hasUnsentWork = (record: InterventionData) =>
  record.sample_trees.some((tree: SampleTree) =>
    (!!tree.status && tree.status !== 'SYNCED')
    || tree.history.some((visit) => !!visit.dataStatus && visit.dataStatus !== 'SYNCED')
    // A plan that was opened and photographed, but not saved yet.
    || (record.is_planned && isLocal(tree.image_url)))

/**
 * Removes what the phone still holds of projects this person no longer belongs to:
 * deleted ones, and ones they were taken out of.
 *
 * Only what the server has as well. Anything unsent stays, with its whole record,
 * and so does every record without a project.
 *
 * `activeIds` must be a real answer from the server. An empty list means "belongs
 * to nothing" and removes every sent record. Call it only while no page of a record
 * can be open: drawing a deleted Realm object closes the app.
 */
export const removeGoneProjects = (realm: Realm, activeIds: string[], userId: string): GoneProjectsResult => {
  const GONE = 'project_id != null AND project_id != "" AND NOT project_id IN $0'
  const gone = <T>(schema: RealmSchema, extra = '') =>
    realm.objects<T>(schema).filtered(GONE + extra, activeIds)

  const records = [...gone<InterventionData>(RealmSchema.Intervention, ' AND status == "SYNCED"')]
    .filter((record) => !hasUnsentWork(record))
  const plots = [...gone<MonitoringPlot>(RealmSchema.MonitoringPlot, ' AND status == "SYNCED"')]
    .filter((plot) => !hasUnsentPlotWork(realm, plot))
  // Patrols outlive a logout, so those of another person may be here too.
  const patrols: any[] = userId
    ? [...realm.objects<any>(RealmSchema.Patrol)
      .filtered(`${GONE} AND status == "COMPLETED" AND sync_status == "SYNCED" AND user_id == $1`, activeIds, userId)]
    : []
  const forms = [...gone<any>(RealmSchema.ProjectForm)]
  const emptyGroups = () => [...gone<any>(RealmSchema.PlotGroups, ' AND plots.@count == 0')]

  const result: GoneProjectsResult = {
    removed: records.length + plots.length + patrols.length,
    photos: [],
    recordIds: records.map((record) => record.intervention_id),
  }
  if (result.removed === 0 && forms.length === 0 && emptyGroups().length === 0) return result

  const keepPhoto = (uri?: string | null) => {
    if (isLocal(uri)) result.photos.push(uri)
  }

  realm.write(() => {
    for (const record of records) {
      const trees = [...record.sample_trees]
      realm.delete(record)
      for (const tree of trees as any[]) {
        // Older app versions could store a record twice, sharing its trees.
        if (tree.linkingObjectsCount() > 0) continue
        keepPhoto(tree.image_url)
        tree.history.forEach((visit: any) => keepPhoto(visit.imageUrl))
        realm.delete([...tree.history])
        realm.delete(tree)
      }
    }
    for (const plot of plots) {
      const photos = plotPhotos(realm, plot)
      photos.forEach((photo) => keepPhoto(photo.local_uri))
      const plants = [...plot.plot_plants]
      const observations = [...plot.observations]
      plants.forEach((plant) => realm.delete([...plant.timeline]))
      realm.delete(photos)
      realm.delete(plot)
      realm.delete(plants)
      realm.delete(observations)
    }
    for (const patrol of patrols) {
      patrol.photos.forEach((photo: any) => keepPhoto(photo.local_uri))
      realm.delete(patrol)
    }
    // After the plots, so that a group that lost its last one goes as well.
    realm.delete(emptyGroups())
    realm.delete(forms)
  })
  return result
}
