'use client'

import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip } from 'recharts'
import { formatNumber } from '@shared-core/utils/numberFormatingHelper'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'

export interface MonthPoint {
  v: number
  /** YYYY-MM */
  month?: string
}

// Pixel height, not "100%": recharts only learns a percentage height after its
// ResizeObserver fires, so the first render would warn about a -1 height.
const CHART_HEIGHT = 120

const monthDate = (yyyyMM: string) => {
  const [year, month] = yyyyMM.split('-')
  return new Date(Number(year), Number(month) - 1, 1)
}

const monthName = (yyyyMM?: string) =>
  yyyyMM ? monthDate(yyyyMM).toLocaleDateString('en-US', { month: 'short' }) : ''

const monthAndYear = (yyyyMM: string) =>
  monthDate(yyyyMM).toLocaleDateString('en-US', { month: 'short', year: '2-digit' })

/** Month and value. Shared by the trend lines on the stat cards and the bars here. */
export const MonthTooltip = ({ active, payload }: {
  active?: boolean
  payload?: { payload: MonthPoint }[]
}) => {
  if (!active || !payload?.length) return null
  const { v, month } = payload[0].payload
  return (
    <div className="bg-white border border-gray-200 rounded px-2 py-1 text-xs shadow-sm pointer-events-none">
      {month && <p className="text-gray-400">{monthAndYear(month)}</p>}
      <p className="font-semibold text-gray-900">{formatNumber(v)}</p>
    </div>
  )
}

const MonthlyTreesChart = ({ data, loading, failed }: {
  data: MonthPoint[]
  loading: boolean
  failed: boolean
}) => {
  const hasTrees = data.some(d => d.v > 0)
  const last = data.length - 1

  return (
    <Card className="w-full py-0">
      {/* Tapping the chart focuses it; show the ring for keyboard users only. */}
      <CardContent className="px-3 py-2.5 [&_:focus:not(:focus-visible)]:outline-none">
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <h3 className="text-xs font-medium leading-tight text-gray-500">Trees planted per month</h3>
          <span className="flex-shrink-0 text-[10px] text-gray-400">Last 12 months</span>
        </div>

        {loading ? (
          <div className="h-[136px] w-full animate-pulse bg-gray-100" />
        ) : failed || !hasTrees ? (
          <p className="flex h-[136px] items-center justify-center text-center text-sm text-muted-foreground">
            {failed ? 'Chart could not be loaded.' : 'No trees planted in the last 12 months.'}
          </p>
        ) : (
          <>
            <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
              <BarChart data={data} margin={{ top: 4, right: 0, bottom: 0, left: 0 }} barCategoryGap="12%">
                <Tooltip content={<MonthTooltip />} cursor={{ fill: 'var(--muted)' }} />
                {/* minPointSize keeps a small month visible next to a very big one. */}
                <Bar dataKey="v" radius={[2, 2, 0, 0]} minPointSize={v => (Number(v) > 0 ? 2 : 0)} isAnimationActive={false}>
                  {data.map((d, i) => (
                    <Cell key={d.month ?? i} fill="#007A49" fillOpacity={i === last ? 1 : 0.25} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            {/* One equal column per bar, so each name sits under its bar.
                Phones have room for the first and last month only. */}
            <div className="flex h-4 items-end text-[10px] leading-none text-gray-400">
              {data.map((d, i) => (
                <span
                  key={d.month ?? i}
                  className={cn('min-w-0 flex-1 text-center', i !== 0 && i !== last && 'max-md:invisible')}
                >
                  {monthName(d.month)}
                </span>
              ))}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

export default MonthlyTreesChart
