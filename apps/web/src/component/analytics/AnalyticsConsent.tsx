'use client'

import { useEffect, useId } from 'react'
import { Check, ChartColumn, ExternalLink, EyeOff, UserRoundCheck, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useUserStore } from '@shared-core/store/useUserStore'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { setAnalyticsUser, setConsent } from '@/lib/analytics/client'
import { useAnalyticsConsent } from '@/hooks/useAnalyticsConsent'

export const PRIVACY_TERMS_URL = 'https://www.plant-for-the-planet.org/privacy-terms/'

const COUNTED = ['Pages you open', 'Buttons you click', 'Totals, like sites added']
const NEVER_COLLECTED = ['Photos', 'Locations', 'Notes or email']

// Escape and clicks outside must not close it: the only ways out are the two
// answers.
const keepOpen = (event: Event) => event.preventDefault()

// Focus the dialog itself, not its first button, so it is announced and
// neither answer starts out selected.
const focusDialog = (event: Event) => {
  event.preventDefault()
  if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus()
}

function Choice({
  icon: Icon,
  title,
  detail,
  onChoose,
}: {
  icon: LucideIcon
  title: string
  detail: string
  onChoose: () => void
}) {
  const detailId = useId()

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={onChoose}
        aria-describedby={detailId}
        className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full border-2 border-tm-green bg-background px-5 text-sm font-medium text-tm-green transition-colors hover:bg-tm-green hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tm-green/40 focus-visible:ring-offset-2"
      >
        <Icon className="size-4" aria-hidden />
        {title}
      </button>
      <p id={detailId} className="px-2 text-center text-xs leading-relaxed text-muted-foreground">
        {detail}
      </p>
    </div>
  )
}

/**
 * Keeps PostHog's identity in step with the signed-in user, and asks once
 * whether usage data may be linked to their account. Same question and facts
 * as the mobile app's AnalyticsConsentModal: a dialog that has to be answered.
 *
 * It has to be answered, not just shown, because nothing reaches PostHog
 * before an answer and the first day ends in full page loads (onboarding,
 * joining a project, making one). Events held in memory do not survive
 * those, so an ignorable prompt would lose the day-one funnel for exactly
 * the people who ignored it. See src/lib/analytics/client.ts.
 *
 * The two answers look the same on purpose: neither is styled as the one to
 * pick, and nothing is focused on open, so the choice is not nudged.
 *
 * Mounted once, in the root layout. Signed-out pages never show it.
 */
export function AnalyticsConsent() {
  const user = useUserStore(state => state.user)
  const consent = useAnalyticsConsent()

  useEffect(() => {
    setAnalyticsUser(
      user
        ? {
            uid: user.uid,
            country: user.country,
            type: user.type,
            locale: user.locale,
            impersonated: user.impersonated,
          }
        : null,
    )
  }, [user])

  const open = consent === 'pending' && !!user && !user.impersonated

  return (
    <Dialog open={open}>
      <DialogContent
        showCloseButton={false}
        className="gap-5 rounded-[16px] sm:max-w-[520px]"
        onOpenAutoFocus={focusDialog}
        onEscapeKeyDown={keepOpen}
        onPointerDownOutside={keepOpen}
        onInteractOutside={keepOpen}
      >
        <DialogHeader className="gap-2">
          <DialogTitle className="flex items-center gap-2.5 text-lg">
            <span className="bg-tm-green/10 p-1.5">
              <ChartColumn className="size-4 text-tm-green" aria-hidden />
            </span>
            Help us improve TreeMapper
          </DialogTitle>
          <DialogDescription>
            We count how TreeMapper is used, to see what works well and where people get stuck.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 divide-y divide-border border border-border sm:grid-cols-2 sm:divide-x sm:divide-y-0">
          <div className="p-4">
            <p className="mb-2.5 text-xs font-medium text-muted-foreground">What we count</p>
            <ul className="space-y-2 text-sm text-foreground">
              {COUNTED.map(item => (
                <li key={item} className="flex items-center gap-2">
                  <Check className="size-4 shrink-0 text-tm-green" aria-hidden />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div className="p-4">
            <p className="mb-2.5 text-xs font-medium text-muted-foreground">What we never collect</p>
            <ul className="space-y-2 text-sm text-foreground">
              {NEVER_COLLECTED.map(item => (
                <li key={item} className="flex items-center gap-2">
                  <X className="size-4 shrink-0 text-tm-green" aria-hidden />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="space-y-3">
          <p className="font-medium text-foreground">Can we link this data to your account?</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Choice
              icon={UserRoundCheck}
              title="Link to my account"
              detail="Helps us fix problems you report and support your team."
              onChoose={() => setConsent('granted', 'first_ask')}
            />
            <Choice
              icon={EyeOff}
              title="Keep anonymous"
              detail="Usage data is counted but never tied to you."
              onChoose={() => setConsent('denied', 'first_ask')}
            />
          </div>
        </div>

        <p className="text-xs text-muted-foreground">
          You can change this any time on your profile page.{' '}
          <a
            href={PRIVACY_TERMS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-foreground"
          >
            Read our privacy terms
            <ExternalLink className="size-3" aria-hidden />
          </a>
        </p>
      </DialogContent>
    </Dialog>
  )
}
