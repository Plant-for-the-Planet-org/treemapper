'use client'

import { track } from '@/lib/analytics/client'
import { useEffect, useState } from 'react'
import { Loader2, Users, X } from 'lucide-react'
import { toast } from 'react-toastify'
import { useUserStore } from '@shared-core/store/useUserStore'
import { useToken } from '@/context/useTokenContext'
import { getDomainJoinMatch, joinProjectByDomain } from '@shared-core/fetchApi/api.fetch'
import { Button } from '@/components/ui/button'
import {
  DomainJoinMatch,
  dismissDomainJoin,
  hadNoDomainJoinMatch,
  isDomainJoinDismissed,
  rememberNoDomainJoinMatch,
} from '@/lib/domainJoin'

// Offers the project behind the user's email domain to someone who reached the
// dashboard without being on a team: typically a user whose only project is the
// personal one the mobile app made while syncing unassigned data. Brand-new
// users never get here; they see the same offer as a card on /onboard.
//
// The server decides who qualifies. This asks once per browser session, stays
// quiet after "Not now", and hides while impersonating, since joining a project
// on someone else's behalf is not what the banner is for.
export default function DomainJoinBanner() {
  const user = useUserStore(state => state.user)
  const { accessToken } = useToken()
  const [match, setMatch] = useState<DomainJoinMatch | null>(null)
  const [joining, setJoining] = useState(false)

  const impersonating = !!(user as { impersonated?: boolean } | null)?.impersonated
  const userKey = user?.uid || ''

  useEffect(() => {
    if (!accessToken || !userKey || impersonating) return
    if (hadNoDomainJoinMatch(userKey)) return

    let cancelled = false
    getDomainJoinMatch(accessToken)
      .then(res => {
        if (cancelled || res?.statusCode !== 200) return
        const found: DomainJoinMatch | null = res.data?.match ?? null
        if (!found) {
          rememberNoDomainJoinMatch(userKey)
          return
        }
        if (!isDomainJoinDismissed(userKey, found.projectUid)) setMatch(found)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [accessToken, userKey, impersonating])

  if (!match || impersonating) return null

  const handleJoin = async () => {
    setJoining(true)
    try {
      const res = await joinProjectByDomain(accessToken, match.projectUid)
      if (res?.statusCode === 200) {
        track('invite_accepted', { role: res.data?.projectRole ?? 'contributor', via: 'domain' })
        // A full load, so the stores pick up the new project and default.
        window.location.replace(`/project/${match.projectUid}/overview`)
        return
      }
      if (res?.code === 'domain_join_not_available') setMatch(null)
      toast.error(res?.message || 'Could not join the project. Please try again.')
    } catch {
      toast.error('Could not join the project. Please try again.')
    }
    setJoining(false)
  }

  const handleDismiss = () => {
    dismissDomainJoin(userKey, match.projectUid)
    setMatch(null)
  }

  return (
    <div className="flex flex-shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-green-200 bg-green-50 px-4 py-2 text-sm text-green-950">
      <div className="flex min-w-0 items-center gap-2">
        <Users size={16} className="flex-shrink-0 text-[#007A49]" />
        <span>
          People with an <span className="font-semibold">@{match.domain}</span> email can join{' '}
          <span className="font-semibold">{match.projectName}</span>. You will join as a contributor.
        </span>
      </div>
      <div className="flex items-center gap-1.5">
        <Button size="sm" className="bg-[#007A49] hover:bg-[#006039]" onClick={handleJoin} disabled={joining}>
          {joining && <Loader2 size={14} className="mr-1.5 animate-spin" />}
          Join project
        </Button>
        <Button size="sm" variant="ghost" onClick={handleDismiss} disabled={joining} className="text-green-900 hover:bg-green-100">
          <X size={14} className="mr-1" />
          Not now
        </Button>
      </div>
    </div>
  )
}
