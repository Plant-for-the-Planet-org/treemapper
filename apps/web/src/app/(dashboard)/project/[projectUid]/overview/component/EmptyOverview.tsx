'use client'

// The phone overview of a project with nothing recorded yet. Phones only: wider
// screens keep the normal cards, chart and map.

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Sprout } from 'lucide-react'
import useProjectStore from '@shared-core/store/useProjectStore'
import { Button } from '@/components/ui/button'
import { canWriteToProject } from '@/lib/projectAccess'
import { projectHref } from '@/lib/projectRoutes'
import { mobilePlatform, openAddTreeInApp } from '@/lib/openInApp'

// Shorter labels than the cards the values come from.
const LABELS: Record<string, string> = {
  'Trees Planted': 'Trees planted',
  'Species Planted': 'Species',
  'Restoration Area': 'Restoration area',
  'Active Contributors': 'Active contributors',
}

const EmptyOverview = ({ stats }: { stats: { title: string; value: string | number }[] }) => {
  const router = useRouter()
  const project = useProjectStore(state => state.selectedProject)
  // An observer cannot add trees, so they are not asked to.
  const canAdd = canWriteToProject(project?.userRole)

  // The web form is for anyone without the app: a computer, or a phone where the
  // app is not installed. Loaded ahead, so it opens at once.
  const webForm = project && canAdd ? projectHref(project.uid, 'new-intervention') : null
  useEffect(() => {
    if (webForm) router.prefetch(webForm)
  }, [webForm, router])

  const addFirstTree = () => {
    if (!project || !webForm) return
    const openWebForm = () => router.push(webForm)
    const platform = mobilePlatform()
    if (platform) openAddTreeInApp(project.uid, platform, openWebForm)
    else openWebForm()
  }

  return (
    <div className="flex flex-col items-center px-4 pb-6 pt-8 text-center">
      <div className="flex size-16 items-center justify-center rounded-full bg-green-50">
        <Sprout size={28} className="text-[#007A49]" />
      </div>
      <h2 className="mt-4 text-xl font-semibold text-foreground">No data yet</h2>
      <p className="mt-1.5 max-w-[290px] text-base text-foreground/80">
        {canAdd
          ? 'Add your first trees in the app. Your dashboard fills up as you work.'
          : 'This page fills up when your team adds trees in the app.'}
      </p>

      <div className="mt-6 grid w-full grid-cols-2 gap-2 text-left">
        {stats.map(stat => (
          <div key={stat.title} className="min-w-0 rounded-[8px] border border-border bg-muted/50 px-3 py-2.5">
            <p className="truncate text-xl font-semibold text-foreground">{stat.value}</p>
            <p className="text-sm text-foreground/80">{LABELS[stat.title] ?? stat.title}</p>
          </div>
        ))}
        <div className="col-span-2 flex h-16 items-center justify-center rounded-[8px] border border-dashed border-border px-3 text-center text-sm text-foreground/80">
          Your monthly chart shows here
        </div>
      </div>

      {canAdd && (
        <Button
          onClick={addFirstTree}
          className="mt-4 h-12 w-full rounded-full bg-[#007A49] text-base font-semibold text-white hover:bg-[#006040]"
        >
          Add your first tree
        </Button>
      )}
    </div>
  )
}

export default EmptyOverview
