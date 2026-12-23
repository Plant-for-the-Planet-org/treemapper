'use client'

import { useEffect } from 'react'
import dynamic from 'next/dynamic'
import { X, LandPlot } from 'lucide-react'
import { Button } from '@/components/ui/button'

// The overview map, loaded only when someone opens the full screen view, so
// the Sites page stays light.
const ProjectMap = dynamic(() => import('../../overview/component/GlobalMap'), { ssr: false })

interface Props {
  open: boolean
  onClose: () => void
  projectUid: string
  token: string
  site: { id: string; name: string; area?: string }
  canManageLandmarks?: boolean
}

// One site on a full screen map. It is the overview map, scoped to the site:
// only that site's interventions, the same list, filters, grid and detail pane.
export default function SiteMapFullscreen({ open, onClose, projectUid, token, site, canManageLandmarks }: Props) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      // Leave Escape to the browser while the map itself is in native full screen,
      // and to whatever inside the map already used it: a dialog, a menu, the
      // cell box, or a landmark being drawn. Closing then would lose that work.
      if (e.key === 'Escape' && !e.defaultPrevented && !document.fullscreenElement) onClose()
    }
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${site.name} map`}
      className="fixed inset-0 z-50 flex flex-col bg-background"
    >
      <div className="flex items-center gap-3 border-b border-border px-4 py-2.5">
        <LandPlot size={16} className="text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold text-foreground">{site.name}</h2>
          <p className="text-[11px] text-muted-foreground">Interventions in this site</p>
        </div>
        <Button variant="outline" size="sm" onClick={onClose} className="h-8 gap-1.5">
          <X size={14} />
          Close
        </Button>
      </div>
      <div className="min-h-0 flex-1 p-3">
        <ProjectMap
          key={site.id}
          projectId={projectUid}
          token={token}
          focusSiteUid={site.id}
          canManageLandmarks={canManageLandmarks}
        />
      </div>
    </div>
  )
}
