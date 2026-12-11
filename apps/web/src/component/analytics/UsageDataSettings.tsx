'use client'

import { Card, CardContent } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { setConsent } from '@/lib/analytics/client'
import { useAnalyticsConsent } from '@/hooks/useAnalyticsConsent'
import { PRIVACY_TERMS_URL } from './AnalyticsConsent'

/**
 * Profile page setting for the analytics answer given on the consent card.
 * Hidden when analytics is off for this deployment.
 */
export function UsageDataSettings() {
  const consent = useAnalyticsConsent()
  if (consent === 'unavailable') return null

  const linked = consent === 'granted'
  const status =
    consent === 'granted'
      ? 'Currently: linked to your account'
      : consent === 'denied'
        ? 'Currently: anonymous'
        : 'You have not chosen yet'

  return (
    <Card>
      <CardContent className="p-6">
        <div className="flex items-start justify-between gap-6">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-foreground">Usage data</h2>
            <p className="text-sm text-muted-foreground">
              TreeMapper collects usage data to see which features work well and where people get
              stuck. It never includes your photos, locations, notes or email. Link it to your
              account so we can fix problems you report and support your team, or keep it
              anonymous.{' '}
              <a
                href={PRIVACY_TERMS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 hover:text-foreground"
              >
                Read our privacy terms
              </a>
            </p>
            <p className="text-xs text-muted-foreground">{status}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2 pt-1">
            <Label htmlFor="usage-data-linked" className="text-sm">
              Link to my account
            </Label>
            <Switch
              id="usage-data-linked"
              checked={linked}
              onCheckedChange={checked => setConsent(checked ? 'granted' : 'denied', 'profile')}
            />
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
