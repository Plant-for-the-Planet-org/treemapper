'use client'

import { motion } from 'framer-motion'
import { ArrowRight, Loader2, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import type { DomainJoinMatch } from '@/lib/domainJoin'

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(word => word[0]?.toUpperCase() ?? '')
    .join('')
}

// Shown on first sign-in when the user's email domain belongs to a project
// (approved by a superadmin). One click joins as a contributor; the other
// button falls through to the normal "create your own project" onboarding.
export const JoinProjectCard = ({
  match,
  joining,
  error,
  onJoin,
  onSkip,
}: {
  match: DomainJoinMatch
  joining: boolean
  error: string | null
  onJoin: () => void
  onSkip: () => void
}) => (
  <motion.div
    initial={{ opacity: 0, y: 20 }}
    animate={{ opacity: 1, y: 0 }}
    exit={{ opacity: 0, y: -20 }}
    transition={{ duration: 0.3 }}
    className="space-y-8"
  >
    <div className="text-center space-y-2">
      <h1 className="text-3xl font-bold text-gray-900">Your team is already here</h1>
      <p className="text-gray-600">
        People with an <span className="font-medium text-gray-900">@{match.domain}</span> email can join this project.
      </p>
    </div>

    <Card className="max-w-xl mx-auto">
      <CardContent className="space-y-6">
        <div className="flex items-start gap-4">
          <div className="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-xl bg-[#007A49]/10 text-lg font-semibold text-[#007A49]">
            {initials(match.projectName) || 'P'}
          </div>
          <div className="min-w-0 space-y-1">
            <h2 className="text-xl font-semibold text-gray-900 truncate">{match.projectName}</h2>
            <p className="text-sm text-gray-500 truncate">{match.workspaceName}</p>
            <p className="flex items-center gap-1.5 text-sm text-gray-500">
              <Users className="h-4 w-4" />
              {match.memberCount === 1 ? '1 member' : `${match.memberCount} members`}
            </p>
          </div>
        </div>

        {match.projectDescription && (
          <p className="text-sm text-gray-600 leading-relaxed line-clamp-3">{match.projectDescription}</p>
        )}

        <p className="text-sm text-gray-600">
          You will join as a contributor, so you can add trees and other field data to all of the project&apos;s sites.
        </p>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          <Button className="sm:flex-1 bg-[#007A49] hover:bg-[#006039]" onClick={onJoin} disabled={joining}>
            {joining ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ArrowRight className="mr-2 h-4 w-4" />}
            Join {match.projectName}
          </Button>
          <Button variant="outline" className="sm:flex-1" onClick={onSkip} disabled={joining}>
            Create my own project instead
          </Button>
        </div>
      </CardContent>
    </Card>
  </motion.div>
)
