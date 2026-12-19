import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertOctagon, Plus, Search, X } from 'lucide-react';
import { alertService, serviceService } from '../services/domainServices';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/PageHeader';
import { StatusBadge } from '../components/StatusBadge';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/FeedbackStates';
import { Pagination } from '../components/Pagination';
import { extractErrorMessage, formatDateTime } from '../utils/formatters';

export function AlertsPage() {
  const toast = useToast();
  const [alerts, setAlerts] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [services, setServices] = useState([]);
  const [filters, setFilters] = useState({
    search: '',
    serviceId: '',
    environment: '',
    severity: '',
    status: '',
    page: 1
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Manual alert modal
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    serviceId: '',
    title: '',
    description: '',
    source: 'Manual Console',
    environment: 'PRODUCTION',
    severity: 'HIGH'
  });

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page: filters.page, limit: 20 };
      if (filters.search) params.search = filters.search;
      if (filters.serviceId) params.serviceId = filters.serviceId;
      if (filters.environment) params.environment = filters.environment;
      if (filters.severity) params.severity = filters.severity;
      if (filters.status) params.status = filters.status;

      const [alertRes, svcRes] = await Promise.all([
        alertService.list(params),
        serviceService.list({ limit: 100 })
      ]);
      setAlerts(alertRes.items || []);
      setPagination(alertRes.pagination);
      const svcItems = svcRes.items || [];
      setServices(svcItems);
      setForm((prev) =>
        !prev.serviceId && svcItems.length > 0
          ? { ...prev, serviceId: svcItems[0]._id, environment: svcItems[0].environment }
          : prev
      );
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load alerts'));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts]);

  const handleManualSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await alertService.submitManual(form);
      toast.success(
        res.deduplicated ? 'Alert deduplicated' : 'Alert submitted',
        res.deduplicated
          ? `Merged into existing alert group (occurrences: ${res.alert.occurrenceCount}).`
          : 'Alert ingested and correlated to incident pipeline.'
      );
      setShowModal(false);
      setForm((prev) => ({ ...prev, title: '', description: '' }));
      void loadAlerts();
    } catch (err) {
      toast.error('Submission failed', extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Alerts"
        subtitle="Deduplicated monitoring alert groups and occurrence counts across monitored services."
        breadcrumbs={[{ label: 'Dashboard', to: '/' }, { label: 'Alerts' }]}
        actions={
          <button
            type="button"
            onClick={() => setShowModal(true)}
            disabled={services.length === 0}
            title={services.length === 0 ? 'Register a service first' : 'Submit a manual alert'}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-40"
          >
            <Plus className="h-4 w-4" />
            Submit Manual Alert
          </button>
        }
      />

      {/* Filters */}
      <div className="mb-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 rounded-xl border border-slate-800 bg-navy-900/70 p-4">
        <div className="relative">
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search alerts..."
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value, page: 1 }))}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 pl-9 pr-3 py-2 text-sm text-slate-100"
          />
        </div>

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
          value={filters.severity}
          onChange={(e) => setFilters((f) => ({ ...f, severity: e.target.value, page: 1 }))}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
        >
          <option value="">All Severities</option>
          <option value="CRITICAL">CRITICAL</option>
          <option value="HIGH">HIGH</option>
          <option value="MEDIUM">MEDIUM</option>
          <option value="LOW">LOW</option>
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

        <select
          value={filters.status}
          onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value, page: 1 }))}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
        >
          <option value="">All Statuses</option>
          <option value="ACTIVE">ACTIVE</option>
          <option value="ACKNOWLEDGED">ACKNOWLEDGED</option>
          <option value="RESOLVED">RESOLVED</option>
        </select>
      </div>

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadAlerts} />
      ) : alerts.length === 0 ? (
        <EmptyState
          icon={AlertOctagon}
          title="No alerts found"
          description="Ingest alerts through POST /api/v1/alerts/ingest or submit a manual alert."
        />
      ) : (
        <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-xs uppercase text-slate-400">
                <th className="py-2.5 pr-4">Alert</th>
                <th className="py-2.5 pr-4">Service</th>
                <th className="py-2.5 pr-4">Severity</th>
                <th className="py-2.5 pr-4">Status</th>
                <th className="py-2.5 pr-4">Occurrences</th>
                <th className="py-2.5 pr-4">Incident</th>
                <th className="py-2.5">Last Seen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {alerts.map((alert) => (
                <tr key={alert._id} className="hover:bg-slate-800/30">
                  <td className="py-3 pr-4">
                    <Link
                      to={`/alerts/${alert._id}`}
                      className="font-medium text-slate-100 hover:text-sky-400 block"
                    >
                      {alert.title}
                    </Link>
                    <span className="text-xs text-slate-400">Source: {alert.source}</span>
                  </td>
                  <td className="py-3 pr-4">
                    <span className="text-slate-200 block">{alert.serviceId?.name || '—'}</span>
                    <StatusBadge value={alert.environment} className="mt-1" />
                  </td>
                  <td className="py-3 pr-4">
                    <StatusBadge value={alert.severity} />
                  </td>
                  <td className="py-3 pr-4">
                    <StatusBadge value={alert.status} />
                  </td>
                  <td className="py-3 pr-4 font-mono text-slate-200">{alert.occurrenceCount}x</td>
                  <td className="py-3 pr-4">
                    {alert.incidentId ? (
                      <Link
                        to={`/incidents/${alert.incidentId._id}`}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-400 hover:text-sky-300"
                      >
                        <span>{alert.incidentId.incidentNumber}</span>
                        <StatusBadge value={alert.incidentId.priority} />
                      </Link>
                    ) : (
                      <span className="text-xs text-slate-500">—</span>
                    )}
                  </td>
                  <td className="py-3 text-xs text-slate-400">{formatDateTime(alert.lastSeenAt)}</td>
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

      {/* Manual Alert Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-slate-100">Submit Manual Alert</h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleManualSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Service</label>
                <select
                  required
                  value={form.serviceId}
                  onChange={(e) => {
                    const selected = services.find((s) => s._id === e.target.value);
                    setForm((f) => ({
                      ...f,
                      serviceId: e.target.value,
                      environment: selected ? selected.environment : f.environment
                    }));
                  }}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                >
                  {services.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.name} ({s.environment})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Environment
                  </label>
                  <select
                    value={form.environment}
                    onChange={(e) => setForm((f) => ({ ...f, environment: e.target.value }))}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                  >
                    <option value="PRODUCTION">PRODUCTION</option>
                    <option value="STAGING">STAGING</option>
                    <option value="DEVELOPMENT">DEVELOPMENT</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Severity</label>
                  <select
                    value={form.severity}
                    onChange={(e) => setForm((f) => ({ ...f, severity: e.target.value }))}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                  >
                    <option value="CRITICAL">CRITICAL</option>
                    <option value="HIGH">HIGH</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="LOW">LOW</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Alert Title</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="High error rate on /checkout endpoint"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Source</label>
                <input
                  type="text"
                  required
                  value={form.source}
                  onChange={(e) => setForm((f) => ({ ...f, source: e.target.value }))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Description</label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Observed error rate spike and elevated p99 latency..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-sky-600 hover:bg-sky-500 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {submitting ? 'Submitting...' : 'Submit Alert'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
