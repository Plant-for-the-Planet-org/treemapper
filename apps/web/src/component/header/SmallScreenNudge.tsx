'use client'

import { useEffect, useState } from 'react'
import { Laptop, X } from 'lucide-react'

// Phone-width only (hidden from md up by CSS). The dashboard works on a phone,
// but some parts are hidden there, so this points to a bigger screen for the
// full view. Wording follows the app's own nudge (TMP-89): "a laptop or tablet
// is better". Dismissed for the rest of the browser session.
const DISMISS_KEY = 'small-screen-nudge-dismissed'

export default function SmallScreenNudge() {
  // Start hidden so a dismissed banner never flashes before storage is read.
  const [show, setShow] = useState(false)

  useEffect(() => {
    try {
      setShow(sessionStorage.getItem(DISMISS_KEY) !== '1')
    } catch {
      setShow(true)
    }
  }, [])

  if (!show) return null

  const dismiss = () => {
    try { sessionStorage.setItem(DISMISS_KEY, '1') } catch { /* storage unavailable */ }
    setShow(false)
  }

  return (
    <div className="flex flex-shrink-0 items-center gap-2 border-b border-green-200 bg-green-50 py-1.5 pl-3 pr-1 text-xs text-green-950 md:hidden">
      <Laptop size={14} className="flex-shrink-0 text-[#007A49]" />
      <span className="min-w-0 flex-1">
        For the full dashboard, open it on a laptop or tablet.
      </span>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Hide this message"
        className="flex size-8 flex-shrink-0 items-center justify-center text-green-900 hover:bg-green-100"
      >
        <X size={14} />
      </button>
    </div>
  )
}
