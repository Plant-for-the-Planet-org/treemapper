'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, AtSign, Check, RefreshCw, X } from 'lucide-react';
import { toast } from 'react-toastify';
import { getAdminJoinDomains, reviewJoinDomain } from '@shared-core/fetchApi/api.fetch';
import { useToken } from '@/context/useTokenContext';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Modal, Textarea } from './workspace-ui';

type DomainStatus = 'pending' | 'approved' | 'rejected';

interface DomainRequest {
  uid: string;
  domain: string;
  status: DomainStatus;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  projectUid: string;
  projectName: string;
  workspaceUid: string;
  workspaceName: string;
  requestedByName: string | null;
  requestedByEmail: string | null;
}

const TABS: { key: DomainStatus; label: string }[] = [
  { key: 'pending', label: 'Pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
];

const STATUS_BADGE: Record<DomainStatus, { variant: 'warning' | 'success' | 'destructive'; label: string }> = {
  pending: { variant: 'warning', label: 'Pending' },
  approved: { variant: 'success', label: 'Approved' },
  rejected: { variant: 'destructive', label: 'Rejected' },
};

function formatDate(dateStr: string | null): string {
  if (!dateStr) return '';
  return new Date(dateStr).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

// Superadmin only. Every email domain a project asks for lands here, from every
// workspace, and matches nobody until it is approved. Approving lets new users
// on that domain join the project in one click, so check that the domain really
// belongs to the organization behind the project before saying yes.
export function DomainRequestsSection() {
  const { accessToken } = useToken();
  const [tab, setTab] = useState<DomainStatus>('pending');
  const [requests, setRequests] = useState<DomainRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<DomainRequest | null>(null);
  const [reason, setReason] = useState('');

  const fetchRequests = useCallback(async () => {
    if (!accessToken) return;
    setIsLoading(true);
    setError(null);
    const res = await getAdminJoinDomains(accessToken, tab);
    setIsLoading(false);
    if (res?.statusCode !== 200 || !Array.isArray(res.data)) {
      setError(res?.message || 'Failed to load domain requests.');
      return;
    }
    setRequests(res.data);
  }, [accessToken, tab]);

  useEffect(() => {
    fetchRequests();
  }, [fetchRequests]);

  const decide = async (request: DomainRequest, decision: 'approve' | 'reject', note?: string) => {
    setBusyUid(request.uid);
    try {
      const res = await reviewJoinDomain(accessToken, request.uid, decision, note);
      if (res?.statusCode === 200) {
        toast.success(decision === 'approve' ? `${request.domain} approved` : `${request.domain} rejected`);
        // The row now belongs to another tab.
        setRequests((list) => list.filter((r) => r.uid !== request.uid));
      } else {
        toast.error(res?.message || 'Could not save the decision');
      }
    } finally {
      setBusyUid(null);
    }
  };

  const confirmReject = async () => {
    if (!rejecting) return;
    const target = rejecting;
    setRejecting(null);
    await decide(target, 'reject', reason.trim() || undefined);
    setReason('');
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle>Domain Requests</CardTitle>
            <p className="mt-0.5 text-sm text-gray-500">
              Email domains that projects want to use for one-click join. Only superadmins see this. Requests come from every workspace.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={fetchRequests} disabled={isLoading}>
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </CardHeader>

      <CardContent>
        <div className="mb-4 flex gap-1 border-b border-gray-200">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
                tab === t.key
                  ? 'border-[#007A49] text-[#007A49]'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'pending' && (
          <p className="mb-4 text-xs text-gray-500">
            Before you approve, check that the domain belongs to the organization that runs the project, for example from its website. Once approved, every new user with that email domain is offered the project and joins as a contributor.
          </p>
        )}

        {isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-12 rounded-md bg-gray-50 animate-pulse" />
            ))}
          </div>
        ) : error ? (
          <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <AlertTriangle className="h-4 w-4 flex-shrink-0" />
            {error}
          </div>
        ) : requests.length === 0 ? (
          <div className="py-12 text-center text-sm text-gray-500">
            <AtSign className="mx-auto mb-2 h-6 w-6 text-gray-300" />
            No {tab} domain requests.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b bg-gray-50">
                  <th className="text-left p-3 text-xs font-medium text-gray-500 uppercase tracking-wide">Domain</th>
                  <th className="text-left p-3 text-xs font-medium text-gray-500 uppercase tracking-wide">Project</th>
                  <th className="text-left p-3 text-xs font-medium text-gray-500 uppercase tracking-wide">Requested by</th>
                  <th className="text-left p-3 text-xs font-medium text-gray-500 uppercase tracking-wide">
                    {tab === 'pending' ? 'Requested' : 'Decided'}
                  </th>
                  <th className="text-left p-3 text-xs font-medium text-gray-500 uppercase tracking-wide">Status</th>
                  <th className="p-3" />
                </tr>
              </thead>
              <tbody>
                {requests.map((req) => {
                  const busy = busyUid === req.uid;
                  return (
                    <tr key={req.uid} className="border-b align-top">
                      <td className="p-3 text-sm font-mono text-gray-900">@{req.domain}</td>
                      <td className="p-3 text-sm text-gray-600">
                        <div className="text-gray-900">{req.projectName}</div>
                        <div className="text-xs text-gray-500">{req.workspaceName}</div>
                      </td>
                      <td className="p-3 text-sm text-gray-600">
                        <div>{req.requestedByName || 'Unknown'}</div>
                        {req.requestedByEmail && <div className="text-xs text-gray-500">{req.requestedByEmail}</div>}
                      </td>
                      <td className="p-3 text-sm text-gray-600">
                        {formatDate(tab === 'pending' ? req.createdAt : req.reviewedAt)}
                      </td>
                      <td className="p-3">
                        <Badge variant={STATUS_BADGE[req.status].variant}>{STATUS_BADGE[req.status].label}</Badge>
                        {req.status === 'rejected' && req.reviewNote && (
                          <div className="mt-1 text-xs text-gray-500 max-w-[16rem]">{req.reviewNote}</div>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="flex justify-end gap-2">
                          {req.status !== 'approved' && (
                            <Button variant="primary" size="sm" disabled={busy} onClick={() => decide(req, 'approve')}>
                              <Check className="mr-1.5 h-3.5 w-3.5" />
                              Approve
                            </Button>
                          )}
                          {req.status !== 'rejected' && (
                            <Button variant="outline" size="sm" disabled={busy} onClick={() => { setReason(''); setRejecting(req); }}>
                              <X className="mr-1.5 h-3.5 w-3.5" />
                              {req.status === 'approved' ? 'Revoke' : 'Reject'}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>

      <Modal
        isOpen={!!rejecting}
        onClose={() => setRejecting(null)}
        title={rejecting?.status === 'approved' ? `Revoke @${rejecting?.domain}?` : `Reject @${rejecting?.domain}?`}
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            {rejecting?.status === 'approved'
              ? 'New users on this domain will no longer be offered the project. People who already joined stay.'
              : 'The project admins will see that this domain was rejected.'}
          </p>
          <div className="space-y-1.5">
            <label htmlFor="domain-reject-reason" className="text-sm font-medium text-gray-700">Reason (optional)</label>
            <Textarea
              id="domain-reject-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
              placeholder="For example: this domain does not belong to the school."
            />
            <p className="text-xs text-gray-500">The project admins can read this.</p>
          </div>
          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={() => setRejecting(null)}>Cancel</Button>
            <Button variant="destructive" onClick={confirmReject}>
              {rejecting?.status === 'approved' ? 'Revoke' : 'Reject'}
            </Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}
