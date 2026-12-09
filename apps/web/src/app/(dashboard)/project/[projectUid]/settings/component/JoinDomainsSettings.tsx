'use client'

import { useCallback, useEffect, useState } from 'react'
import { AtSign, Loader2, Plus, Trash2, Clock, CheckCircle2, XCircle } from 'lucide-react'
import { toast } from 'react-toastify'
import {
  getProjectJoinDomains,
  addProjectJoinDomain,
  removeProjectJoinDomain,
} from '@shared-core/fetchApi/api.fetch'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'

type JoinDomainStatus = 'pending' | 'approved' | 'rejected'

interface JoinDomain {
  uid: string
  domain: string
  status: JoinDomainStatus
  reviewNote: string | null
  reviewedAt: string | null
  createdAt: string
}

const STATUS: Record<JoinDomainStatus, { label: string; icon: typeof Clock; className: string }> = {
  pending: { label: 'Waiting for approval', icon: Clock, className: 'border-amber-300 bg-amber-50 text-amber-800' },
  approved: { label: 'Active', icon: CheckCircle2, className: 'border-green-300 bg-green-50 text-green-800' },
  rejected: { label: 'Rejected', icon: XCircle, className: 'border-red-300 bg-red-50 text-red-800' },
}

// A project's list of email domains. New users whose email is on an active
// domain are offered this project when they first sign in, and join as
// contributors with access to all sites. Every domain needs a TreeMapper
// superadmin's approval first; until then it matches nobody.
export default function JoinDomainsSettings({
  projectUid,
  accessToken,
  canManage,
}: {
  projectUid: string
  accessToken: string
  canManage: boolean
}) {
  const [domains, setDomains] = useState<JoinDomain[]>([])
  const [loading, setLoading] = useState(true)
  const [input, setInput] = useState('')
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!projectUid || !accessToken) return
    const result = await getProjectJoinDomains(accessToken, projectUid)
    if (result?.statusCode === 200 && Array.isArray(result.data)) {
      setDomains(result.data)
    }
    setLoading(false)
  }, [projectUid, accessToken])

  useEffect(() => { load() }, [load])

  const handleAdd = async (e?: React.FormEvent) => {
    e?.preventDefault()
    const value = input.trim()
    if (!value || adding) return
    setAdding(true)
    setError(null)
    try {
      const result = await addProjectJoinDomain(accessToken, projectUid, value)
      if (result?.statusCode === 200 && result.data) {
        setInput('')
        toast.success('Domain sent for approval')
        await load()
      } else {
        setError(result?.message || 'Could not add this domain')
      }
    } finally {
      setAdding(false)
    }
  }

  const handleRemove = async (domain: JoinDomain) => {
    setRemoving(domain.uid)
    try {
      const result = await removeProjectJoinDomain(accessToken, projectUid, domain.uid)
      if (result?.statusCode === 200) {
        setDomains(list => list.filter(d => d.uid !== domain.uid))
        toast.success(`${domain.domain} removed`)
      } else {
        toast.error(result?.message || 'Could not remove this domain')
      }
    } finally {
      setRemoving(null)
    }
  }

  return (
    <div className="space-y-4">
      <Card className="py-0 gap-0 overflow-hidden">
        <CardContent className="p-5 space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 flex-shrink-0">
              <AtSign size={16} className="text-primary" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-foreground">Join with email domain</h3>
              <p className="text-sm text-muted-foreground mt-0.5 max-w-xl leading-relaxed">
                New users who sign up with an email on one of these domains can join this project in one click.
                They join as contributors and can use all sites. A TreeMapper admin must approve each domain first.
              </p>
            </div>
          </div>

          {canManage && (
            <form onSubmit={handleAdd} className="space-y-1.5">
              <div className="flex gap-2">
                <Input
                  value={input}
                  onChange={e => { setInput(e.target.value); setError(null) }}
                  placeholder="school.org"
                  aria-label="Email domain"
                  className={cn('max-w-sm', error && 'border-destructive')}
                  disabled={adding}
                />
                <Button type="submit" disabled={adding || !input.trim()}>
                  {adding ? <Loader2 size={14} className="mr-1.5 animate-spin" /> : <Plus size={14} className="mr-1.5" />}
                  Add domain
                </Button>
              </div>
              {error
                ? <p className="text-xs text-destructive">{error}</p>
                : <p className="text-xs text-muted-foreground">Add each domain on its own, for example both school.org and students.school.org. Gmail, Outlook and other public providers are not allowed.</p>}
            </form>
          )}

          <div className="rounded-lg border border-border divide-y divide-border">
            {loading ? (
              <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
                <Loader2 size={14} className="animate-spin" /> Loading domains
              </div>
            ) : domains.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">No domains yet.</p>
            ) : (
              domains.map(domain => {
                const status = STATUS[domain.status]
                return (
                  <div key={domain.uid} className="flex items-center justify-between gap-3 p-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground font-mono truncate">@{domain.domain}</p>
                      {domain.status === 'rejected' && domain.reviewNote && (
                        <p className="text-xs text-muted-foreground mt-0.5">Reason: {domain.reviewNote}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <Badge variant="outline" className={cn('gap-1', status.className)}>
                        <status.icon size={12} />
                        {status.label}
                      </Badge>
                      {canManage && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove ${domain.domain}`}
                          disabled={removing === domain.uid}
                          onClick={() => handleRemove(domain)}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          {removing === domain.uid ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                        </Button>
                      )}
                    </div>
                  </div>
                )
              })
            )}
          </div>

          <p className="text-xs text-muted-foreground">
            Removing a domain stops new people from joining. People who already joined stay in the project.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
