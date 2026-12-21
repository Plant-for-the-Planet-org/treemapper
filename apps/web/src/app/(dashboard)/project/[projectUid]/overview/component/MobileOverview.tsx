'use client'

// The overview on a phone: no map, just the project at a glance (TMP-95, and
// the page the mobile app's Overview opens, TMP-88). Read only.
//
// The tree / species / area / contributor cards above this come from
// StatCardsContainer; this adds interventions, sites, last upload, the site
// list with each site's own status, a project picker and how fresh it all is.

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ClipboardList, MapPin, Upload } from 'lucide-react'
import useProjectStore from '@shared-core/store/useProjectStore'
import { formatNumber } from '@shared-core/utils/numberFormatingHelper'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { projectHref } from '@/lib/projectRoutes'
import { fetchProjectSites } from './map/api'
import type { OverviewKpiSummary } from './StatCardsContainer'

type SiteRow = { uid: string; name: string; status: string | null }

const statusLabel = (status: string | null): string => {
  if (!status) return 'No status'
  const s = status.replace(/[_-]/g, ' ')
  return s.charAt(0).toUpperCase() + s.slice(1)
}

const lastUploadLabel = (iso: string | null): string => {
  if (!iso) return 'Not yet'
  const d = new Date(iso)
  const now = new Date()
  if (d.toDateString() === now.toDateString()) return 'Today'
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  })
}

const updatedLabel = (fetchedAt: number, now: number): string => {
  const minutes = Math.floor((now - fetchedAt) / 60_000)
  if (minutes < 1) return 'Updated just now'
  if (minutes < 60) return `Updated ${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  return `Updated ${hours} hr ago`
}

/** Project picker. Shown only when the user has more than one project. */
export const MobileProjectPicker = () => {
  const router = useRouter()
  const projects = useProjectStore(state => state.projects)
  const selected = useProjectStore(state => state.selectedProject)

  if (projects.length < 2 || !selected) return null

  return (
    <div className="px-3 pt-3">
      <Select value={selected.uid} onValueChange={uid => router.push(projectHref(uid, 'overview'))}>
        <SelectTrigger className="w-full bg-background" aria-label="Project">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {projects.map(p => (
            <SelectItem key={p.uid} value={p.uid}>{p.name}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

const SummaryCell = ({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) => (
  <div className="flex min-w-0 flex-col gap-1 px-3 py-2.5">
    <div className="flex items-center gap-1.5 text-xs text-gray-500">
      <Icon size={13} className="flex-shrink-0 text-[#007A49]" />
      <span className="truncate">{label}</span>
    </div>
    <p className="truncate text-lg font-bold tracking-tight text-gray-900">{value}</p>
  </div>
)

const MobileOverview = ({ summary, token }: { summary: OverviewKpiSummary | null; token: string }) => {
  const projectUid = useProjectStore(state => state.selectedProject?.uid)
  const [sites, setSites] = useState<SiteRow[] | null>(null)
  const [sitesFailed, setSitesFailed] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  // Same source as the map's site list: published, not deleted, and only the
  // sites this user may see.
  useEffect(() => {
    if (!projectUid || !token) return
    let cancelled = false
    setSites(null)
    setSitesFailed(false)
    fetchProjectSites(projectUid, token)
      .then(fc => {
        if (cancelled) return
        const rows = fc.features
          .map(f => ({ uid: String(f.properties.uid), name: f.properties.name || 'Unnamed site', status: f.properties.status ?? null }))
          .sort((a, b) => a.name.localeCompare(b.name))
        setSites(rows)
      })
      .catch(() => { if (!cancelled) setSitesFailed(true) })
    return () => { cancelled = true }
  }, [projectUid, token])

  // Keep "Updated x min ago" honest between the 30s KPI polls.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [])

  const siteCount = sites ? formatNumber(sites.length) : '-'

  return (
    <div className="flex flex-col gap-3 px-3 pb-4">
      <Card className="py-0">
        <CardContent className="grid grid-cols-3 divide-x divide-border px-0">
          <SummaryCell icon={ClipboardList} label="Interventions" value={summary ? formatNumber(summary.totalInterventions) : '-'} />
          <SummaryCell icon={MapPin} label="Sites" value={siteCount} />
          <SummaryCell icon={Upload} label="Last upload" value={summary ? lastUploadLabel(summary.lastUploadAt) : '-'} />
        </CardContent>
      </Card>

      <Card className="gap-0 py-0">
        <div className="border-b border-border px-3 py-2.5 text-sm font-semibold text-foreground">Sites</div>
        <CardContent className="px-0">
          {sitesFailed ? (
            <p className="px-3 py-4 text-sm text-muted-foreground">Sites could not be loaded.</p>
          ) : sites === null ? (
            <p className="px-3 py-4 text-sm text-muted-foreground">Loading sites...</p>
          ) : sites.length === 0 ? (
            <p className="px-3 py-4 text-sm text-muted-foreground">No sites yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {sites.map(s => (
                <li key={s.uid} className="flex items-center justify-between gap-3 px-3 py-2.5">
                  <span className="min-w-0 truncate text-sm text-foreground">{s.name}</span>
                  <Badge variant="outline" className="flex-shrink-0">{statusLabel(s.status)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {summary && (
        <p className="text-center text-xs text-muted-foreground">{updatedLabel(summary.fetchedAt, now)}</p>
      )}
    </div>
  )
}

export default MobileOverview
