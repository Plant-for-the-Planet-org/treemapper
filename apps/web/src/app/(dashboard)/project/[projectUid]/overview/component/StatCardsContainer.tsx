import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { Leaf, Sprout, Map, Activity } from 'lucide-react';
import { LineChart, Line, ResponsiveContainer, Tooltip } from 'recharts';
import { getDashboardKpis } from '@shared-core/fetchApi/api.fetch';
import useProjectStore from '@shared-core/store/useProjectStore'
import { useToken } from '@/context/useTokenContext'
import { useAnalyticsStore } from '@shared-core/store/useAnalyticsStore'
import usePolling from '@/hooks/usePolling'
import { formatNumber } from '@shared-core/utils/numberFormatingHelper';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import EmptyOverview from './EmptyOverview';
import MonthlyTreesChart, { MonthTooltip, type MonthPoint } from './MonthlyTreesChart';

const ShimmerCard = () => (
  <Card className="w-full animate-pulse py-0">
    <CardContent className="px-3 py-2.5">
      <div className="hidden md:flex justify-between items-start mb-2">
        <div className="h-3 bg-gray-200 rounded w-20"></div>
        <div className="h-4 w-4 bg-gray-200 rounded-xl"></div>
      </div>
      <div className="flex md:hidden items-center gap-2 mb-2">
        <div className="h-7 w-7 flex-shrink-0 bg-gray-200 rounded-xl"></div>
        <div className="h-5 bg-gray-200 rounded w-full"></div>
      </div>
      <div className="h-6 bg-gray-200 rounded w-16 mb-2"></div>
      <div className="md:hidden h-3 bg-gray-200 rounded w-20"></div>
      <div className="hidden md:block h-7 bg-gray-200 rounded w-full"></div>
    </CardContent>
  </Card>
);

interface StatCardProps {
  title: string;
  value: string | number;
  icon: React.ElementType;
  vf: string;
  sparkData: MonthPoint[];
  loading?: boolean;
}

const StatCard = ({ title, value, icon: Icon, vf, sparkData, loading = false }: StatCardProps) => {
  if (loading) return <ShimmerCard />;

  const isPositive = vf !== 'decrease';
  const sparkColor = isPositive ? '#007A49' : '#dc2626';

  return (
    <Card className="w-full hover:shadow-md transition-shadow duration-200 py-0">
      {/* One set of elements, two arrangements. Desktop: title and icon, number,
          trend line, note. Phone: icon and trend line, number, title. */}
      <CardContent className="grid grid-cols-[auto_minmax(0,1fr)] px-3 py-2.5 md:grid-cols-[minmax(0,1fr)_auto]">
        <h3 className="text-xs font-medium text-gray-500 leading-tight max-md:col-span-2 max-md:row-start-3 md:mb-2">{title}</h3>
        <div className="self-start bg-green-50 p-1.5 rounded-xl max-md:row-start-1 mb-2">
          <Icon size={16} className="text-[#007A49]" />
        </div>

        <p className="col-span-2 row-start-2 text-lg md:text-xl font-bold text-gray-900 md:mb-2 tracking-tight">{value}</p>

        <div className="min-w-0 max-md:col-start-2 max-md:row-start-1 max-md:pl-2 md:col-span-2 md:row-start-3">
          {/* Height is passed as a number, not "100%": recharts only learns a
              percentage height after its ResizeObserver fires, so the first
              render would warn about a -1 height. */}
          <ResponsiveContainer width="100%" height={28}>
            <LineChart data={sparkData}>
              <Tooltip content={<MonthTooltip />} cursor={false} />
              <Line
                type="monotone"
                dataKey="v"
                stroke={sparkColor}
                strokeWidth={1.5}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
          <div className="hidden md:flex justify-end mt-0.5">
            <span className="text-[10px] text-gray-400">12-month trend</span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

interface StatItem {
  title: string;
  value: string | number;
  changePercent: number;
  vf: string;
  icon: React.ElementType;
  sparkData: MonthPoint[];
}

const emptySpark = Array.from({ length: 12 }, () => ({ v: 0 }));

export interface OverviewKpiSummary {
  totalInterventions: number;
  lastUploadAt: string | null;
  /** All four numbers (trees, species, area, contributors) are zero. */
  isEmpty: boolean;
  /** When this client last got fresh numbers (ms). */
  fetchedAt: number;
}

const StatCardsContainer = ({ setTotalTrees, onSummary }: {
  setTotalTrees: (n: number) => void;
  /** Extra numbers for the phone view, from the same KPI call. */
  onSummary?: (summary: OverviewKpiSummary) => void;
}) => {
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [isEmpty, setIsEmpty] = useState(false);
  const [monthlyTrees, setMonthlyTrees] = useState<MonthPoint[]>([]);
  const [overview, setOverview] = useState<StatItem[]>([
    { title: 'Trees Planted', value: '0', changePercent: 0, vf: '', icon: Leaf, sparkData: emptySpark },
    { title: 'Species Planted', value: '0', changePercent: 0, vf: '', icon: Sprout, sparkData: emptySpark },
    { title: 'Restoration Area', value: '0 ha', changePercent: 0, vf: '', icon: Map, sparkData: emptySpark },
    { title: 'Active Contributors', value: '0', changePercent: 0, vf: '', icon: Activity, sparkData: emptySpark },
  ]);

  const selectedProject = useProjectStore(state => state.selectedProject);
  const { startDate, endDate } = useAnalyticsStore(state => state);
  const { accessToken } = useToken();

  // Last seen tree count, used to detect new trees between polls. `null` means
  // "no baseline yet" so the first load (and a project/date switch) never
  // toasts — only a genuine increase on a later poll does.
  const prevTreesRef = useRef<number | null>(null);

  useEffect(() => {
    // New project or date range: re-baseline so the change itself is not
    // mistaken for newly planted trees.
    prevTreesRef.current = null;
    fetchData();
  }, [startDate, endDate, selectedProject]);

  const parseChange = (change: { value: string | number; type: string }): { changePercent: number; vf: string } => {
    const { value, type } = change ?? {};
    if (type === 'no_change' || value === null || value === undefined) return { changePercent: 0, vf: '' };
    // Brand-new metric: prev-year total was 0, so a percentage is meaningless.
    // The server sends value "New"; surface it as a "New" badge, not 0%.
    if (type === 'new') return { changePercent: 0, vf: 'new' };
    const num = Number(value);
    if (isNaN(num) || num === 0) return { changePercent: 0, vf: '' };
    return { changePercent: num, vf: type };
  };

  // `silent` skips the shimmer so background polls refresh the numbers in
  // place without flashing the loading state.
  const fetchData = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const response = await getDashboardKpis(accessToken || '', selectedProject?.uid || '');

      if (response?.statusCode === 200 && response.data) {
        const {
          totalTreesPlanted, totalAreaCovered, totalSpeciesPlanted, totalContributors,
          totalTreesPlantedChange, totalAreaCoveredChange, totalSpeciesPlantedChange, totalContributorsChange,
          monthlyHistory = [],
          totalInterventions = 0,
          lastUploadAt = null,
        } = response.data.kpis;

        const empty = [totalTreesPlanted, totalSpeciesPlanted, totalAreaCovered, totalContributors].every(n => !Number(n));
        setIsEmpty(empty);
        onSummary?.({ totalInterventions: Number(totalInterventions) || 0, lastUploadAt, isEmpty: empty, fetchedAt: Date.now() });

        if (totalTreesPlanted) setTotalTrees(totalTreesPlanted);

        // Toast when the tree count grows since the last poll, so users see new
        // field uploads without refreshing. Slides in from the top-right.
        if (totalTreesPlanted != null) {
          const newCount = Number(totalTreesPlanted) || 0;
          if (prevTreesRef.current !== null && newCount > prevTreesRef.current) {
            const added = newCount - prevTreesRef.current;
            toast.success(`🌳 ${added.toLocaleString()} new ${added === 1 ? 'tree' : 'trees'} added`);
          }
          prevTreesRef.current = newCount;
        }

        const toSpark = (key: 'trees' | 'species' | 'area' | 'contributors') =>
          monthlyHistory.length
            ? monthlyHistory.map((m: any) => ({ v: Number(m[key] ?? 0), month: m.month }))
            : emptySpark;

        setMonthlyTrees(toSpark('trees'));
        setFailed(false);
        setOverview([
          { title: 'Trees Planted', value: formatNumber(Number(totalTreesPlanted)), ...parseChange(totalTreesPlantedChange), icon: Leaf, sparkData: toSpark('trees') },
          { title: 'Species Planted', value: totalSpeciesPlanted, ...parseChange(totalSpeciesPlantedChange), icon: Sprout, sparkData: toSpark('species') },
          { title: 'Restoration Area', value: `${formatNumber(Number(totalAreaCovered))} ha`, ...parseChange(totalAreaCoveredChange), icon: Map, sparkData: toSpark('area') },
          { title: 'Active Contributors', value: totalContributors, ...parseChange(totalContributorsChange), icon: Activity, sparkData: toSpark('contributors') },
        ]);
      } else if (!silent) {
        setFailed(true);
      }
    } catch (error) {
      // A missed background refresh keeps the last good chart on screen.
      if (!silent) setFailed(true);
      console.error('Error fetching dashboard KPIs:', error);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  // Auto-refresh the KPI cards every 30s so uploads from the field show up
  // without a manual page refresh. Silent: no shimmer between ticks.
  usePolling(() => fetchData(true), 30_000, !!selectedProject?.uid);

  // Phones only: one plain "No data yet" view instead of empty cards and chart.
  const showEmpty = isEmpty && !loading && !failed;

  return (
    <>
      {showEmpty && (
        <div className="md:hidden">
          <EmptyOverview stats={overview} />
        </div>
      )}
      <div className={cn('w-full px-3 pt-3 pb-2 md:px-4', showEmpty && 'max-md:hidden')}>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4 md:gap-3">
          {loading
            ? Array.from({ length: 4 }).map((_, i) => <ShimmerCard key={i} />)
            : overview.map((stat, i) => (
              <div key={i} className="min-w-0">
                <StatCard
                  title={stat.title}
                  value={stat.value}
                  vf={stat.vf}
                  icon={stat.icon}
                  sparkData={stat.sparkData}
                />
              </div>
            ))
          }
        </div>
        <div className="mt-2 md:mt-3">
          <MonthlyTreesChart data={monthlyTrees} loading={loading} failed={failed} />
        </div>
      </div>
    </>
  );
};

export default StatCardsContainer;
