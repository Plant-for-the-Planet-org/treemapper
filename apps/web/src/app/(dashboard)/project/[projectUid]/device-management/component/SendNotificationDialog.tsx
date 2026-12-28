'use client'

import React, { useEffect, useState } from 'react'
import { Send, Bell, Smartphone, Users, Zap, Loader2 } from 'lucide-react'
import { toast } from 'react-toastify'
import { notifyProjectDevices } from '@shared-core/fetchApi/api.fetch'
import { useToken } from '@/context/useTokenContext'
import useProjectStore from '@shared-core/store/useProjectStore'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { errorMessage } from './helpers'
import type { NotifyResult, Priority } from './types'
import { track } from '@/lib/analytics/client'

// Kept a little under the point where Android and iOS start truncating.
const TITLE_MAX = 65
const MESSAGE_MAX = 240

// Matches the server's SendDeviceNotificationDto.
type Recipients = 'fleet' | 'selected'

export interface ComposePrefill {
  target?: Recipients
  // Required when target is 'selected'.
  deviceUids?: string[]
  // What to call this audience in the UI, e.g. a person's name.
  targetLabel?: string
  title?: string
  message?: string
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  prefill: ComposePrefill
  memberCount: number
  // Phones in the project a push can reach.
  reachableCount: number
  onSent: () => void
}

const SendNotificationDialog = ({ open, onOpenChange, prefill, memberCount, reachableCount, onSent }: Props) => {
  const [recipients, setRecipients] = useState<Recipients>('fleet')
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [priority, setPriority] = useState<Priority>('normal')
  const [sending, setSending] = useState(false)
  // The whole team takes a second click, because a send cannot be taken back.
  const [confirming, setConfirming] = useState(false)

  const selectedProject = useProjectStore(state => state.selectedProject)
  const { accessToken } = useToken()

  const prefillUids = prefill.deviceUids ?? []
  const hasSelection = prefillUids.length > 0

  // Reset to reflect the entry point: the fleet button, a single device, or the
  // "nudge outdated devices" link.
  useEffect(() => {
    if (open) {
      setRecipients(prefill.target ?? (hasSelection ? 'selected' : 'fleet'))
      setTitle((prefill.title ?? '').slice(0, TITLE_MAX))
      setMessage((prefill.message ?? '').slice(0, MESSAGE_MAX))
      setPriority('normal')
      setConfirming(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, prefill])

  const people = `${memberCount} ${memberCount === 1 ? 'member' : 'members'}`
  const phones = `${reachableCount} ${reachableCount === 1 ? 'phone' : 'phones'}`
  const recipientCount = recipients === 'fleet' ? memberCount : prefillUids.length
  const targetLabel = recipients === 'fleet'
    ? 'Whole team'
    : prefill.targetLabel ?? `${prefillUids.length} device${prefillUids.length !== 1 ? 's' : ''}`

  const canSend = title.trim().length > 0 && message.trim().length > 0
    && !sending && recipientCount > 0

  const handleSend = async () => {
    if (!selectedProject?.uid) {
      toast.error('No project selected')
      return
    }

    setSending(true)
    try {
      const response = await notifyProjectDevices(accessToken || '', selectedProject.uid, {
        title: title.trim(),
        message: message.trim(),
        priority,
        recipients,
        ...(recipients === 'selected' ? { deviceUids: prefillUids } : {}),
      })

      const result: NotifyResult | undefined = response?.data
      const statusCode = response?.statusCode ?? 200
      const code = response?.code

      // A rejected request: no notification was created. These are real HTTP
      // errors now, so customFetch has already turned them into this shape.
      if (statusCode >= 400) {
        toast.error(response?.message || 'Could not send the notification')
        return
      }

      // Everything below created the notification, so the list is refreshed
      // whichever way it went. What differs is only what the admin is told, and
      // that comes off `code`: push trouble is not an HTTP failure, so reading
      // the status alone reported every one of these as a clean send.
      onSent()

      switch (code) {
        // Nothing was reachable. Stale fleet counts make this reachable from a
        // dialog whose Send button looked enabled.
        case 'no_recipients':
          toast.warning(response?.message || 'There is nobody to send this to')
          return

        // Some phones have it, some do not. Not a failure worth resending.
        case 'notification_push_partial':
          track('push_notification_sent', { recipients, partial: true })
          toast.warning(response?.message || 'Some devices did not get the push')
          break

        case 'notification_push_failed':
          toast.error(
            response?.message
              || `Saved in the app for ${result?.usersNotified ?? 0} recipient(s), but push delivery failed.`,
          )
          break

        case 'notification_saved_no_push':
          toast.warning(
            `Saved in the app for ${result?.usersNotified ?? 0} recipient(s). Push delivery is not set up on this server.`,
          )
          break

        // Nobody has a phone a push can reach, but the message is there.
        case 'notification_in_app_only':
          toast.warning(response?.message || 'Saved in the app. No phone could get a push.')
          break

        default: {
          track('push_notification_sent', { recipients, partial: false })
          const inApp = result?.usersInAppOnly ?? 0
          toast.success(
            result
              ? `Sent to ${result.pushAccepted} device(s)${inApp > 0 ? `, ${inApp} member(s) see it in the app only` : ''}`
              : response?.message || 'Notification sent',
          )
        }
      }

      onOpenChange(false)
    } catch (err) {
      toast.error(errorMessage(err, 'Could not send the notification'))
    } finally {
      setSending(false)
    }
  }

  const RecipientButton = ({
    value, icon: Icon, label, sub, disabled,
  }: {
    value: Recipients; icon: React.ElementType; label: string; sub: string; disabled?: boolean
  }) => (
    <button
      type="button"
      onClick={() => {
        if (disabled) return
        setRecipients(value)
        setConfirming(false)
      }}
      disabled={disabled}
      className={cn(
        'flex-1 flex items-center gap-2 rounded-lg border px-3 py-2 text-left transition-colors',
        disabled && 'opacity-40 cursor-not-allowed',
        recipients === value
          ? 'border-[#007A49] bg-[#e6f1ec] dark:bg-green-900/20'
          : 'border-border hover:bg-muted/50',
      )}
    >
      <Icon size={16} className="text-[#007A49] flex-shrink-0" />
      <span className="min-w-0">
        <span className="block text-sm font-medium truncate">{label}</span>
        <span className="block text-[11px] text-gray-500 truncate">{sub}</span>
      </span>
    </button>
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[540px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="bg-green-50 p-1.5 rounded-lg">
              <Bell size={16} className="text-[#007A49]" />
            </span>
            Send push notification
          </DialogTitle>
          <DialogDescription>
            Everyone you send this to finds it in their notification list, in the
            app and here. People with notifications on also get it on their phone.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Recipients */}
          <div className="space-y-1.5">
            <Label className="text-xs text-gray-500">Recipients</Label>
            <div className="flex gap-2">
              <RecipientButton value="fleet" icon={Users} label="Whole team"
                sub={`${people}, ${phones} with push`} />
              <RecipientButton value="selected" icon={Smartphone}
                label={hasSelection ? targetLabel : 'Selected devices'}
                sub={hasSelection
                  ? `${prefillUids.length} device${prefillUids.length !== 1 ? 's' : ''}`
                  : 'None selected'}
                disabled={!hasSelection} />
            </div>
          </div>

          {/* Title */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="notif-title" className="text-xs text-gray-500">Title</Label>
              <span className="text-[11px] text-gray-400">{title.length}/{TITLE_MAX}</span>
            </div>
            <Input
              id="notif-title" value={title} maxLength={TITLE_MAX}
              placeholder="Please sync when on Wi-Fi"
              onChange={e => setTitle(e.target.value)}
            />
          </div>

          {/* Message */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="notif-message" className="text-xs text-gray-500">Message</Label>
              <span className="text-[11px] text-gray-400">{message.length}/{MESSAGE_MAX}</span>
            </div>
            <Textarea
              id="notif-message" value={message} maxLength={MESSAGE_MAX} rows={3}
              placeholder="Your device has interventions queued. Please open the app on Wi-Fi to upload them."
              onChange={e => setMessage(e.target.value)}
            />
          </div>

          {/* Priority */}
          <div className="space-y-1.5">
            <Label className="text-xs text-gray-500">Priority</Label>
            <div className="flex gap-2 max-w-[220px]">
              {(['normal', 'high'] as const).map(p => (
                <button
                  key={p} type="button" onClick={() => setPriority(p)}
                  className={cn(
                    'flex-1 inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-xs capitalize transition-colors',
                    priority === p
                      ? 'border-[#007A49] bg-[#e6f1ec] dark:bg-green-900/20 font-medium'
                      : 'border-border hover:bg-muted/50',
                  )}
                >
                  {p === 'high' && <Zap size={12} />}{p}
                </button>
              ))}
            </div>
          </div>

          {/* Preview */}
          {(title || message) && (
            <div className="space-y-1.5">
              <Label className="text-xs text-gray-500">Preview</Label>
              <div className="rounded-xl bg-gray-900 text-white px-3 py-2.5 flex items-start gap-2.5">
                <span className="bg-[#007A49] rounded-md p-1.5 flex-shrink-0">
                  <Bell size={14} className="text-white" />
                </span>
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wide text-gray-400">TreeMapper</p>
                  <p className="text-sm font-semibold truncate">{title || 'Title'}</p>
                  <p className="text-xs text-gray-300 line-clamp-2">{message || 'Message'}</p>
                </div>
              </div>
            </div>
          )}
        </div>

        {confirming && (
          <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
            This goes to all {people} of this project and to {phones} right away.
            It cannot be taken back.
          </p>
        )}

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => (confirming ? setConfirming(false) : onOpenChange(false))}
            disabled={sending}
          >
            {confirming ? 'Back' : 'Cancel'}
          </Button>
          <Button
            onClick={() => (recipients === 'fleet' && !confirming ? setConfirming(true) : handleSend())}
            disabled={!canSend} className="bg-[#007A49] hover:bg-green-700 text-white">
            {sending
              ? <Loader2 size={15} className="mr-1.5 animate-spin" />
              : <Send size={15} className="mr-1.5" />}
            {sending
              ? 'Sending...'
              : confirming
                ? 'Yes, send to everyone'
                : recipients === 'fleet'
                  ? `Send to ${people}`
                  : `Send to ${recipientCount} ${recipientCount === 1 ? 'device' : 'devices'}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default SendNotificationDialog
