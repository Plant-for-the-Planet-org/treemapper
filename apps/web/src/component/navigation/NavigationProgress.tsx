'use client'

import { createContext, useCallback, useContext, useEffect, useOptimistic, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { animate, motion, useMotionValue, useReducedMotion } from 'framer-motion'

/**
 * Feedback for in-app navigation: a thin bar across the top of the window, and
 * the address being loaded, so a sidebar can mark the clicked item at once.
 *
 * Why it is needed: Next only updates `usePathname()` once the next page has
 * rendered, and every dashboard page is a server round trip (the route group
 * layouts are `force-dynamic`), so a click used to change nothing on screen
 * for a moment. Navigating inside a transition gives us exactly that moment:
 * `isPending` is true from the click until the new page is on screen.
 *
 * Use `navigate(href)` instead of `router.push(href)` wherever a click should
 * show progress. Plain `router.push` and `<Link>` still work; they just show
 * no bar.
 */

interface NavigationProgress {
  navigate: (href: string) => void
  /** The address being loaded, or null when nothing is loading. */
  pendingHref: string | null
}

const NavigationProgressContext = createContext<NavigationProgress | null>(null)

export function NavigationProgressProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  // Optimistic: set inside the transition, and back to null on its own once
  // the transition ends, whether the page loaded or a newer click replaced it.
  const [pendingHref, setPendingHref] = useOptimistic<string | null>(null)

  const navigate = useCallback(
    (href: string) => {
      startTransition(() => {
        setPendingHref(href)
        router.push(href)
      })
    },
    [router, setPendingHref],
  )

  return (
    <NavigationProgressContext.Provider value={{ navigate, pendingHref }}>
      <TopLoadingBar active={isPending} />
      {children}
    </NavigationProgressContext.Provider>
  )
}

/**
 * Outside the provider (a page rendered without the dashboard shell) this
 * falls back to a plain `router.push`, so callers never need to check.
 */
export function useNavigationProgress(): NavigationProgress {
  const router = useRouter()
  const ctx = useContext(NavigationProgressContext)
  return ctx ?? { navigate: (href: string) => router.push(href), pendingHref: null }
}

/**
 * Indeterminate on purpose: there is no real percentage to show. It jumps to
 * a third straight away so the click reads as heard, creeps towards 90% while
 * the page loads, then fills and fades once it is there. With reduced motion
 * it is a still, full-width bar for as long as the page is loading.
 */
function TopLoadingBar({ active }: { active: boolean }) {
  const reduce = useReducedMotion()
  const progress = useMotionValue(0)
  const opacity = useMotionValue(0)
  const [shown, setShown] = useState(false)
  const wasActive = useRef(false)

  useEffect(() => {
    if (active) {
      wasActive.current = true
      setShown(true)
      opacity.set(1)
      if (reduce) {
        progress.set(1)
        return
      }
      progress.set(0)
      const controls = animate(progress, [0, 0.3, 0.9], { duration: 8, times: [0, 0.04, 1], ease: 'easeOut' })
      return () => controls.stop()
    }

    // Finished: fill, then fade. A new click during this stops it and starts over.
    if (!wasActive.current) return
    wasActive.current = false
    let running: { stop: () => void } | undefined
    let cancelled = false
    const finish = async () => {
      if (!reduce) await (running = animate(progress, 1, { duration: 0.2, ease: 'easeOut' }))
      if (cancelled) return
      await (running = animate(opacity, 0, { duration: 0.25 }))
      if (!cancelled) setShown(false)
    }
    finish()
    return () => {
      cancelled = true
      running?.stop()
    }
  }, [active, reduce, progress, opacity])

  if (!shown) return null
  return (
    <div
      role="progressbar"
      aria-label="Loading page"
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[3px]"
    >
      <motion.div
        className="h-full w-full origin-left bg-primary shadow-[0_0_8px_var(--primary)]"
        style={{ scaleX: progress, opacity }}
      />
    </div>
  )
}
