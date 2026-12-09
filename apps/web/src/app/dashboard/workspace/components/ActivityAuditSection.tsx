'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  ChevronDown,
  Clock,
  Download,
  FolderOpen,
  LogIn,
  MapPin,
  RefreshCw,
  Shield,
  Sprout,
  Trash2,
  User,
  UserCheck,
  Users,
} from 'lucide-react';
import { getProjectAuditLogs, getWorkspaceAuditLogs } from '@shared-core/fetchApi/api.fetch';
import { useToken } from '@/context/useTokenContext';
import useProjectStore from '@shared-core/store/useProjectStore';
import type { AuditAction, AuditLogsResponse, WorkspaceAuditLog } from '../types';
import { Button, Card, CardContent, CardHeader, CardTitle, Select, SelectItem } from './workspace-ui';
import { csvCell } from '@/utils/spreadsheet/writeTable'
import { track } from '@/lib/analytics/client';

// ─── Config ────────────────────────────────────────────────────────────────

const PAGE_SIZE = 25;

const ACTION_LABELS: Record<AuditAction, string> = {
  create: 'Created',
  update: 'Updated',
  delete: 'Deleted',
  soft_delete: 'Soft Deleted',
  restore: 'Restored',
  login: 'Login',
  logout: 'Logout',
  invite: 'Invited',
  accept_invite: 'Accepted Invite',
  decline_invite: 'Declined Invite',
  role_change: 'Role Changed',
  permission_change: 'Permission Changed',
  export: 'Exported',
  import: 'Imported',
  archive: 'Archived',
  unarchive: 'Restored from archive',
  impersonation: 'Impersonation',
};

const ACTION_COLORS: Record<string, string> = {
  create: 'bg-emerald-100 text-emerald-800',
  update: 'bg-blue-100 text-blue-800',
  delete: 'bg-red-100 text-red-800',
  soft_delete: 'bg-red-100 text-red-700',
  restore: 'bg-teal-100 text-teal-800',
  login: 'bg-gray-100 text-gray-700',
  logout: 'bg-gray-100 text-gray-700',
  invite: 'bg-purple-100 text-purple-800',
  accept_invite: 'bg-purple-100 text-purple-800',
  decline_invite: 'bg-orange-100 text-orange-800',
  role_change: 'bg-amber-100 text-amber-800',
  permission_change: 'bg-amber-100 text-amber-800',
  export: 'bg-indigo-100 text-indigo-800',
  import: 'bg-indigo-100 text-indigo-800',
  archive: 'bg-gray-100 text-gray-700',
  unarchive: 'bg-gray-100 text-gray-700',
  impersonation: 'bg-yellow-100 text-yellow-800',
};

const ENTITY_LABELS: Record<string, string> = {
  user: 'User',
  workspace: 'Workspace',
  workspace_member: 'Member',
  project: 'Project',
  project_member: 'Project Member',
  site: 'Site',
  intervention: 'Intervention',
  tree: 'Tree',
  tree_record: 'Tree Record',
  scientific_species: 'Species',
  project_species: 'Project Species',
  species_request: 'Species Request',
  project_invite: 'Invite',
  bulk_invite: 'Bulk Invite',
  image: 'Image',
  notification: 'Notification',
  migration: 'Migration',
  form: 'Form',
};

// Entity filter options per scope. A project log never holds workspace or
// login rows, so offering them there would only ever return nothing.
const ENTITY_FILTERS: Record<'workspace' | 'project', string[]> = {
  workspace: ['project', 'site', 'intervention', 'workspace_member', 'project_member', 'user', 'tree', 'project_invite'],
  project: ['project', 'site', 'intervention', 'tree', 'project_species', 'project_member', 'project_invite', 'form'],
};

// Field-level changes for one entry. Prefer the stored changedFields; fall back
// to every key in either side, since many writers only fill old/new values.
function changeRows(log: WorkspaceAuditLog): { field: string; from: unknown; to: unknown }[] {
  const oldV = log.oldValues ?? {};
  const newV = log.newValues ?? {};
  const fields = log.changedFields?.length
    ? log.changedFields
    : Array.from(new Set([...Object.keys(oldV), ...Object.keys(newV)]));
  return fields.map((field) => ({ field, from: oldV[field], to: newV[field] }));
}

function formatValue(v: unknown): string {
  if (v === undefined || v === null || v === '') return '(empty)';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

function entityIcon(entityType: string) {
  switch (entityType) {
    case 'project': return <FolderOpen className="h-3.5 w-3.5" />;
    case 'site': return <MapPin className="h-3.5 w-3.5" />;
    case 'intervention': return <Sprout className="h-3.5 w-3.5" />;
    case 'workspace_member':
    case 'project_member': return <Users className="h-3.5 w-3.5" />;
    case 'user': return <User className="h-3.5 w-3.5" />;
    case 'role_change':
    case 'permission_change': return <Shield className="h-3.5 w-3.5" />;
    case 'impersonation': return <UserCheck className="h-3.5 w-3.5" />;
    case 'login':
    case 'logout': return <LogIn className="h-3.5 w-3.5" />;
    case 'archive':
    case 'unarchive': return <Archive className="h-3.5 w-3.5" />;
    case 'delete':
    case 'soft_delete': return <Trash2 className="h-3.5 w-3.5" />;
    default: return <Activity className="h-3.5 w-3.5" />;
  }
}

function formatRelativeTime(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(dateStr).toLocaleDateString();
}

function dateRangeToStartDate(days: string): string | undefined {
  if (!days) return undefined;
  const d = parseInt(days, 10);
  return new Date(Date.now() - d * 24 * 60 * 60 * 1000).toISOString();
}

function exportToCsv(logs: WorkspaceAuditLog[]) {
  const withValues = logs.some((l) => l.oldValues || l.newValues);
  const headers = ['Date', 'Action', 'Entity', 'Entity UID', 'Changed Fields', 'User', 'Source'];
  if (withValues) headers.push('Changes');
  const rows = logs.map((l) => {
    const row = [
      new Date(l.occurredAt).toISOString(),
      l.action,
      l.entityType,
      l.entityUid ?? '',
      (l.changedFields ?? []).join('; '),
      l.userDisplayName ?? l.userEmail ?? '',
      l.source ?? '',
    ];
    if (withValues) {
      row.push(changeRows(l).map((c) => `${c.field}: ${formatValue(c.from)} -> ${formatValue(c.to)}`).join('; '));
    }
    return row;
  });
  // csvCell quotes as needed and keeps typed text from running as a formula.
  const csv = [headers, ...rows]
    .map((r) => r.map((v) => csvCell(v)).join(','))
    .join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ─── User Avatar initials ───────────────────────────────────────────────────

function UserAvatar({ name, image }: { name: string | null; image: string | null }) {
  if (image) {
    return <img src={image} alt={name ?? ''} className="h-7 w-7 rounded-full object-cover" />;
  }
  const initials = (name ?? '?')
    .split(' ')
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#007A49]/15 text-[10px] font-semibold text-[#007A49]">
      {initials}
    </div>
  );
}

// ─── Main Component ─────────────────────────────────────────────────────────

interface ActivityAuditSectionProps {
  // 'workspace' (default) reads the selected workspace from the store;
  // 'project' needs projectUid and also shows field-level changes.
  scope?: 'workspace' | 'project';
  projectUid?: string;
  title?: string;
}

export function ActivityAuditSection({
  scope = 'workspace',
  projectUid,
  title = 'Activity & Audit',
}: ActivityAuditSectionProps = {}) {
  const { accessToken } = useToken();
  const selectedWorkspaceUid = useProjectStore((state) => state.selectedWorkspce?.uid);
  const targetUid = scope === 'project' ? projectUid : selectedWorkspaceUid;

  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggleExpanded = (uid: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });

  const [logs, setLogs] = useState<WorkspaceAuditLog[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [filters, setFilters] = useState({
    action: '',
    entityType: '',
    dateRange: '7',
  });
  // ref so the fetch callback always sees the latest filters without re-creating itself
  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  const fetchLogs = useCallback(
    async (pageNum: number, append = false) => {
      if (!accessToken || !targetUid) return;
      append ? setIsLoadingMore(true) : setIsLoading(true);
      setError(null);

      const f = filtersRef.current;
      const params = {
        page: pageNum,
        limit: PAGE_SIZE,
        action: f.action || undefined,
        entityType: f.entityType || undefined,
        startDate: dateRangeToStartDate(f.dateRange),
      };
      const res = scope === 'project'
        ? await getProjectAuditLogs(accessToken, targetUid, params)
        : await getWorkspaceAuditLogs(accessToken, targetUid, params);

      append ? setIsLoadingMore(false) : setIsLoading(false);

      if (!res || res.error) {
        setError('Failed to load audit logs.');
        return;
      }

      const payload: AuditLogsResponse = res.data ?? res;
      setTotal(payload.total);
      setLogs((prev) => (append ? [...prev, ...payload.data] : payload.data));
    },
    [accessToken, targetUid, scope],
  );

  // initial load + re-load when filters or the selected workspace change
  useEffect(() => {
    setPage(1);
    setLogs([]);
    fetchLogs(1, false);
  }, [fetchLogs, filters]);

  const loadMore = () => {
    const next = page + 1;
    setPage(next);
    fetchLogs(next, true);
  };

  const refresh = () => {
    setPage(1);
    fetchLogs(1, false);
  };

  const hasMore = logs.length < total;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle>{title}</CardTitle>
            {!isLoading && (
              <p className="mt-0.5 text-sm text-gray-500">
                {total.toLocaleString()} {total === 1 ? 'entry' : 'entries'}
              </p>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={refresh} disabled={isLoading}>
              <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                track('data_exported', { what: 'activity_log', format: 'csv', source: `${scope}_activity` });
                exportToCsv(logs);
              }}
              disabled={logs.length === 0}
            >
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Export CSV
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent>
        {/* ── Filters ──────────────────────────────────────────────── */}
        <div className="mb-5 grid grid-cols-3 gap-3">
          <Select
            value={filters.action}
            onValueChange={(v) => setFilters((f) => ({ ...f, action: v }))}
            placeholder="All actions"
          >
            <SelectItem value="">All actions</SelectItem>
            <SelectItem value="create">Created</SelectItem>
            <SelectItem value="update">Updated</SelectItem>
            <SelectItem value="delete">Deleted</SelectItem>
            <SelectItem value="soft_delete">Soft deleted</SelectItem>
            <SelectItem value="invite">Invited</SelectItem>
            <SelectItem value="accept_invite">Accepted invite</SelectItem>
            <SelectItem value="decline_invite">Declined invite</SelectItem>
            <SelectItem value="role_change">Role changed</SelectItem>
            <SelectItem value="permission_change">Permission changed</SelectItem>
            <SelectItem value="impersonation">Impersonation</SelectItem>
            <SelectItem value="login">Login</SelectItem>
            <SelectItem value="logout">Logout</SelectItem>
            <SelectItem value="export">Export</SelectItem>
            <SelectItem value="archive">Archived</SelectItem>
          </Select>

          <Select
            value={filters.entityType}
            onValueChange={(v) => setFilters((f) => ({ ...f, entityType: v }))}
            placeholder="All entities"
          >
            <SelectItem value="">All entities</SelectItem>
            {ENTITY_FILTERS[scope].map((e) => (
              <SelectItem key={e} value={e}>{ENTITY_LABELS[e] ?? e}</SelectItem>
            ))}
          </Select>

          <Select
            value={filters.dateRange}
            onValueChange={(v) => setFilters((f) => ({ ...f, dateRange: v }))}
          >
            <SelectItem value="1">Last 24 hours</SelectItem>
            <SelectItem value="7">Last 7 days</SelectItem>
            <SelectItem value="30">Last 30 days</SelectItem>
            <SelectItem value="90">Last 90 days</SelectItem>
            <SelectItem value="365">Last year</SelectItem>
          </Select>
        </div>

        {/* ── Log list ─────────────────────────────────────────────── */}
        {isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex gap-3 rounded-lg bg-gray-50 p-3 animate-pulse">
                <div className="mt-0.5 h-7 w-7 rounded-full bg-gray-200" />
                <div className="flex-1 space-y-2">
                  <div className="flex gap-2">
                    <div className="h-5 w-16 rounded-full bg-gray-200" />
                    <div className="h-5 w-20 rounded-full bg-gray-200" />
                  </div>
                  <div className="h-4 w-48 rounded bg-gray-200" />
                  <div className="h-3 w-24 rounded bg-gray-200" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <AlertTriangle className="h-4 w-4 flex-shrink-0" />
            {error}
          </div>
        ) : logs.length === 0 ? (
          <div className="py-12 text-center text-sm text-gray-500">
            No activity found for the selected filters.
          </div>
        ) : (
          <div className="space-y-2">
            {logs.map((log) => (
              <div
                key={log.uid}
                className="flex items-start gap-3 rounded-lg border border-gray-100 bg-gray-50 p-3 transition-colors hover:bg-gray-100"
              >
                {/* User avatar */}
                <div className="mt-0.5 flex-shrink-0">
                  <UserAvatar name={log.userDisplayName} image={log.userImage} />
                </div>

                {/* Body */}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {/* Action badge */}
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
                        ACTION_COLORS[log.action] ?? 'bg-gray-100 text-gray-700'
                      }`}
                    >
                      {ACTION_LABELS[log.action] ?? log.action}
                    </span>
                    {/* Entity badge */}
                    <span className="inline-flex items-center gap-1 rounded-full border border-gray-200 bg-white px-2 py-0.5 text-xs text-gray-600">
                      {entityIcon(log.entityType)}
                      {ENTITY_LABELS[log.entityType] ?? log.entityType}
                    </span>
                    {/* Entity UID pill */}
                    {log.entityUid && (
                      <span className="font-mono text-[11px] text-gray-400">
                        {log.entityUid}
                      </span>
                    )}
                  </div>

                  {/* Changed fields */}
                  {log.changedFields && log.changedFields.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {log.changedFields.map((f) => (
                        <span
                          key={f}
                          className="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] text-blue-700"
                        >
                          {f}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Meta row */}
                  <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-gray-500">
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      <span title={new Date(log.occurredAt).toLocaleString()}>
                        {formatRelativeTime(log.occurredAt)}
                      </span>
                    </span>
                    {log.userDisplayName && (
                      <span className="flex items-center gap-1">
                        <User className="h-3 w-3" />
                        {log.userDisplayName}
                      </span>
                    )}
                    {log.source && log.source !== 'web' && (
                      <span className="rounded bg-gray-200 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-gray-600">
                        {log.source}
                      </span>
                    )}
                    {(log.oldValues || log.newValues) && changeRows(log).length > 0 && (
                      <button
                        type="button"
                        onClick={() => toggleExpanded(log.uid)}
                        className="flex items-center gap-0.5 font-medium text-[#007A49] hover:underline"
                      >
                        <ChevronDown
                          className={`h-3 w-3 transition-transform ${expanded.has(log.uid) ? 'rotate-180' : ''}`}
                        />
                        {expanded.has(log.uid) ? 'Hide changes' : 'Show changes'}
                      </button>
                    )}
                  </div>

                  {/* Field-level changes (project log only) */}
                  {expanded.has(log.uid) && (
                    <div className="mt-2 overflow-x-auto rounded-md border border-gray-200 bg-white">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-gray-100 text-left text-gray-500">
                            <th className="px-2 py-1.5 font-medium">Field</th>
                            <th className="px-2 py-1.5 font-medium">Before</th>
                            <th className="px-2 py-1.5 font-medium">After</th>
                          </tr>
                        </thead>
                        <tbody>
                          {changeRows(log).map((c) => (
                            <tr key={c.field} className="border-b border-gray-50 last:border-0 align-top">
                              <td className="px-2 py-1.5 font-mono text-[11px] text-gray-700">{c.field}</td>
                              <td className="max-w-[240px] break-words px-2 py-1.5 text-gray-500">{formatValue(c.from)}</td>
                              <td className="max-w-[240px] break-words px-2 py-1.5 text-gray-900">{formatValue(c.to)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            ))}

            {/* Load more */}
            {hasMore && (
              <div className="pt-2 text-center">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={loadMore}
                  disabled={isLoadingMore}
                >
                  {isLoadingMore ? (
                    <RefreshCw className="mr-2 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ChevronDown className="mr-2 h-3.5 w-3.5" />
                  )}
                  {isLoadingMore
                    ? 'Loading…'
                    : `Load more (${total - logs.length} remaining)`}
                </Button>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
