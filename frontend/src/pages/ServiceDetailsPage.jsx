import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Copy, KeyRound, Power } from 'lucide-react';
import {
  alertService,
  incidentService,
  serviceService,
  userService
} from '../services/domainServices';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/PageHeader';
import { StatusBadge } from '../components/StatusBadge';
import { ConfirmModal } from '../components/ConfirmModal';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/FeedbackStates';
import { extractErrorMessage, formatDateTime } from '../utils/formatters';

export function ServiceDetailsPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const canManage = user && ['ADMIN', 'MANAGER'].includes(user.role);

  const [service, setService] = useState(null);
  const [summary, setSummary] = useState({ activeAlerts: 0, openIncidents: 0 });
  const [alerts, setAlerts] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [engineers, setEngineers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [editForm, setEditForm] = useState({
    name: '',
    description: '',
    environment: 'PRODUCTION',
    criticality: 'HIGH',
    ownerId: ''
  });
  const [saving, setSaving] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null);
  const [rotatedKey, setRotatedKey] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [svcRes, alertRes, incRes, engRes] = await Promise.all([
        serviceService.getById(id),
        alertService.list({ serviceId: id, limit: 20 }),
        incidentService.list({ serviceId: id, limit: 20 }),
        userService.listEngineers()
      ]);
      const svc = svcRes.service;
      setService(svc);
      setSummary(svcRes.summary || { activeAlerts: 0, openIncidents: 0 });
      setAlerts(alertRes.items || []);
      setIncidents(incRes.items || []);
      setEngineers(engRes.items || []);
      setEditForm({
        name: svc.name,
        description: svc.description || '',
        environment: svc.environment,
        criticality: svc.criticality,
        ownerId: svc.ownerId?._id || ''
      });
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load service details'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await serviceService.update(id, {
        ...editForm,
        ownerId: editForm.ownerId || null
      });
      toast.success('Service updated', 'Service configuration saved.');
      await loadData();
    } catch (err) {
      toast.error('Update failed', extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const executeConfirmAction = async () => {
    if (!confirmAction) return;
    setSaving(true);
    try {
      if (confirmAction === 'toggle') {
        const nextStatus = service.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
        if (nextStatus === 'INACTIVE') {
          await serviceService.deactivate(id);
        } else {
          await serviceService.update(id, { status: 'ACTIVE' });
        }
        toast.success('Service status updated', `Service is now ${nextStatus}.`);
      } else if (confirmAction === 'rotate') {
        const res = await serviceService.rotateKey(id);
        setRotatedKey(res.ingestKey);
        toast.success('API Key rotated', 'Previous ingestion key is now invalid.');
      }
      setConfirmAction(null);
      await loadData();
    } catch (err) {
      toast.error('Action failed', extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorState message={error} onRetry={loadData} />;
  if (!service) return null;

  return (
    <div>
      <PageHeader
        title={service.name}
        subtitle={`Service ID: ${service._id} · Key Prefix: ${service.ingestKeyPrefix}...`}
        breadcrumbs={[
          { label: 'Dashboard', to: '/' },
          { label: 'Services', to: '/services' },
          { label: service.name }
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge value={service.environment} />
            <StatusBadge value={service.criticality} />
            <StatusBadge value={service.status} />
            {canManage && (
              <>
                <button
                  type="button"
                  onClick={() => setConfirmAction('rotate')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Rotate Key
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAction('toggle')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white ${
                    service.status === 'ACTIVE'
                      ? 'bg-red-600/90 hover:bg-red-500'
                      : 'bg-emerald-600 hover:bg-emerald-500'
                  }`}
                >
                  <Power className="h-3.5 w-3.5" />
                  {service.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                </button>
              </>
            )}
          </div>
        }
      />

      {rotatedKey && (
        <div className="mb-6 rounded-xl border border-amber-500/40 bg-amber-950/20 p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-amber-200">
              New Service Ingestion Key (copy now; shown once):
            </p>
            <button
              type="button"
              onClick={() => navigator.clipboard.writeText(rotatedKey)}
              className="inline-flex items-center gap-1 rounded bg-slate-800 px-2.5 py-1 text-xs text-slate-200"
            >
              <Copy className="h-3 w-3" /> Copy
            </button>
          </div>
          <code className="block mt-2 text-xs font-mono text-emerald-300 break-all">
            {rotatedKey}
          </code>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-4">
          <span className="text-xs text-slate-400">Open Incidents</span>
          <p className="text-2xl font-bold text-amber-300 mt-1">{summary.openIncidents}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-4">
          <span className="text-xs text-slate-400">Active Alerts</span>
          <p className="text-2xl font-bold text-sky-400 mt-1">{summary.activeAlerts}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-4">
          <span className="text-xs text-slate-400">Key Last Rotated</span>
          <p className="text-sm font-medium text-slate-200 mt-2">
            {formatDateTime(service.ingestKeyLastRotatedAt)}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Service Configuration */}
        <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-5">
          <h2 className="text-sm font-semibold text-slate-200 mb-4">Service Configuration</h2>
          <form onSubmit={handleSave} className="space-y-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Name</label>
              <input
                type="text"
                disabled={!canManage}
                value={editForm.name}
                onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Description</label>
              <textarea
                rows={2}
                disabled={!canManage}
                value={editForm.description}
                onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Environment</label>
              <select
                disabled={!canManage}
                value={editForm.environment}
                onChange={(e) => setEditForm((f) => ({ ...f, environment: e.target.value }))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 disabled:opacity-60"
              >
                <option value="PRODUCTION">PRODUCTION</option>
                <option value="STAGING">STAGING</option>
                <option value="DEVELOPMENT">DEVELOPMENT</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Criticality</label>
              <select
                disabled={!canManage}
                value={editForm.criticality}
                onChange={(e) => setEditForm((f) => ({ ...f, criticality: e.target.value }))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 disabled:opacity-60"
              >
                <option value="CRITICAL">CRITICAL</option>
                <option value="HIGH">HIGH</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="LOW">LOW</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Owner</label>
              <select
                disabled={!canManage}
                value={editForm.ownerId}
                onChange={(e) => setEditForm((f) => ({ ...f, ownerId: e.target.value }))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 disabled:opacity-60"
              >
                <option value="">Unassigned</option>
                {engineers.map((eng) => (
                  <option key={eng.id} value={eng.id}>
                    {eng.name} ({eng.role})
                  </option>
                ))}
              </select>
            </div>
            {canManage && (
              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-lg bg-sky-600 hover:bg-sky-500 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            )}
          </form>
        </div>

        {/* Service Incidents & Alerts */}
        <div className="lg:col-span-2 space-y-6">
          <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-5">
            <h2 className="text-sm font-semibold text-slate-200 mb-3">Recent Incidents</h2>
            {incidents.length === 0 ? (
              <EmptyState title="No incidents for this service" />
            ) : (
              <div className="space-y-2">
                {incidents.map((inc) => (
                  <Link
                    key={inc._id}
                    to={`/incidents/${inc._id}`}
                    className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-4 py-2.5 hover:border-slate-700"
                  >
                    <div>
                      <span className="text-xs font-mono text-sky-400 mr-2">
                        {inc.incidentNumber}
                      </span>
                      <span className="text-sm text-slate-100">{inc.title}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge value={inc.priority} />
                      <StatusBadge value={inc.status} />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-5">
            <h2 className="text-sm font-semibold text-slate-200 mb-3">Recent Alerts</h2>
            {alerts.length === 0 ? (
              <EmptyState title="No alerts ingested for this service" />
            ) : (
              <div className="space-y-2">
                {alerts.map((alert) => (
                  <Link
                    key={alert._id}
                    to={`/alerts/${alert._id}`}
                    className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-4 py-2.5 hover:border-slate-700"
                  >
                    <div>
                      <span className="text-sm text-slate-100 block">{alert.title}</span>
                      <span className="text-xs text-slate-400">
                        {alert.occurrenceCount}x · {formatDateTime(alert.lastSeenAt)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge value={alert.severity} />
                      <StatusBadge value={alert.status} />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <ConfirmModal
        open={Boolean(confirmAction)}
        destructive={confirmAction === 'toggle' && service.status === 'ACTIVE'}
        title={
          confirmAction === 'rotate'
            ? 'Rotate Service Ingestion Key?'
            : service.status === 'ACTIVE'
              ? 'Deactivate Service?'
              : 'Activate Service?'
        }
        message={
          confirmAction === 'rotate'
            ? 'Rotating the key immediately invalidates the existing X-Service-Key for all monitoring integrations.'
            : service.status === 'ACTIVE'
              ? 'Deactivating this service will block incoming alert ingestion until reactivated.'
              : 'Reactivating this service will allow alert ingestion again.'
        }
        confirmLabel={confirmAction === 'rotate' ? 'Rotate Key' : 'Confirm'}
        loading={saving}
        onConfirm={executeConfirmAction}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
