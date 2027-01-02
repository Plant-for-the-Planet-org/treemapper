'use client'

/**
 * Shown when an Impact Page or a widget could not be built and there is no
 * earlier copy to serve. Its own small screen, because the default one is
 * blank or talks about a server error, and the visitor is a guest. A reload
 * and not `reset()`: the data is fetched on the server.
 */
export default function PublicPageError() {
  return (
    <div className="flex min-h-[240px] flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="m-0 text-base text-neutral-700">
        This page could not load right now. Please try again in a few minutes.
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="cursor-pointer rounded-[8px] border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-900"
      >
        Try again
      </button>
    </div>
  )
}
