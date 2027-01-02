'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  Check,
  Code2,
  Copy,
  Eraser,
  ExternalLink,
  Eye,
  Globe,
  ImageIcon,
  ImagePlus,
  Info,
  Loader2,
  Lock,
  PencilLine,
  Upload,
  Users,
} from 'lucide-react'
import { getPublicPageSettings, updatePublicPageSettings } from '@shared-core/fetchApi/api.fetch'
import { toast } from 'react-toastify'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { LoadFailed } from '@/component/LoadFailed'
import { cdnUrl } from '@/lib/cdn'
import { cn } from '@/lib/utils'
import { revalidatePublicPage } from '@/components/public-page/revalidate'
import { THEMES } from '@/components/public-page/themes'
import {
  EMBED_BLOCK_IDS,
  EMBED_DEFAULT_BLOCKS,
  EMBED_HEIGHT_MESSAGE,
  EMBED_MAX_BLOCKS,
  embedPath,
  embedSnippet,
} from '@/components/public-page/embed'
import type { EmbedBlockId } from '@/components/public-page/embed'
import { isPublicPageImage } from '@/components/public-page/types'
import type { PublicPageTheme } from '@/components/public-page/types'
import {
  PUBLIC_PAGE_IMAGE_ACCEPT,
  uploadPublicPageImage,
} from '@/components/public-page/uploadImage'

/**
 * Impact Page settings for a project ("public page" in code).
 *
 * The only place a project's work can be put on a public URL, so the
 * consequential actions (publish, unpublish, showing names) ask first in a
 * dialog, while the cosmetic ones (theme, cover) save as soon as they change.
 *
 * Order on screen: publish, theme, cover, people, embed. Theme comes before
 * the cover because the cover only shows in two of the four themes, and the
 * embed comes last because it is long and not a setting.
 */

interface Settings {
  enabled: boolean
  theme: PublicPageTheme
  geoDetail: string
  showContributorNames: boolean
  /** A cover chosen for the Impact Page. Null means pick one automatically. */
  coverImage: string | null
  /** The cover the page uses when none is chosen. Read only, null when there is no photo. */
  automaticCover?: string | null
}

/** One row of the project gallery, as the settings page loads it. */
export interface ProjectGalleryImage {
  uid: string
  filename: string
  originalName?: string | null
  isPrivate?: boolean | null
}

const DEFAULTS: Settings = {
  enabled: false,
  theme: 'full',
  geoDetail: 'site',
  showContributorNames: false,
  coverImage: null,
}

/**
 * One toast id for every save on this screen. A new message replaces the one
 * on screen instead of stacking a second and third under it.
 */
const TOAST_ID = 'impact-page-settings'

function notify(kind: 'success' | 'error', message: string) {
  if (toast.isActive(TOAST_ID)) {
    toast.update(TOAST_ID, { render: message, type: kind, autoClose: 3000 })
  } else {
    toast[kind](message, { toastId: TOAST_ID, autoClose: 3000 })
  }
}

export const PublicPageSection = ({
  accessToken,
  projectUid,
  projectSlug,
  canEdit,
  projectImages = [],
}: {
  accessToken: string
  projectUid: string
  /** Falls back to the uid, which the public route also resolves. */
  projectSlug?: string | null
  canEdit: boolean
  /** The project's gallery, offered as cover choices. */
  projectImages?: ProjectGalleryImage[]
}) => {
  const [settings, setSettings] = useState<Settings>(DEFAULTS)
  const [state, setState] = useState<'loading' | 'ready' | 'failed' | 'denied'>('loading')
  const [attempt, setAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  // Goes up once the public page is rebuilt, so the widget preview reloads.
  const [rebuilds, setRebuilds] = useState(0)
  const [confirm, setConfirm] = useState<'publish' | 'unpublish' | 'names' | null>(null)
  const [namesSaved, setNamesSaved] = useState(false)
  const namesSavedTimer = useRef<number | undefined>(undefined)
  const embedCard = useRef<HTMLDivElement>(null)

  const slug = projectSlug || projectUid
  const path = `/p/${slug}`
  const publicUrl = typeof window === 'undefined' ? path : `${window.location.origin}${path}`

  useEffect(() => {
    let active = true
    const load = async () => {
      if (!projectUid || !accessToken) return
      setState('loading')
      const result = await getPublicPageSettings(accessToken, projectUid).catch(() => null)
      if (!active) return
      // Never fall back to the defaults here: they say "not published", also
      // for a page that is live.
      if (result?.statusCode === 200 && result.data) {
        setSettings({ ...DEFAULTS, ...result.data })
        setState('ready')
      } else {
        setState(result?.statusCode === 403 ? 'denied' : 'failed')
      }
    }
    load()
    return () => {
      active = false
    }
  }, [accessToken, projectUid, attempt])

  useEffect(() => () => window.clearTimeout(namesSavedTimer.current), [])

  /**
   * Saves one change. Pass a message to confirm with a toast, or null when
   * the control shows its own "Saved" mark. Returns whether it worked.
   */
  const save = useCallback(
    async (changes: Partial<Settings>, successMessage: string | null): Promise<boolean> => {
      if (!canEdit) {
        notify('error', 'Only a project owner or admin can change this.')
        return false
      }
      const previous = settings
      // Optimistic, because a toggle that lags behind the pointer reads as
      // broken. Rolled back on failure so the screen never lies about what
      // is published.
      setSettings((current) => ({ ...current, ...changes }))
      setSaving(true)
      try {
        const result = await updatePublicPageSettings(accessToken, projectUid, changes)
        if (result?.statusCode !== 200) throw new Error(result?.message || 'Request failed')
        if (result.data) setSettings((current) => ({ ...current, ...result.data }))
        if (successMessage) notify('success', successMessage)
        // The public URL is served from a static cache. Ask Next to rebuild it
        // now, so a page that was just switched on (or off, or re-themed) shows
        // the change immediately instead of on the next timed revalidation.
        // Fire-and-forget: the save already succeeded, and the timer is the
        // fallback if this call is lost.
        void revalidatePublicPage(projectUid, slug).then(() => setRebuilds((n) => n + 1))
        return true
      } catch {
        setSettings(previous)
        notify('error', 'Could not save. Nothing was changed.')
        return false
      } finally {
        setSaving(false)
      }
    },
    [accessToken, canEdit, projectUid, settings, slug],
  )

  const saveNames = async (next: boolean) => {
    setConfirm(null)
    const ok = await save({ showContributorNames: next }, null)
    if (!ok) return
    setNamesSaved(true)
    window.clearTimeout(namesSavedTimer.current)
    namesSavedTimer.current = window.setTimeout(() => setNamesSaved(false), 2000)
  }

  if (state === 'failed') {
    return (
      <LoadFailed
        title="Could not load the Impact Page settings"
        onRetry={() => setAttempt((n) => n + 1)}
        className="rounded-xl border"
      />
    )
  }

  if (state === 'denied') {
    return (
      <Alert>
        <Lock size={14} />
        <AlertDescription>Only a project owner or admin can see these settings.</AlertDescription>
      </Alert>
    )
  }

  if (state === 'loading') {
    return (
      <Card className="flex items-center justify-center py-16">
        <Loader2 size={18} className="animate-spin text-muted-foreground" />
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      <header className="space-y-1 pb-1">
        <h2 className="text-lg font-semibold text-foreground">Impact Page</h2>
        <p className="text-sm text-muted-foreground max-w-[65ch]">
          A public page that shows your project&apos;s results. Publish it to share one link with
          funders, or embed it on your website.
        </p>
      </header>

      {!canEdit ? (
        <Alert>
          <Lock size={14} />
          <AlertDescription>Only a project owner or admin can change these settings.</AlertDescription>
        </Alert>
      ) : null}

      <PublishCard
        enabled={settings.enabled}
        canEdit={canEdit}
        saving={saving}
        publicUrl={publicUrl}
        path={path}
        previewHref={`/preview/${projectUid}/${settings.theme}`}
        onPublish={() => setConfirm('publish')}
        onUnpublish={() => setConfirm('unpublish')}
        onShowEmbed={() => embedCard.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
      />

      <ThemeCard
        projectUid={projectUid}
        theme={settings.theme}
        disabled={!canEdit || saving}
        onChoose={(id, label) => save({ theme: id }, `Theme set to ${label}.`)}
      />

      <CoverCard
        accessToken={accessToken}
        coverImage={settings.coverImage}
        automaticCover={settings.automaticCover ?? null}
        projectImages={projectImages}
        disabled={!canEdit || saving}
        onSave={(coverImage, message) => save({ coverImage }, message)}
      />

      <Card className="py-0 gap-0 overflow-hidden">
        <div className="px-5 py-4 flex items-center gap-2.5 border-b border-border">
          <Users size={14} className="text-primary" />
          <h3 className="text-sm font-semibold text-foreground">People and privacy</h3>
        </div>

        <div className="px-5">
          <div className="flex items-center justify-between gap-6 py-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-medium">Show contributor names</span>
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        aria-label="More about contributor names"
                        className="text-muted-foreground hover:text-foreground"
                      >
                        <Info size={14} />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent className="max-w-[280px]">
                      Joining a project is not consent to appear on a public page, so ask your
                      team first. Members who marked their profile private are always left out.
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
                <span
                  aria-live="polite"
                  className={cn(
                    'inline-flex items-center gap-1 text-xs text-primary transition-opacity',
                    namesSaved ? 'opacity-100' : 'opacity-0',
                  )}
                >
                  <Check size={12} />
                  Saved
                </span>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {settings.showContributorNames
                  ? 'On: full names are shown, except private profiles'
                  : 'Off: the page shows only how many people took part'}
                . Used by the team block, which Story and Academy have. You can add it to the other
                themes.
              </p>
            </div>
            <Switch
              checked={settings.showContributorNames}
              disabled={!canEdit || saving}
              // Full names on the open internet: ask first. Hiding them needs no question.
              onCheckedChange={(next) => (next ? setConfirm('names') : saveNames(false))}
              aria-label="Show contributor names"
            />
          </div>

          <div className="flex items-center gap-2 border-t border-border py-3.5 text-xs text-muted-foreground">
            <Lock size={13} className="shrink-0" />
            Exact tree locations are never published. The map shows site boundaries only.
          </div>
        </div>
      </Card>

      <div ref={embedCard} className="scroll-mt-4">
        <EmbedCard slug={slug} enabled={settings.enabled} rebuilds={rebuilds} />
      </div>

      <Dialog open={confirm === 'publish'} onOpenChange={(open) => !open && setConfirm(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Ready to go public?</DialogTitle>
            <DialogDescription>Anyone with the link will see this page.</DialogDescription>
          </DialogHeader>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {[
              'Only approved records appear',
              'Site boundaries only, never tree positions',
              'Survival is shown honestly',
              settings.showContributorNames
                ? 'Full names of contributors are shown, except private profiles'
                : 'Only the number of contributors, no names or initials',
            ].map((line) => (
              <li key={line} className="flex items-start gap-2">
                <Check size={15} className="mt-0.5 shrink-0 text-primary" />
                {line}
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            Search engines can find the page once it&apos;s live.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button
              disabled={saving}
              onClick={async () => {
                setConfirm(null)
                await save({ enabled: true }, 'Your Impact Page is live.')
              }}
            >
              Publish Impact Page
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirm === 'names'} onOpenChange={(open) => !open && setConfirm(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Show full names?</DialogTitle>
            <DialogDescription>
              {settings.enabled
                ? 'Your page is live, so the names and photos of your team are public right away.'
                : 'The names and photos of your team become public once you publish the page.'}
            </DialogDescription>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Ask your team first. Joining a project is not a yes to appear on a public page. For
            children, a parent or guardian must agree. Private profiles show as initials.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button disabled={saving} onClick={() => saveNames(true)}>
              Everyone agreed, show names
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirm === 'unpublish'} onOpenChange={(open) => !open && setConfirm(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Unpublish Impact Page?</DialogTitle>
            <DialogDescription>
              The link and any website embeds will stop working. You can publish again anytime.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={saving}
              onClick={async () => {
                setConfirm(null)
                await save({ enabled: false }, 'Impact Page unpublished.')
              }}
            >
              Unpublish
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/* ---------------------------------------------------------------- Publish */

function PublishCard({
  enabled,
  canEdit,
  saving,
  publicUrl,
  path,
  previewHref,
  onPublish,
  onUnpublish,
  onShowEmbed,
}: {
  enabled: boolean
  canEdit: boolean
  saving: boolean
  publicUrl: string
  path: string
  previewHref: string
  onPublish: () => void
  onUnpublish: () => void
  onShowEmbed: () => void
}) {
  const [copied, setCopied] = useState(false)

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      notify('error', 'Could not copy. Select the link and copy it by hand.')
    }
  }

  return (
    <Card className="gap-0 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Globe size={18} className="text-primary" />
          <h3 className="text-base font-semibold text-foreground">Your page</h3>
        </div>
        <StatusChip live={enabled} />
      </div>

      {enabled ? (
        <>
          <p className="mt-2.5 mb-3 text-sm text-muted-foreground">
            Your page is live. Share the link with funders and partners.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              readOnly
              value={publicUrl}
              onFocus={(event) => event.currentTarget.select()}
              className="min-w-[200px] flex-1 font-mono text-[13px]"
              aria-label="Impact Page link"
            />
            <Button variant="outline" onClick={copyLink}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? 'Copied' : 'Copy link'}
            </Button>
            <Button variant="outline" asChild>
              <a href={path} target="_blank" rel="noopener noreferrer">
                <ExternalLink size={14} />
                Open
              </a>
            </Button>
            {canEdit ? (
              <Button asChild>
                <a href={previewHref} target="_blank" rel="noopener noreferrer">
                  <PencilLine size={14} />
                  Edit page
                </a>
              </Button>
            ) : null}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <button
              type="button"
              onClick={onShowEmbed}
              className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
            >
              <Code2 size={14} />
              Add to your website
            </button>
            {canEdit ? (
              <button
                type="button"
                disabled={saving}
                onClick={onUnpublish}
                className="text-sm text-muted-foreground hover:text-destructive hover:underline disabled:opacity-50"
              >
                Unpublish
              </button>
            ) : null}
          </div>
        </>
      ) : (
        <>
          <div className="mt-3 mb-4 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Check size={14} className="text-primary" />
              Only approved records
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Lock size={14} className="text-primary" />
              Exact tree locations stay private
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <a href={previewHref} target="_blank" rel="noopener noreferrer">
                <Eye size={14} />
                {canEdit ? 'Preview and edit' : 'Preview page'}
              </a>
            </Button>
            <Button disabled={!canEdit || saving} onClick={onPublish}>
              {saving ? <Loader2 size={14} className="animate-spin" /> : null}
              Publish
            </Button>
          </div>
        </>
      )}
    </Card>
  )
}

function StatusChip({ live }: { live: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
        live ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground',
      )}
    >
      <span
        className={cn('h-[7px] w-[7px] rounded-full', live ? 'bg-primary' : 'bg-muted-foreground/60')}
      />
      {live ? 'Live' : 'Not published'}
    </span>
  )
}

/* ------------------------------------------------------------------ Theme */

/**
 * What the settings card says about each theme. Shorter and plainer than
 * `THEMES[id].description`, which is written for the layout editor; the label
 * still comes from `THEMES` so a rename lands in both places.
 */
const THEME_CARDS: Record<
  PublicPageTheme,
  { bestFor: string; blurb: string; recommended?: boolean; sketch: React.ReactNode }
> = {
  report: {
    bestFor: 'Best for funders',
    blurb: 'All the numbers and tables. Easy to print and download.',
    sketch: (
      <>
        <Bar className="h-1.5 w-1/2" />
        <div className="grid grid-cols-3 gap-[3px]">
          <Bar className="h-3" />
          <Bar className="h-3" />
          <Bar className="h-3" />
        </div>
        <Bar className="h-[5px]" />
        <Bar className="h-[5px]" />
        <Bar className="h-[5px] w-4/5" />
      </>
    ),
  },
  story: {
    bestFor: 'Best for social media',
    blurb: 'One big number, a map and real photos.',
    sketch: (
      <>
        <Photo className="h-[30px]" />
        <Bar className="h-2.5 w-2/5" />
        <div className="grid grid-cols-2 gap-[3px]">
          <Bar className="h-3.5" />
          <Bar className="h-3.5" />
        </div>
      </>
    ),
  },
  full: {
    bestFor: 'Best for most projects',
    blurb: 'The story first, all the numbers below.',
    recommended: true,
    sketch: (
      <>
        <Photo className="h-[22px]" />
        <Bar className="h-2 w-2/5" />
        <div className="grid grid-cols-3 gap-[3px]">
          <Bar className="h-2.5" />
          <Bar className="h-2.5" />
          <Bar className="h-2.5" />
        </div>
        <Bar className="h-[5px]" />
      </>
    ),
  },
  academy: {
    bestFor: 'Best for schools and kids',
    blurb: 'Big text, simple words, team and species cards.',
    sketch: (
      <>
        <Photo className="h-[26px] rounded-[6px]" />
        <div className="grid grid-cols-2 gap-[3px]">
          <Bar className="h-4 rounded-[5px]" />
          <Bar className="h-4 rounded-[5px]" />
        </div>
      </>
    ),
  },
}

// Function declarations, not consts: THEME_CARDS above uses them at module load.
function Bar({ className }: { className?: string }) {
  return <div className={cn('rounded-[2px] bg-muted-foreground/20', className)} />
}
function Photo({ className }: { className?: string }) {
  return <div className={cn('rounded-[3px] bg-primary/25', className)} />
}

function ThemeCard({
  projectUid,
  theme,
  disabled,
  onChoose,
}: {
  projectUid: string
  theme: PublicPageTheme
  disabled: boolean
  onChoose: (id: PublicPageTheme, label: string) => void
}) {
  return (
    <Card className="gap-0 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold text-foreground">Theme</h3>
        <span className="text-[13px] text-muted-foreground">Pick the style that fits your reader</span>
      </div>

      <div className="mt-3.5 grid grid-cols-2 gap-2.5 md:grid-cols-4">
        {Object.values(THEMES).map((option) => {
          const active = theme === option.id
          const card = THEME_CARDS[option.id]
          return (
            // The chooser and the preview link are siblings, not nested. An
            // anchor inside a button is invalid HTML and leaves the keyboard
            // with two overlapping targets.
            <div
              key={option.id}
              className={cn(
                'flex flex-col rounded-[8px] border transition-colors',
                active ? 'border-primary ring-1 ring-primary bg-primary/5' : 'border-border',
              )}
            >
              <button
                type="button"
                disabled={disabled || active}
                onClick={() => onChoose(option.id, option.label)}
                aria-pressed={active}
                className={cn(
                  'flex flex-1 flex-col gap-1.5 rounded-t-[8px] p-3 text-left',
                  !active && !disabled && 'hover:bg-muted/50',
                  disabled && !active && 'cursor-not-allowed opacity-60',
                )}
              >
                <div
                  aria-hidden
                  className="mb-1 flex h-[72px] flex-col gap-1 overflow-hidden rounded-[6px] border border-border bg-background p-2"
                >
                  {card.sketch}
                </div>
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-semibold">{option.label}</span>
                  {card.recommended ? (
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                      Recommended
                    </span>
                  ) : null}
                </span>
                <span className="w-fit rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                  {card.bestFor}
                </span>
                <span className="text-xs leading-relaxed text-muted-foreground">{card.blurb}</span>
              </button>
              <a
                href={`/preview/${projectUid}/${option.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 border-t border-border px-3 py-2 text-xs text-primary hover:underline"
              >
                Preview and edit
                <ExternalLink size={11} />
              </a>
            </div>
          )
        })}
      </div>
    </Card>
  )
}

/* ------------------------------------------------------------------ Cover */

function CoverCard({
  accessToken,
  coverImage,
  automaticCover,
  projectImages,
  disabled,
  onSave,
}: {
  accessToken: string
  coverImage: string | null
  automaticCover: string | null
  projectImages: ProjectGalleryImage[]
  disabled: boolean
  onSave: (coverImage: string | null, message: string) => Promise<boolean>
}) {
  const [uploading, setUploading] = useState(false)
  const [picking, setPicking] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const chosen = isPublicPageImage(coverImage)
  const coverUrl = cdnUrl('project', chosen ? coverImage : automaticCover)
  // Only what the Impact Page is allowed to use: public gallery images whose
  // name passes the same rule the server checks a cover against.
  const choices = projectImages.filter(
    (image) => image.isPrivate !== true && isPublicPageImage(image.filename),
  )

  // Uploads first, then saves the filename as one settings change, so the
  // cover only changes once the file is actually in storage.
  const upload = async (file: File | undefined) => {
    if (!file) return
    setUploading(true)
    try {
      const filename = await uploadPublicPageImage(accessToken, file)
      await onSave(filename, 'Cover image updated.')
    } catch (error) {
      notify('error', error instanceof Error ? error.message : 'The upload failed. Try again.')
    } finally {
      setUploading(false)
      if (input.current) input.current.value = ''
    }
  }

  return (
    <Card className="gap-0 p-5">
      <h3 className="text-base font-semibold text-foreground">Cover image</h3>

      <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-start">
        <div className="relative flex aspect-video w-full shrink-0 items-center justify-center overflow-hidden rounded-[8px] bg-muted sm:w-[220px]">
          {coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- CDN host is not in the Next image allowlist
            <img src={coverUrl} alt="Current cover" className="h-full w-full object-cover" />
          ) : (
            <ImageIcon size={24} className="text-muted-foreground/60" />
          )}
          <span className="absolute bottom-2 left-2 rounded-full bg-background/90 px-2 py-0.5 text-[11px] text-muted-foreground">
            {chosen ? 'Your choice' : coverUrl ? 'Picked automatically' : 'No photo yet'}
          </span>
        </div>

        <div className="min-w-[200px] flex-1">
          <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
            The big photo at the top of your page. A wide photo from the field works best. Shown in
            the Story and Full themes.
          </p>
          <input
            ref={input}
            type="file"
            accept={PUBLIC_PAGE_IMAGE_ACCEPT}
            className="sr-only"
            onChange={(event) => upload(event.target.files?.[0])}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={disabled || uploading || choices.length === 0}
              onClick={() => setPicking(true)}
            >
              <ImagePlus size={14} />
              Pick from project images
            </Button>
            <Button
              variant="outline"
              disabled={disabled || uploading}
              onClick={() => input.current?.click()}
            >
              {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
              {uploading ? 'Uploading' : 'Upload photo'}
            </Button>
            {chosen ? (
              <Button
                variant="ghost"
                disabled={disabled || uploading}
                onClick={() => onSave(null, 'Back to the automatic cover.')}
              >
                Use automatic cover
              </Button>
            ) : null}
          </div>
          <p className="mt-2.5 text-xs text-muted-foreground">
            JPG, PNG, WebP or GIF, up to 10 MB. HEIC photos from an iPhone do not work.
            {choices.length === 0 ? ' To pick a project image, add one under General first.' : ''}
          </p>
        </div>
      </div>

      <Dialog open={picking} onOpenChange={setPicking}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Pick a cover</DialogTitle>
            <DialogDescription>
              From this project&apos;s images. Private images are not shown.
            </DialogDescription>
          </DialogHeader>
          <div className="grid max-h-[60vh] grid-cols-2 gap-2.5 overflow-y-auto sm:grid-cols-3">
            {choices.map((image) => {
              const active = image.filename === coverImage
              return (
                <button
                  key={image.uid}
                  type="button"
                  disabled={disabled}
                  onClick={async () => {
                    const ok = await onSave(image.filename, 'Cover image updated.')
                    if (ok) setPicking(false)
                  }}
                  className={cn(
                    'relative aspect-video overflow-hidden rounded-[8px] border-2',
                    active ? 'border-primary' : 'border-transparent hover:border-muted-foreground/40',
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- CDN host is not in the Next image allowlist */}
                  <img
                    src={cdnUrl('project', image.filename) ?? ''}
                    alt={image.originalName || 'Project image'}
                    className="h-full w-full object-cover"
                  />
                  {active ? (
                    <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                      <Check size={12} />
                    </span>
                  ) : null}
                </button>
              )
            })}
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  )
}

/* ------------------------------------------------------------------ Embed */

/**
 * Names and hints for the embed checklist. Plainer than the layout editor's
 * catalogue for two blocks ("Intro", "About the project"), which is what the
 * product review asked for.
 */
const EMBED_BLOCKS: Record<EmbedBlockId, { label: string; hint: string }> = {
  numbers: { label: 'Headline numbers', hint: 'Trees, hectares, sites, species, plots and contributors' },
  map: { label: 'Map', hint: 'Site boundaries only' },
  hero: { label: 'Intro', hint: 'Project name, main claim and where the work is' },
  narrative: { label: 'About the project', hint: 'A short text about how the work is recorded' },
  verification: { label: 'How it was checked', hint: 'Share of trees with GPS, photo and on-site capture' },
  photos: { label: 'Field photos', hint: 'Pictures from the field' },
  species: { label: 'Species', hint: 'What was planted' },
  monitoring: { label: 'Survival', hint: 'How many trees are still alive' },
  work: { label: 'Kind of work', hint: 'Types of restoration work' },
  timeline: { label: 'Timeline', hint: 'Work over time' },
  people: { label: 'The team', hint: 'Who did the work' },
  badges: { label: 'Badges', hint: 'Project badges' },
}

const PRESETS: Array<{ id: string; label: string; blocks: EmbedBlockId[] }> = [
  { id: 'numbers', label: 'Numbers only', blocks: ['numbers'] },
  { id: 'numbers-map', label: 'Numbers and map', blocks: EMBED_DEFAULT_BLOCKS },
  { id: 'story', label: 'Short story', blocks: ['hero', 'numbers', 'map', 'photos'] },
]

/**
 * Builds the embed code for a widget on a partner's website.
 *
 * Nothing here is saved: the chosen blocks are part of the widget URL (see
 * `components/public-page/embed.ts`), so this is a code generator, not a
 * setting. Blocks show in the order they were picked, which is the order the
 * numbers in the checklist show.
 */
function EmbedCard({ slug, enabled, rebuilds }: { slug: string; enabled: boolean; rebuilds: number }) {
  const [picked, setPicked] = useState<EmbedBlockId[]>(EMBED_DEFAULT_BLOCKS)
  const [preset, setPreset] = useState<string | null>('numbers-map')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [previewHeight, setPreviewHeight] = useState(360)
  const preview = useRef<HTMLIFrameElement>(null)

  const origin = typeof window === 'undefined' ? '' : window.location.origin
  const hasBlocks = picked.length > 0
  const code = hasBlocks
    ? embedSnippet(origin, slug, picked)
    : 'Pick at least one block to get your code.'
  const path = embedPath(slug, picked)
  const presetBlocks = PRESETS.find((option) => option.id === preset)?.blocks
  const edited = presetBlocks ? presetBlocks.join('/') !== picked.join('/') : false

  // The live preview sizes itself the same way embed.js does on a partner site.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== preview.current?.contentWindow) return
      if (event.data?.type !== EMBED_HEIGHT_MESSAGE) return
      const height = Math.ceil(Number(event.data.height))
      if (height > 0 && height < 20000) setPreviewHeight(height)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  const toggle = (id: EmbedBlockId, next: boolean) => {
    setError('')
    if (!next) {
      setPicked((current) => current.filter((value) => value !== id))
      return
    }
    if (picked.length >= EMBED_MAX_BLOCKS) {
      setError(`Up to ${EMBED_MAX_BLOCKS} blocks. Remove one first.`)
      return
    }
    setPicked((current) => [...current, id])
  }

  const copyCode = async () => {
    if (!hasBlocks) {
      setError('Pick at least one block first.')
      return
    }
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      notify('error', 'Could not copy. Select the code and copy it by hand.')
    }
  }

  return (
    <Card className="gap-0 p-5">
      <div className="flex items-center gap-2">
        <Code2 size={18} className="text-primary" />
        <h3 className="text-base font-semibold text-foreground">Add to your website</h3>
      </div>
      <p className="mt-1.5 mb-3 text-sm leading-relaxed text-muted-foreground">
        Add part of your Impact Page to any website, yours or a partner&apos;s. Same theme, same
        data, always up to date. Taking the page down also removes the widget.
      </p>

      {!enabled ? (
        <div className="mb-4 flex items-center gap-2 rounded-[6px] bg-muted px-3 py-2 text-[13px] text-muted-foreground">
          <Info size={14} className="shrink-0" />
          The widget shows nothing until the Impact Page is live. You can copy the code now and
          publish the page later.
        </div>
      ) : null}

      <div className="mb-2 text-[13px] font-medium">
        Start with <span className="font-normal text-muted-foreground">· then add or remove blocks</span>
      </div>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        {PRESETS.map((option) => {
          const active = preset === option.id
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setPreset(option.id)
                setPicked([...option.blocks])
                setError('')
              }}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition-colors',
                active
                  ? 'border-primary bg-primary/10 text-foreground'
                  : 'border-border text-muted-foreground hover:bg-muted/50',
              )}
            >
              {active ? <Check size={13} className="text-primary" /> : null}
              {option.label}
              {active && edited ? <span className="text-muted-foreground">· edited</span> : null}
            </button>
          )
        })}
        <span className="mx-1 h-5 w-px bg-border" />
        <button
          type="button"
          onClick={() => {
            setPicked([])
            setPreset(null)
            setError('')
          }}
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <Eraser size={13} />
          Clear all
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(220px,1fr)_1.4fr]">
        <div>
          <div className="text-[13px] font-medium">
            Blocks{' '}
            <span className="font-normal text-muted-foreground">
              · up to {EMBED_MAX_BLOCKS}, {picked.length} picked
            </span>
          </div>
          <div className="mt-1.5">
            {EMBED_BLOCK_IDS.map((id) => {
              const position = picked.indexOf(id)
              const active = position !== -1
              return (
                <label
                  key={id}
                  title={EMBED_BLOCKS[id].hint}
                  className="flex cursor-pointer items-center gap-2.5 rounded-[6px] px-1.5 py-1.5 text-sm hover:bg-muted/50"
                >
                  <Checkbox checked={active} onCheckedChange={(next) => toggle(id, next === true)} />
                  {active ? (
                    <span className="flex h-[18px] w-[18px] items-center justify-center rounded-full bg-primary text-[10px] font-semibold text-primary-foreground">
                      {position + 1}
                    </span>
                  ) : (
                    <span className="w-[18px]" />
                  )}
                  {EMBED_BLOCKS[id].label}
                </label>
              )
            })}
          </div>
          <p className="mt-1 min-h-4 text-xs text-destructive" aria-live="polite">
            {error}
          </p>
        </div>

        <div>
          <div className="mb-1.5 text-[13px] font-medium">
            Preview{' '}
            <span className="font-normal text-muted-foreground">
              · {enabled ? 'your live data' : 'shown once the page is live'}
            </span>
          </div>
          <div className="overflow-hidden rounded-[8px] bg-muted p-2.5">
            {!hasBlocks ? (
              <p className="m-2 text-[13px] text-muted-foreground">
                Pick a preset or tick a block to start.
              </p>
            ) : enabled ? (
              <iframe
                ref={preview}
                key={`${path}-${rebuilds}`}
                src={path}
                title="Widget preview"
                style={{ height: previewHeight }}
                className="block w-full rounded-[6px] border-0 bg-background"
              />
            ) : (
              <div className="space-y-2">
                {picked.map((id) => (
                  <div key={id} className="rounded-[6px] bg-background px-3 py-2.5">
                    <div className="text-xs font-medium">{EMBED_BLOCKS[id].label}</div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">{EMBED_BLOCKS[id].hint}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="mt-4 border-t border-border pt-3.5">
        <div className="mb-2 text-[13px] font-medium">
          Embed code <span className="font-normal text-muted-foreground">· updates as you pick blocks</span>
        </div>
        <pre className="m-0 whitespace-pre-wrap break-all rounded-[6px] bg-muted p-2.5 font-mono text-xs">
          {code}
        </pre>
        <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
          <Button onClick={copyCode} disabled={!hasBlocks}>
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? 'Copied' : 'Copy code'}
          </Button>
          {enabled && hasBlocks ? (
            <Button variant="outline" asChild>
              <a href={path} target="_blank" rel="noopener noreferrer">
                <ExternalLink size={14} />
                Open widget
              </a>
            </Button>
          ) : null}
          <span className="text-xs text-muted-foreground">
            Paste it in an HTML or embed block on your site.
          </span>
        </div>
      </div>
    </Card>
  )
}

export default PublicPageSection
