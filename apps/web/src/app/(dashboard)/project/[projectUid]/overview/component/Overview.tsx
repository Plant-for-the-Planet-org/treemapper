'use client'

import { useEffect, useState } from 'react'
import { ChevronLeft, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import StatCardsContainer, { type OverviewKpiSummary } from './StatCardsContainer'
import MobileOverview, { MobileProjectPicker } from './MobileOverview'
import RecentAdditionsComponent from './RecentAdditionsComponent'
import useProjectStore from '@shared-core/store/useProjectStore'
import { useToken } from '@/context/useTokenContext'
import ProjectMap from './GlobalMap'

const Overview = () => {
    const [panelOpen, setPanelOpen] = useState(false)
    const [activityCount, setActivityCount] = useState(0)
    const selectedProjectUid = useProjectStore(state => state.selectedProject?.uid)
    const selectedProject = useProjectStore(state => state.selectedProject)
    const projectRole = useProjectStore(state => state.selectedProject?.userRole)
    const router = useRouter()
    const { accessToken } = useToken()
    // null until the width is known, so a phone never mounts the map (and
    // fetches its data) for one frame before switching to the phone view.
    // 768px matches Tailwind's md, which the classes below use.
    const [isDesktop, setIsDesktop] = useState<boolean | null>(null)
    useEffect(() => {
        const mql = window.matchMedia('(min-width: 768px)')
        const update = () => setIsDesktop(mql.matches)
        update()
        mql.addEventListener('change', update)
        return () => mql.removeEventListener('change', update)
    }, [])
    const [summary, setSummary] = useState<OverviewKpiSummary | null>(null)

    const isAdminOrOwner = projectRole === 'admin' || projectRole === 'owner'

    return (
        // min-h: on a short screen the map would otherwise shrink to a thin
        // strip under the stat cards and monthly chart; past this height the page
        // scrolls instead.
        // Phones get no map at all, so there the page simply scrolls.
        <div className="w-full h-full flex flex-col overflow-y-auto md:overflow-hidden md:min-h-[711px]">
            {/* Phone only: switch project */}
            <div className="flex-shrink-0 md:hidden">
                <MobileProjectPicker />
            </div>

            {/* Stats — visible to all project members */}
            <div className="flex-shrink-0">
                <StatCardsContainer setTotalTrees={() => {}} onSummary={setSummary} />
            </div>

            {/* Phone only: interventions, sites, last upload, site list. Not for a
                project with no data, where the cards above say so instead. */}
            {isDesktop === false && !summary?.isEmpty && (
                <div className="flex-shrink-0 md:hidden">
                    <MobileOverview summary={summary} token={accessToken} />
                </div>
            )}

            {/* Map + (admin/owner-only) live-activity panel — side by side.
                Horizontal padding matches the stat cards (px-4). The gap is only
                applied when the live-activity panel is open, so when it's closed
                the map wrapper spans the full row and the left/right columns
                (calc(25% - 9px)) line up exactly with the stat-card grid. */}
            {/* Hidden on phones, and not mounted there either, so the map and
                its data never load on a small screen. */}
            <div className={cn('hidden md:flex flex-1 overflow-hidden px-4 pb-4 pt-1', panelOpen && 'gap-3')}>
                {/* Map */}
                <div className="flex-1 overflow-hidden">
                    {selectedProjectUid && isDesktop ? (
                        <ProjectMap
                            projectId={selectedProjectUid}
                            token={accessToken}
                            mapTopRight={isAdminOrOwner && !panelOpen ? (
                                <Button
                                    variant="outline"
                                    onClick={() => setPanelOpen(true)}
                                    className="h-10 rounded-lg bg-background shadow-sm border-border font-medium gap-2 px-3"
                                >
                                    <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                                    Live activity
                                    <ChevronLeft size={16} className="text-muted-foreground" />
                                </Button>
                            ) : undefined}
                        />
                    ) : null}
                </div>

                {/* Recent interventions / live-activity — admin & owner only */}
                {isAdminOrOwner && isDesktop && (
                    <div
                        className={cn(
                            'flex-shrink-0 transition-[width] duration-300 overflow-hidden',
                            panelOpen ? 'w-[220px] lg:w-[280px]' : 'w-0'
                        )}
                    >
                        <div className="w-[220px] lg:w-[280px] h-full flex flex-col rounded-2xl bg-card text-card-foreground border border-border">
                            {/* Panel header */}
                            <div className="flex items-center justify-between px-4 py-2.5 border-b border-border flex-shrink-0">
                                <div className="flex items-center gap-1.5">
                                    <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
                                    <span className="text-xs font-semibold text-foreground">Recent interventions</span>
                                    {activityCount > 0 && (
                                        <Badge variant="secondary">{activityCount}</Badge>
                                    )}
                                </div>
                                <Button
                                    variant="ghost"
                                    size="icon-xs"
                                    onClick={() => setPanelOpen(false)}
                                    className="text-muted-foreground"
                                >
                                    <X size={13} />
                                </Button>
                            </div>

                            {/* Content */}
                            <div className="flex-1 overflow-hidden">
                                <RecentAdditionsComponent onTotalChange={setActivityCount} />
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    )
}

export default Overview
