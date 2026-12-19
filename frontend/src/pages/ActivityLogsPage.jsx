import { useCallback, useEffect, useState } from 'react';
import { FileText, Search } from 'lucide-react';
import { activityService } from '../services/domainServices';
import { PageHeader } from '../components/PageHeader';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/FeedbackStates';
import { Pagination } from '../components/Pagination';
import { extractErrorMessage, formatDateTime } from '../utils/formatters';

export function ActivityLogsPage() {
  const [logs, setLogs] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [filters, setFilters] = useState({
    search: '',
    resourceType: '',
    page: 1
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page: filters.page, limit: 30 };
      if (filters.search) params.search = filters.search;
      if (filters.resourceType) params.resourceType = filters.resourceType;

      const data = await activityService.list(params);
      setLogs(data.items || []);
      setPagination(data.pagination);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load activity logs'));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  return (
    <div>
      <PageHeader
        title="Activity &amp; Audit Logs"
        subtitle="Immutable chronological audit trail of operational, security, and lifecycle events."
        breadcrumbs={[{ label: 'Dashboard', to: '/' }, { label: 'Activity Logs' }]}
      />

      <div className="mb-5 grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-800 bg-navy-900/70 p-4">
        <div className="relative">
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search actor, action, or description..."
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value, page: 1 }))}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 pl-9 pr-3 py-2 text-sm text-slate-100"
          />
        </div>

        <select
          value={filters.resourceType}
          onChange={(e) => setFilters((f) => ({ ...f, resourceType: e.target.value, page: 1 }))}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
        >
          <option value="">All Resource Types</option>
          <option value="AUTH">AUTH</option>
          <option value="ORGANIZATION">ORGANIZATION</option>
          <option value="USER">USER</option>
          <option value="SERVICE">SERVICE</option>
          <option value="ALERT">ALERT</option>
          <option value="INCIDENT">INCIDENT</option>
          <option value="ESCALATION_POLICY">ESCALATION POLICY</option>
        </select>
      </div>

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadLogs} />
      ) : logs.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No audit events found"
          description="Operational actions automatically generate immutable audit log entries."
        />
      ) : (
        <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 uppercase text-slate-400">
                <th className="py-2.5 pr-4">Timestamp</th>
                <th className="py-2.5 pr-4">Actor</th>
                <th className="py-2.5 pr-4">Action</th>
                <th className="py-2.5 pr-4">Resource</th>
                <th className="py-2.5">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {logs.map((log) => (
                <tr key={log._id} className="hover:bg-slate-800/30">
                  <td className="py-3 pr-4 text-slate-400 whitespace-nowrap">
                    {formatDateTime(log.createdAt)}
                  </td>
                  <td className="py-3 pr-4 text-slate-200 whitespace-nowrap">
                    {log.actorName}{' '}
                    <span className="text-[10px] text-slate-500">({log.actorType})</span>
                  </td>
                  <td className="py-3 pr-4 font-mono text-sky-300 whitespace-nowrap">
                    {log.action}
                  </td>
                  <td className="py-3 pr-4 text-slate-300 whitespace-nowrap">
                    {log.resourceType}
                  </td>
                  <td className="py-3 text-slate-200">{log.description}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <Pagination
            pagination={pagination}
            onPageChange={(page) => setFilters((f) => ({ ...f, page }))}
          />
        </div>
      )}
    </div>
  );
}
