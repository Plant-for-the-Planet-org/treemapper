import { RefreshCw, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/**
 * Shown when a load failed. Never show the empty state for that: "nothing here"
 * and "we could not look" are different answers.
 */
export function LoadFailed({
  title,
  onRetry,
  className,
}: {
  title: string
  onRetry: () => void
  className?: string
}) {
  return (
    <div role="alert" className={cn('flex flex-col items-center justify-center gap-4 p-8 text-center', className)}>
      <TriangleAlert className="h-8 w-8 text-muted-foreground" />
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="max-w-md text-sm text-muted-foreground">
          Check your internet connection and try again. If it still does not work, the server may have
          a problem. Please try again in a few minutes.
        </p>
      </div>
      <Button type="button" variant="outline" onClick={onRetry}>
        <RefreshCw size={14} className="mr-1.5" />
        Try again
      </Button>
    </div>
  )
}
