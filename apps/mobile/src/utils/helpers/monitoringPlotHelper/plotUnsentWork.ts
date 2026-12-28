import type { Realm } from '@realm/react'
import { RealmSchema } from 'src/types/enum/db.enum'
import { MonitoringPlot } from 'src/types/interface/slice.interface'
import { hasUnsentMeasurement } from './plotPullHelper'

/** The stored photos of a plot and of its plants. */
export const plotPhotos = (realm: Realm, plot: MonitoringPlot) => {
  const parents = [plot.plot_id, ...plot.plot_plants.flatMap((p) => [p.plot_plant_id, p.server_tree_id])].filter(Boolean)
  return realm
    .objects<{ local_uri: string; status: string }>(RealmSchema.ImageData)
    .filtered('parent_id IN $0', parents)
}

/** Whether a synced plot holds anything the server does not have yet. */
export const hasUnsentPlotWork = (realm: Realm, plot: MonitoringPlot): boolean =>
  [...plot.plot_plants].some((p) => !p.server_tree_id || hasUnsentMeasurement(p))
  || [...plot.observations].some((o) => o.sync_status !== 'SYNCED')
  || plotPhotos(realm, plot).filtered('status != "SYNCED"').length > 0
