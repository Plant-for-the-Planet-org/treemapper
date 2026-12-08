'use client'

import { useEffect } from 'react'
import { useUserStore } from '@shared-core/store/useUserStore'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { setAnalyticsUser, setConsent } from '@/lib/analytics/client'
import { useAnalyticsConsent } from '@/hooks/useAnalyticsConsent'

export const PRIVACY_TERMS_URL = 'https://www.plant-for-the-planet.org/privacy-terms/'

// Escape and clicks outside must not close it: the only ways out are the two
// answers.
const keepOpen = (event: Event) => event.preventDefault()

/**
 * Keeps PostHog's identity in step with the signed-in user, and asks once
 * whether usage data may be linked to their account. Same question, words
 * and shape as the mobile app's AnalyticsConsentModal: a dialog that has to
 * be answered.
 *
 * It has to be answered, not just shown, because nothing reaches PostHog
 * before an answer and the first day ends in full page loads (onboarding,
 * joining a project, making one). Events held in memory do not survive
 * those, so an ignorable prompt would lose the day-one funnel for exactly
 * the people who ignored it. See src/lib/analytics/client.ts.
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
        onEscapeKeyDown={keepOpen}
        onPointerDownOutside={keepOpen}
        onInteractOutside={keepOpen}
      >
        <DialogHeader>
          <DialogTitle>Help us improve TreeMapper</DialogTitle>
          <DialogDescription>
            TreeMapper collects usage data to see which features work well and where people get
            stuck. This includes pages you open, buttons you click and counts like how many sites
            you added. It never includes your photos, locations, notes or email.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2 text-sm">
          <p className="font-medium text-foreground">
            Can we link this data to your TreeMapper account? This helps us fix problems you report
            and support your team.
          </p>
          <p className="text-muted-foreground">
            If you say no, usage data stays anonymous and is never tied to you. You can change this
            any time on your profile page.
          </p>
          <a
            href={PRIVACY_TERMS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block text-muted-foreground underline underline-offset-2 hover:text-foreground"
          >
            Read our privacy terms
          </a>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setConsent('denied', 'first_ask')}>
            Keep anonymous
          </Button>
          <Button onClick={() => setConsent('granted', 'first_ask')}>Link to my account</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
