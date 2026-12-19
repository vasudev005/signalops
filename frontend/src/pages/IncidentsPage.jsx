import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Flame, Search } from 'lucide-react';
import { incidentService, serviceService } from '../services/domainServices';
import { PageHeader } from '../components/PageHeader';
import { StatusBadge } from '../components/StatusBadge';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/FeedbackStates';
import { Pagination } from '../components/Pagination';
import { extractErrorMessage, formatRelativeTime } from '../utils/formatters';

export function IncidentsPage() {
  const [incidents, setIncidents] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [services, setServices] = useState([]);
  const [filters, setFilters] = useState({
    search: '',
    status: '',
    priority: '',
    serviceId: '',
    environment: '',
    page: 1
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadIncidents = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page: filters.page, limit: 20 };
      if (filters.search) params.search = filters.search;
      if (filters.status) params.status = filters.status;
      if (filters.priority) params.priority = filters.priority;
      if (filters.serviceId) params.serviceId = filters.serviceId;
      if (filters.environment) params.environment = filters.environment;

      const [incRes, svcRes] = await Promise.all([
        incidentService.list(params),
        serviceService.list({ limit: 100 })
      ]);
      setIncidents(incRes.items || []);
      setPagination(incRes.pagination);
      setServices(svcRes.items || []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load incidents'));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    void loadIncidents();
  }, [loadIncidents]);

  return (
    <div>
      <PageHeader
        title="Incidents"
        subtitle="Correlated operational incidents, priority triage, ownership, and resolution lifecycle."
        breadcrumbs={[{ label: 'Dashboard', to: '/' }, { label: 'Incidents' }]}
      />

      {/* Filter Bar */}
      <div className="mb-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 rounded-xl border border-slate-800 bg-navy-900/70 p-4">
        <div className="relative">
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search INC-# or title..."
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value, page: 1 }))}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 pl-9 pr-3 py-2 text-sm text-slate-100"
          />
        </div>

        <select
          value={filters.status}
          onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value, page: 1 }))}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
        >
          <option value="">All Statuses</option>
          <option value="OPEN">OPEN</option>
          <option value="ACKNOWLEDGED">ACKNOWLEDGED</option>
          <option value="IN_PROGRESS">IN PROGRESS</option>
          <option value="RESOLVED">RESOLVED</option>
        </select>

        <select
          value={filters.priority}
          onChange={(e) => setFilters((f) => ({ ...f, priority: e.target.value, page: 1 }))}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
        >
          <option value="">All Priorities</option>
          <option value="P1">P1 (Critical)</option>
          <option value="P2">P2 (High)</option>
          <option value="P3">P3 (Medium)</option>
          <option value="P4">P4 (Low)</option>
        </select>

        <select
          value={filters.serviceId}
          onChange={(e) => setFilters((f) => ({ ...f, serviceId: e.target.value, page: 1 }))}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
        >
          <option value="">All Services</option>
          {services.map((s) => (
            <option key={s._id} value={s._id}>
              {s.name}
            </option>
          ))}
        </select>

        <select
          value={filters.environment}
          onChange={(e) => setFilters((f) => ({ ...f, environment: e.target.value, page: 1 }))}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
        >
          <option value="">All Environments</option>
          <option value="PRODUCTION">PRODUCTION</option>
          <option value="STAGING">STAGING</option>
          <option value="DEVELOPMENT">DEVELOPMENT</option>
        </select>
      </div>

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadIncidents} />
      ) : incidents.length === 0 ? (
        <EmptyState
          icon={Flame}
          title="No incidents match these filters"
          description="Incidents are automatically created and correlated when alerts are ingested."
        />
      ) : (
        <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-xs uppercase text-slate-400">
                <th className="py-2.5 pr-4">Incident</th>
                <th className="py-2.5 pr-4">Priority</th>
                <th className="py-2.5 pr-4">Status</th>
                <th className="py-2.5 pr-4">Service</th>
                <th className="py-2.5 pr-4">Assignee</th>
                <th className="py-2.5 pr-4">Signals</th>
                <th className="py-2.5">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {incidents.map((inc) => (
                <tr key={inc._id} className="hover:bg-slate-800/30">
                  <td className="py-3 pr-4">
                    <Link
                      to={`/incidents/${inc._id}`}
                      className="font-semibold text-sky-400 hover:text-sky-300 text-xs font-mono"
                    >
                      {inc.incidentNumber}
                    </Link>
                    <Link
                      to={`/incidents/${inc._id}`}
                      className="block font-medium text-slate-100 hover:text-sky-300 mt-0.5"
                    >
                      {inc.title}
                    </Link>
                  </td>
                  <td className="py-3 pr-4">
                    <StatusBadge value={inc.priority} />
                  </td>
                  <td className="py-3 pr-4">
                    <StatusBadge value={inc.status} />
                  </td>
                  <td className="py-3 pr-4">
                    <span className="text-slate-200 block">{inc.serviceId?.name || '—'}</span>
                    <StatusBadge value={inc.environment} className="mt-1" />
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-300">
                    {inc.assignedTo?.name || (
                      <span className="text-amber-400/90">Unassigned</span>
                    )}
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-300 font-mono">
                    {inc.alertCount} alert{inc.alertCount === 1 ? '' : 's'} ({inc.totalAlertOccurrences}x)
                  </td>
                  <td className="py-3 text-xs text-slate-400">
                    {formatRelativeTime(inc.lastActivityAt || inc.updatedAt)}
                  </td>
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
