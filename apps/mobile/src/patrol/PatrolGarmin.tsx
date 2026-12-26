import React, { createContext, useContext, useEffect, useMemo } from 'react'
import { useQuery } from '@realm/react'
import useGarminStream from 'src/hooks/useGarminStream'
import { RealmSchema } from 'src/types/enum/db.enum'
import { appendGarminPointToActivePatrol } from './patrolTracking'

/**
 * How often the device sends its position during a patrol. Every second, which
 * is its default, costs battery on both sides for hours and adds nothing: the
 * route keeps a point every 8 m, which takes a walker about six seconds.
 */
const PATROL_INTERVAL_MS = 3000

type PatrolGarmin = ReturnType<typeof useGarminStream>

const PatrolGarminContext = createContext<PatrolGarmin | null>(null)

/**
 * The Garmin link of the active patrol.
 *
 * It lives above the navigator because a patrol outlives its screen: people go
 * back to the map, register a tree, take a photo. It starts only when asked to,
 * and it ends with the patrol, also when a logout ends that.
 *
 * Which points reach the route is decided in patrolTracking.ts. The phone's own
 * GPS never stops, so losing the Garmin leaves no gap.
 */
export const PatrolGarminProvider = ({ children }: { children: React.ReactNode }) => {
  const activePatrols = useQuery(RealmSchema.Patrol, (rows) => rows.filtered('status == "ACTIVE"'))
  const patrol: any = activePatrols[0]
  const last = patrol?.points.length ? patrol.points[patrol.points.length - 1] : null

  const garmin = useGarminStream({
    origin: last ? [last.lon, last.lat] : null,
    onPoint: appendGarminPointToActivePatrol,
    intervalMs: PATROL_INTERVAL_MS,
  })

  const { active, stop } = garmin
  const hasPatrol = !!patrol
  useEffect(() => {
    if (active && !hasPatrol) stop()
  }, [active, hasPatrol, stop])

  // The hook returns a new object on every render. Its functions are stable.
  const value = useMemo(() => garmin, [garmin.active, garmin.state])

  return <PatrolGarminContext.Provider value={value}>{children}</PatrolGarminContext.Provider>
}

export const usePatrolGarmin = (): PatrolGarmin => {
  const value = useContext(PatrolGarminContext)
  if (!value) throw new Error('usePatrolGarmin needs PatrolGarminProvider above it')
  return value
}
