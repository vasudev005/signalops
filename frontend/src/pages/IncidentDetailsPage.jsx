import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Info,
  Play,
  ShieldAlert,
  UserCheck
} from 'lucide-react';
import { incidentService } from '../services/domainServices';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/PageHeader';
import { StatusBadge } from '../components/StatusBadge';
import { ErrorState, LoadingSkeleton } from '../components/FeedbackStates';
import { extractErrorMessage, formatDateTime } from '../utils/formatters';

export function IncidentDetailsPage() {
  const { id } = useParams();
  const toast = useToast();

  const [data, setData] = useState(null);
  const [recommendations, setRecommendations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedAssignee, setSelectedAssignee] = useState('');
  const [actionNote, setActionNote] = useState('');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const loadIncident = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [detailRes, recRes] = await Promise.all([
        incidentService.getById(id),
        incidentService.getRecommendations(id)
      ]);
      setData(detailRes);
      setRecommendations(recRes.items || []);
      if (detailRes.incident?.assignedTo?._id) {
        setSelectedAssignee(detailRes.incident.assignedTo._id);
      } else if (recRes.items?.length > 0) {
        setSelectedAssignee(recRes.items[0].user.id);
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load incident'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadIncident();
  }, [loadIncident]);

  const handleAssign = async () => {
    if (!selectedAssignee) return;
    setBusy(true);
    try {
      await incidentService.assign(id, selectedAssignee);
      toast.success('Incident assigned', 'Responder ownership updated.');
      await loadIncident();
    } catch (err) {
      toast.error('Assignment failed', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAcknowledge = async () => {
    setBusy(true);
    try {
      await incidentService.acknowledge(id, actionNote);
      toast.success('Incident acknowledged', 'Escalations paused and status moved to ACKNOWLEDGED.');
      setActionNote('');
      await loadIncident();
    } catch (err) {
      toast.error('Acknowledge failed', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleMoveInProgress = async () => {
    setBusy(true);
    try {
      await incidentService.updateStatus(id, 'IN_PROGRESS', actionNote);
      toast.success('Investigation started', 'Incident status moved to IN_PROGRESS.');
      setActionNote('');
      await loadIncident();
    } catch (err) {
      toast.error('Status update failed', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleResolve = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await incidentService.resolve(id, resolutionNotes);
      toast.success('Incident resolved', 'Incident and correlated alerts marked RESOLVED.');
      setResolutionNotes('');
      await loadIncident();
    } catch (err) {
      toast.error('Resolution failed', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingSkeleton rows={7} />;
  if (error) return <ErrorState message={error} onRetry={loadIncident} />;
  if (!data?.incident) return null;

  const { incident, alerts = [], timeline = [], escalations = [] } = data;

  return (
    <div>
      <PageHeader
        title={`${incident.incidentNumber}: ${incident.title}`}
        subtitle={`Service: ${incident.serviceId?.name || 'Unknown'} · Created ${formatDateTime(incident.createdAt)}`}
        breadcrumbs={[
          { label: 'Dashboard', to: '/' },
          { label: 'Incidents', to: '/incidents' },
          { label: incident.incidentNumber }
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge value={incident.priority} />
            <StatusBadge value={incident.severity} />
            <StatusBadge value={incident.status} />
            <StatusBadge value={incident.environment} />
          </div>
        }
      />

      {/* Priority Rule Explanation */}
      <div className="mb-6 flex items-start gap-3 rounded-xl border border-sky-500/25 bg-sky-950/20 px-4 py-3 text-xs text-sky-200">
        <Info className="h-4 w-4 text-sky-400 shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold">Deterministic Triage Rationale:</span>{' '}
          {incident.priorityReason}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        {/* Left 2 Columns: Summary, Lifecycle Controls & Alerts */}
        <div className="lg:col-span-2 space-y-6">
          {/* Lifecycle Workflow Actions */}
          <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-5">
            <h2 className="text-sm font-semibold text-slate-200 mb-3">
              Incident Lifecycle Controls
            </h2>

            {incident.status === 'RESOLVED' ? (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-4 text-xs text-emerald-200 space-y-1">
                <p className="font-semibold">
                  Resolved by {incident.resolvedBy?.name || 'Responder'} on{' '}
                  {formatDateTime(incident.resolvedAt)}
                </p>
                <p className="text-emerald-100/90 whitespace-pre-wrap">
                  Resolution Notes: {incident.resolutionNotes}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {(incident.status === 'OPEN' || incident.status === 'ACKNOWLEDGED') && (
                  <div className="space-y-3">
                    <input
                      type="text"
                      value={actionNote}
                      onChange={(e) => setActionNote(e.target.value)}
                      placeholder="Optional investigation or acknowledgement note..."
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                    />
                    <div className="flex flex-wrap gap-2">
                      {incident.status === 'OPEN' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleAcknowledge}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Acknowledge Incident
                        </button>
                      )}
                      {incident.status === 'ACKNOWLEDGED' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleMoveInProgress}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                        >
                          <Play className="h-4 w-4" />
                          Start Investigation (In Progress)
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {incident.status === 'IN_PROGRESS' && (
                  <form onSubmit={handleResolve} className="space-y-3">
                    <label className="block text-xs font-medium text-slate-300">
                      Resolution Notes (required to resolve)
                    </label>
                    <textarea
                      required
                      minLength={5}
                      rows={3}
                      value={resolutionNotes}
                      onChange={(e) => setResolutionNotes(e.target.value)}
                      placeholder="Describe root cause mitigation, rollback, or fix applied..."
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Resolve Incident
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>

          {/* Correlated Alerts */}
          <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-5">
            <h2 className="text-sm font-semibold text-slate-200 mb-3">
              Correlated Alerts ({alerts.length})
            </h2>
            <div className="space-y-2.5">
              {alerts.map((alert) => (
                <Link
                  key={alert._id}
                  to={`/alerts/${alert._id}`}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/60 px-4 py-3 hover:border-slate-700"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-100">{alert.title}</p>
                    <p className="text-xs text-slate-400">
                      {alert.source} · {alert.occurrenceCount} occurrence(s) · Last seen{' '}
                      {formatDateTime(alert.lastSeenAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge value={alert.severity} />
                    <StatusBadge value={alert.status} />
                  </div>
                </Link>
              ))}
            </div>
          </div>

          {/* Escalation History */}
          {escalations.length > 0 && (
            <div className="rounded-xl border border-red-500/30 bg-red-950/15 p-5">
              <div className="flex items-center gap-2 mb-3">
                <ShieldAlert className="h-4 w-4 text-red-400" />
                <h2 className="text-sm font-semibold text-red-200">Escalation History</h2>
              </div>
              <div className="space-y-2">
                {escalations.map((esc) => (
                  <div
                    key={esc._id}
                    className="rounded-lg border border-red-500/20 bg-slate-950/60 px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex justify-between text-red-200 font-semibold">
                      <span>Level {esc.level} Escalation</span>
                      <span>{formatDateTime(esc.triggeredAt)}</span>
                    </div>
                    <p className="text-slate-300 mt-1">{esc.reason}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Immutable Timeline */}
          <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-5">
            <h2 className="text-sm font-semibold text-slate-200 mb-4">Incident Activity Timeline</h2>
            <div className="space-y-3">
              {timeline.map((item) => (
                <div
                  key={item._id}
                  className="flex items-start gap-3 border-l-2 border-slate-700 pl-3 py-1"
                >
                  <Clock className="h-3.5 w-3.5 text-slate-400 mt-0.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-slate-200">{item.description}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {item.actorName} · {item.action} · {formatDateTime(item.createdAt)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Ownership & Recommendations */}
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-5 space-y-4">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-sky-400" />
              <h2 className="text-sm font-semibold text-slate-200">Responder Assignment</h2>
            </div>

            <div className="text-xs space-y-1 text-slate-300">
              <p>
                <span className="text-slate-400">Current Assignee:</span>{' '}
                <strong className="text-slate-100">
                  {incident.assignedTo?.name || 'Unassigned'}
                </strong>
              </p>
              {incident.acknowledgedBy && (
                <p>
                  <span className="text-slate-400">Acknowledged By:</span>{' '}
                  {incident.acknowledgedBy.name} ({formatDateTime(incident.acknowledgedAt)})
                </p>
              )}
              <p>
                <span className="text-slate-400">Escalation Level:</span> {incident.escalationLevel}
              </p>
            </div>

            <div className="pt-3 border-t border-slate-800 space-y-3">
              <label className="block text-xs font-medium text-slate-300">
                Assign / Reassign Responder
              </label>
              <select
                value={selectedAssignee}
                onChange={(e) => setSelectedAssignee(e.target.value)}
                disabled={incident.status === 'RESOLVED'}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 disabled:opacity-50"
              >
                <option value="">Select responder...</option>
                {recommendations.map((rec) => (
                  <option key={rec.user.id} value={rec.user.id}>
                    {rec.user.name} ({rec.user.role}) — {rec.activeIncidents} active
                    {rec.isServiceOwner ? ' ★ Owner' : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy || !selectedAssignee || incident.status === 'RESOLVED'}
                onClick={handleAssign}
                className="w-full rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 py-2 text-xs font-semibold text-slate-100 disabled:opacity-40"
              >
                {incident.assignedTo ? 'Reassign Incident' : 'Assign Incident'}
              </button>
            </div>

            {recommendations.length > 0 && (
              <div className="pt-3 border-t border-slate-800">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Workload Recommendations
                </p>
                <div className="space-y-2">
                  {recommendations.slice(0, 3).map((rec) => (
                    <div
                      key={rec.user.id}
                      className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-slate-200">{rec.user.name}</span>
                        <StatusBadge value={rec.user.role} />
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1">{rec.reason}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
