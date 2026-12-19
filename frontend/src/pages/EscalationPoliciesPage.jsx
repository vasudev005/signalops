import { useCallback, useEffect, useState } from 'react';
import { Play, Plus, ShieldAlert, X } from 'lucide-react';
import {
  escalationService,
  serviceService,
  userService
} from '../services/domainServices';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/PageHeader';
import { StatusBadge } from '../components/StatusBadge';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/FeedbackStates';
import { extractErrorMessage } from '../utils/formatters';

export function EscalationPoliciesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canManage = user && ['ADMIN', 'MANAGER'].includes(user.role);

  const [policies, setPolicies] = useState([]);
  const [services, setServices] = useState([]);
  const [engineers, setEngineers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    name: '',
    description: '',
    serviceId: '',
    environment: '',
    priorities: ['P1', 'P2'],
    ackTimeoutMinutes: 15,
    l1TargetRole: 'MANAGER',
    l1UserId: '',
    l2DelayMinutes: 15,
    l2TargetRole: 'ADMIN'
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [polRes, svcRes, engRes] = await Promise.all([
        escalationService.listPolicies(),
        serviceService.list({ limit: 100 }),
        userService.listEngineers()
      ]);
      setPolicies(polRes.items || []);
      setServices(svcRes.items || []);
      setEngineers(engRes.items || []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load escalation policies'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleTogglePriority = (p) => {
    setForm((f) => {
      const exists = f.priorities.includes(p);
      const next = exists ? f.priorities.filter((x) => x !== p) : [...f.priorities, p];
      return { ...f, priorities: next.length > 0 ? next : [p] };
    });
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const levels = [
        {
          level: 1,
          delayMinutes: 0,
          targetRole: form.l1TargetRole || null,
          targetUserIds: form.l1UserId ? [form.l1UserId] : []
        }
      ];
      if (form.l2TargetRole) {
        levels.push({
          level: 2,
          delayMinutes: Number(form.l2DelayMinutes) || 15,
          targetRole: form.l2TargetRole,
          targetUserIds: []
        });
      }

      await escalationService.createPolicy({
        name: form.name,
        description: form.description,
        serviceId: form.serviceId || null,
        environment: form.environment || null,
        priorities: form.priorities,
        ackTimeoutMinutes: Number(form.ackTimeoutMinutes),
        levels
      });

      toast.success('Policy created', `Escalation policy "${form.name}" is now active.`);
      setShowCreate(false);
      void loadData();
    } catch (err) {
      toast.error('Failed to create policy', extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (policy) => {
    try {
      await escalationService.updatePolicy(policy._id, { isActive: !policy.isActive });
      toast.success('Policy updated', `${policy.name} is now ${!policy.isActive ? 'ACTIVE' : 'INACTIVE'}.`);
      void loadData();
    } catch (err) {
      toast.error('Update failed', extractErrorMessage(err));
    }
  };

  const handleEvaluateNow = async () => {
    setChecking(true);
    try {
      const res = await escalationService.checkNow();
      toast.info(
        'Escalation evaluation complete',
        `Checked ${res.checkedCount} open incident(s); escalated ${res.escalatedCount}.`
      );
    } catch (err) {
      toast.error('Evaluation failed', extractErrorMessage(err));
    } finally {
      setChecking(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Escalation Policies"
        subtitle="Configure acknowledgement timeouts and multi-level escalation rules for unacknowledged incidents."
        breadcrumbs={[{ label: 'Dashboard', to: '/' }, { label: 'Escalation Policies' }]}
        actions={
          canManage ? (
            <>
              <button
                type="button"
                disabled={checking}
                onClick={handleEvaluateNow}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                {checking ? 'Evaluating...' : 'Run Escalation Check'}
              </button>
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 px-3.5 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-4 w-4" />
                New Policy
              </button>
            </>
          ) : null
        }
      />

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : policies.length === 0 ? (
        <EmptyState
          icon={ShieldAlert}
          title="No escalation policies configured"
          description="Create an escalation policy so unacknowledged incidents automatically notify leads and admins."
        />
      ) : (
        <div className="space-y-4">
          {policies.map((policy) => (
            <div
              key={policy._id}
              className="rounded-xl border border-slate-800 bg-navy-900/70 p-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h3 className="text-base font-semibold text-slate-100">{policy.name}</h3>
                    <StatusBadge value={policy.isActive ? 'ACTIVE' : 'INACTIVE'} />
                  </div>
                  {policy.description && (
                    <p className="text-xs text-slate-400 mt-1">{policy.description}</p>
                  )}
                </div>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => handleToggleActive(policy)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                  >
                    {policy.isActive ? 'Disable Policy' : 'Enable Policy'}
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300 mb-4">
                <span>
                  Scope:{' '}
                  <strong>{policy.serviceId?.name || 'All Services'}</strong> /{' '}
                  <strong>{policy.environment || 'All Environments'}</strong>
                </span>
                <span>·</span>
                <span>
                  Ack Timeout: <strong>{policy.ackTimeoutMinutes}m</strong>
                </span>
                <span>·</span>
                <span className="inline-flex items-center gap-1">
                  Priorities:{' '}
                  {policy.priorities.map((p) => (
                    <StatusBadge key={p} value={p} />
                  ))}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {policy.levels.map((lvl) => (
                  <div
                    key={lvl.level}
                    className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-xs"
                  >
                    <p className="font-semibold text-sky-300">
                      Level {lvl.level}{' '}
                      <span className="text-slate-400 font-normal">
                        ({lvl.level === 1 ? `after ${policy.ackTimeoutMinutes}m` : `+${lvl.delayMinutes}m`})
                      </span>
                    </p>
                    <p className="text-slate-300 mt-1">
                      Target Role: {lvl.targetRole || 'None'}
                    </p>
                    {lvl.targetUserIds?.length > 0 && (
                      <p className="text-slate-400 mt-0.5">
                        Users: {lvl.targetUserIds.map((u) => u.name).join(', ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {showCreate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-slate-100">Create Escalation Policy</h2>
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
                <label className="block text-xs text-slate-300 mb-1">Policy Name</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Production Critical SLA"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Service Scope</label>
                  <select
                    value={form.serviceId}
                    onChange={(e) => setForm((f) => ({ ...f, serviceId: e.target.value }))}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                  >
                    <option value="">All Services (Org Default)</option>
                    {services.map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Ack Timeout (minutes)</label>
                  <input
                    type="number"
                    min={1}
                    max={1440}
                    value={form.ackTimeoutMinutes}
                    onChange={(e) => setForm((f) => ({ ...f, ackTimeoutMinutes: e.target.value }))}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">Target Priorities</label>
                <div className="flex gap-2">
                  {['P1', 'P2', 'P3', 'P4'].map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => handleTogglePriority(p)}
                      className={`px-3 py-1 rounded-md text-xs font-semibold border ${
                        form.priorities.includes(p)
                          ? 'bg-sky-500/20 border-sky-500 text-sky-300'
                          : 'bg-slate-950 border-slate-700 text-slate-400'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-2">
                <p className="text-xs font-semibold text-slate-200">Level 1 Target</p>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={form.l1TargetRole}
                    onChange={(e) => setForm((f) => ({ ...f, l1TargetRole: e.target.value }))}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                  >
                    <option value="MANAGER">Role: MANAGER</option>
                    <option value="ENGINEER">Role: ENGINEER</option>
                    <option value="ADMIN">Role: ADMIN</option>
                  </select>
                  <select
                    value={form.l1UserId}
                    onChange={(e) => setForm((f) => ({ ...f, l1UserId: e.target.value }))}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                  >
                    <option value="">+ Optional User</option>
                    {engineers.map((eng) => (
                      <option key={eng.id} value={eng.id}>
                        {eng.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-2">
                <p className="text-xs font-semibold text-slate-200">Level 2 Target</p>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={form.l2TargetRole}
                    onChange={(e) => setForm((f) => ({ ...f, l2TargetRole: e.target.value }))}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                  >
                    <option value="ADMIN">Role: ADMIN</option>
                    <option value="MANAGER">Role: MANAGER</option>
                    <option value="">None (1-level only)</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={1440}
                    value={form.l2DelayMinutes}
                    onChange={(e) => setForm((f) => ({ ...f, l2DelayMinutes: e.target.value }))}
                    placeholder="Delay mins"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                  />
                </div>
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
                  {submitting ? 'Creating...' : 'Create Policy'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
