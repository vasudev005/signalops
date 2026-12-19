import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, KeyRound, Plus, Search, Server, X } from 'lucide-react';
import { serviceService, userService } from '../services/domainServices';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/PageHeader';
import { StatusBadge } from '../components/StatusBadge';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/FeedbackStates';
import { Pagination } from '../components/Pagination';
import { extractErrorMessage } from '../utils/formatters';

export function ServicesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canManage = user && ['ADMIN', 'MANAGER'].includes(user.role);

  const [services, setServices] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [engineers, setEngineers] = useState([]);
  const [filters, setFilters] = useState({
    search: '',
    environment: '',
    criticality: '',
    status: '',
    page: 1
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [createdKeyInfo, setCreatedKeyInfo] = useState(null);
  const [form, setForm] = useState({
    name: '',
    description: '',
    environment: 'PRODUCTION',
    criticality: 'HIGH',
    ownerId: ''
  });

  const loadServices = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page: filters.page, limit: 20 };
      if (filters.search) params.search = filters.search;
      if (filters.environment) params.environment = filters.environment;
      if (filters.criticality) params.criticality = filters.criticality;
      if (filters.status) params.status = filters.status;

      const [svcRes, engRes] = await Promise.all([
        serviceService.list(params),
        userService.listEngineers()
      ]);
      setServices(svcRes.items || []);
      setPagination(svcRes.pagination);
      setEngineers(engRes.items || []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load services'));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    void loadServices();
  }, [loadServices]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await serviceService.create({
        ...form,
        ownerId: form.ownerId || null
      });
      toast.success('Service registered', `${res.service.name} is now active.`);
      setShowCreate(false);
      setForm({
        name: '',
        description: '',
        environment: 'PRODUCTION',
        criticality: 'HIGH',
        ownerId: ''
      });
      setCreatedKeyInfo({
        serviceName: res.service.name,
        serviceId: res.service._id,
        ingestKey: res.ingestKey
      });
      void loadServices();
    } catch (err) {
      toast.error('Failed to register service', extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const copyKey = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Copied', 'Ingestion API key copied to clipboard.');
    } catch {
      toast.info('Copy manually', 'Clipboard access unavailable.');
    }
  };

  return (
    <div>
      <PageHeader
        title="Monitored Services"
        subtitle="Manage applications, criticality tiers, service ownership, and ingestion API keys."
        breadcrumbs={[{ label: 'Dashboard', to: '/' }, { label: 'Services' }]}
        actions={
          canManage ? (
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 px-3.5 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-4 w-4" />
              Register Service
            </button>
          ) : null
        }
      />

      {/* Filters */}
      <div className="mb-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-xl border border-slate-800 bg-navy-900/70 p-4">
        <div className="relative">
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search services..."
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value, page: 1 }))}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 pl-9 pr-3 py-2 text-sm text-slate-100"
          />
        </div>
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
          value={filters.criticality}
          onChange={(e) => setFilters((f) => ({ ...f, criticality: e.target.value, page: 1 }))}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
        >
          <option value="">All Criticalities</option>
          <option value="CRITICAL">CRITICAL</option>
          <option value="HIGH">HIGH</option>
          <option value="MEDIUM">MEDIUM</option>
          <option value="LOW">LOW</option>
        </select>
        <select
          value={filters.status}
          onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value, page: 1 }))}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
        >
          <option value="">All Statuses</option>
          <option value="ACTIVE">ACTIVE</option>
          <option value="INACTIVE">INACTIVE</option>
        </select>
      </div>

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadServices} />
      ) : services.length === 0 ? (
        <EmptyState
          icon={Server}
          title="No services registered"
          description="Register monitored applications or microservices to start ingesting alerts."
        />
      ) : (
        <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-xs uppercase text-slate-400">
                <th className="py-2.5 pr-4">Service</th>
                <th className="py-2.5 pr-4">Environment</th>
                <th className="py-2.5 pr-4">Criticality</th>
                <th className="py-2.5 pr-4">Owner</th>
                <th className="py-2.5 pr-4">API Key Prefix</th>
                <th className="py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {services.map((svc) => (
                <tr key={svc._id} className="hover:bg-slate-800/30">
                  <td className="py-3 pr-4">
                    <Link
                      to={`/services/${svc._id}`}
                      className="font-semibold text-sky-400 hover:text-sky-300"
                    >
                      {svc.name}
                    </Link>
                    {svc.description && (
                      <p className="text-xs text-slate-400 truncate max-w-xs">{svc.description}</p>
                    )}
                  </td>
                  <td className="py-3 pr-4">
                    <StatusBadge value={svc.environment} />
                  </td>
                  <td className="py-3 pr-4">
                    <StatusBadge value={svc.criticality} />
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-300">
                    {svc.ownerId?.name || 'Unassigned'}
                  </td>
                  <td className="py-3 pr-4 font-mono text-xs text-slate-400">
                    {svc.ingestKeyPrefix}...
                  </td>
                  <td className="py-3">
                    <StatusBadge value={svc.status} />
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

      {/* Create Service Modal */}
      {showCreate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-slate-100">Register Monitored Service</h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Service Name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="checkout-api"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                />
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
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Criticality
                  </label>
                  <select
                    value={form.criticality}
                    onChange={(e) => setForm((f) => ({ ...f, criticality: e.target.value }))}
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
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Service Owner
                </label>
                <select
                  value={form.ownerId}
                  onChange={(e) => setForm((f) => ({ ...f, ownerId: e.target.value }))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                >
                  <option value="">Unassigned</option>
                  {engineers.map((eng) => (
                    <option key={eng.id} value={eng.id}>
                      {eng.name} ({eng.role})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-sky-600 hover:bg-sky-500 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {submitting ? 'Creating...' : 'Create Service'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* One-time API Key Display Modal */}
      {createdKeyInfo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-amber-500/40 bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-center gap-2 text-amber-300 mb-2">
              <KeyRound className="h-5 w-5" />
              <h2 className="text-base font-semibold">Save Service Ingestion Key</h2>
            </div>
            <p className="text-xs text-slate-300 mb-4">
              This API key for <strong>{createdKeyInfo.serviceName}</strong> is displayed once and
              cannot be retrieved later. Store it securely in your monitoring integration.
            </p>
            <div className="rounded-lg border border-slate-700 bg-slate-950 p-3 flex items-center justify-between gap-2">
              <code className="text-xs font-mono text-emerald-300 break-all">
                {createdKeyInfo.ingestKey}
              </code>
              <button
                type="button"
                onClick={() => void copyKey(createdKeyInfo.ingestKey)}
                className="shrink-0 rounded bg-slate-800 hover:bg-slate-700 px-2.5 py-1.5 text-xs text-slate-200 inline-flex items-center gap-1"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy
              </button>
            </div>
            <p className="text-[11px] text-slate-400 mt-3">
              Service ID: <code className="text-slate-200">{createdKeyInfo.serviceId}</code> ·
              Header: <code className="text-slate-200">X-Service-Key</code>
            </p>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setCreatedKeyInfo(null)}
                className="rounded-lg bg-sky-600 hover:bg-sky-500 px-4 py-2 text-xs font-semibold text-white"
              >
                I have stored this key
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
