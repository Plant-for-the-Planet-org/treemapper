'use client'

import { useCallback, useEffect, useState } from 'react'
import { AlertCircle, Bell, Loader2 } from 'lucide-react'
import { toast } from 'react-toastify'
import { getRemeasurement, updateRemeasurement } from '@shared-core/fetchApi/api.fetch'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'

interface Overview {
  enabled: boolean
  everyMonths: number
  sites: { uid: string; name: string; everyMonths: number | null; due: number }[]
  dueWithoutSite: number
  due: number
  people: number
  reachable: number
}

type Changes = Parameters<typeof updateRemeasurement>[2]

// Mirrors REMEASUREMENT_MONTHS on the server.
const FREQUENCIES = [
  { months: 1, label: 'Every month' },
  { months: 3, label: 'Every 3 months' },
  { months: 6, label: 'Every 6 months' },
  { months: 12, label: 'Every year' },
  { months: 24, label: 'Every 2 years' },
]
const FOLLOW = 'follow'
const NEVER = 0

const count = (n: number, one: string, many: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

// When trees are measured again. Every change is saved at once, and the server
// answers with the new counts.
export default function RemeasurementSettings({
  projectUid,
  accessToken,
  canManage,
}: {
  projectUid: string
  accessToken: string
  canManage: boolean
}) {
  const [data, setData] = useState<Overview | null>(null)
  const [failed, setFailed] = useState(false)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    if (!projectUid || !accessToken || !canManage) return
    setFailed(false)
    const result = await getRemeasurement(accessToken, projectUid)
    if (result?.statusCode === 200 && result.data) setData(result.data)
    else setFailed(true)
  }, [projectUid, accessToken, canManage])

  useEffect(() => { load() }, [load])

  const save = async (changes: Changes) => {
    setSaving(true)
    try {
      const result = await updateRemeasurement(accessToken, projectUid, changes)
      if (result?.statusCode === 200 && result.data) {
        setData(result.data)
        toast.success('Saved')
      } else {
        toast.error(result?.message || 'Could not save')
      }
    } finally {
      setSaving(false)
    }
  }

  if (!canManage) {
    return <p className="text-sm text-muted-foreground">Only project owners and admins can see these settings.</p>
  }
  if (failed) {
    return (
      <Alert>
        <AlertCircle />
        <AlertDescription>
          Could not load the remeasurement settings.
          <Button variant="outline" size="sm" className="mt-2" onClick={load}>Try again</Button>
        </AlertDescription>
      </Alert>
    )
  }
  if (!data) return <Skeleton className="h-64 w-full" />

  const projectLabel = FREQUENCIES.find(f => f.months === data.everyMonths)?.label ?? ''
  const reach = data.reachable === data.people
    ? `${count(data.people, 'person', 'people')} can measure trees here.`
    : `${count(data.people, 'person', 'people')} can measure trees here. ${data.reachable} of them can get a push on their phone.`

  return (
    <div className="space-y-4">
      <Card className="py-0 gap-0 overflow-hidden">
        <CardContent className="p-5 space-y-5">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 flex-shrink-0">
              <Bell size={16} className="text-primary" />
            </div>
            <div className="flex-1">
              <h3 id="remeasurement-reminders" className="text-sm font-semibold text-foreground">Remind the team to measure trees again</h3>
              <p className="text-sm text-muted-foreground mt-0.5 max-w-xl leading-relaxed">
                When trees are due, everyone who can measure them gets one message on their phone, in the morning.
                There is no second message for the same trees. They stay marked on the map until someone measures them.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {saving && <Loader2 size={14} className="animate-spin text-muted-foreground" />}
              <Switch
                checked={data.enabled}
                disabled={saving}
                onCheckedChange={enabled => save({ enabled })}
                aria-labelledby="remeasurement-reminders"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
            <div>
              <p className="text-sm font-medium text-foreground">How often</p>
              <p className="text-sm text-muted-foreground">Counted from the last visit to a tree, or from its planting date.</p>
            </div>
            <Select value={String(data.everyMonths)} disabled={saving} onValueChange={v => save({ everyMonths: Number(v) })}>
              <SelectTrigger className="w-44" aria-label="How often trees are measured"><SelectValue /></SelectTrigger>
              <SelectContent>
                {FREQUENCIES.map(f => <SelectItem key={f.months} value={String(f.months)}>{f.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <p className="border-t border-border pt-5 text-sm text-foreground">
            {data.enabled
              ? <><span className="font-semibold">{count(data.due, 'tree is', 'trees are')} due now.</span> {reach}</>
              : <><span className="font-semibold">{count(data.due, 'tree', 'trees')} would be due now</span> if you turn this on. {reach}</>}
          </p>
        </CardContent>
      </Card>

      {data.sites.length > 0 && (
        <Card className="py-0 gap-0 overflow-hidden">
          <CardContent className="p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Sites</h3>
              <p className="text-sm text-muted-foreground mt-0.5">A site can have its own frequency.</p>
            </div>
            <div className="rounded-lg border border-border divide-y divide-border">
              {data.sites.map(site => (
                <div key={site.uid} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{site.name}</p>
                    <p className="text-xs text-muted-foreground">{count(site.due, 'tree', 'trees')} due</p>
                  </div>
                  <Select
                    value={site.everyMonths === null ? FOLLOW : String(site.everyMonths)}
                    disabled={saving}
                    onValueChange={v => save({ sites: [{ uid: site.uid, everyMonths: v === FOLLOW ? null : Number(v) }] })}
                  >
                    <SelectTrigger className="w-64" aria-label={`How often trees in ${site.name} are measured`}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={FOLLOW}>Same as project ({projectLabel.toLowerCase()})</SelectItem>
                      {FREQUENCIES.map(f => <SelectItem key={f.months} value={String(f.months)}>{f.label}</SelectItem>)}
                      <SelectItem value={String(NEVER)}>Never</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ))}
              {data.dueWithoutSite > 0 && (
                <div className="px-4 py-3">
                  <p className="text-sm font-medium text-foreground">Trees without a site</p>
                  <p className="text-xs text-muted-foreground">
                    {count(data.dueWithoutSite, 'tree', 'trees')} due. They follow the project.
                  </p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
