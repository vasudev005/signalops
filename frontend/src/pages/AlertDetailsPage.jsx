import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { alertService } from '../services/domainServices';
import { PageHeader } from '../components/PageHeader';
import { StatusBadge } from '../components/StatusBadge';
import { ErrorState, LoadingSkeleton } from '../components/FeedbackStates';
import { Pagination } from '../components/Pagination';
import { extractErrorMessage, formatDateTime } from '../utils/formatters';

export function AlertDetailsPage() {
  const { id } = useParams();
  const [alert, setAlert] = useState(null);
  const [events, setEvents] = useState([]);
  const [eventsPagination, setEventsPagination] = useState(null);
  const [eventsPage, setEventsPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAlert = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [alertRes, eventsRes] = await Promise.all([
        alertService.getById(id),
        alertService.getEvents(id, { page: eventsPage, limit: 20 })
      ]);
      setAlert(alertRes.alert);
      setEvents(eventsRes.items || []);
      setEventsPagination(eventsRes.pagination);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load alert details'));
    } finally {
      setLoading(false);
    }
  }, [id, eventsPage]);

  useEffect(() => {
    void loadAlert();
  }, [loadAlert]);

  if (loading) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorState message={error} onRetry={loadAlert} />;
  if (!alert) return null;

  return (
    <div>
      <PageHeader
        title={alert.title}
        subtitle={`Source: ${alert.source} · Fingerprint: ${alert.fingerprint.slice(0, 16)}...`}
        breadcrumbs={[
          { label: 'Dashboard', to: '/' },
          { label: 'Alerts', to: '/alerts' },
          { label: alert.title }
        ]}
        actions={
          <div className="flex items-center gap-2">
            <StatusBadge value={alert.severity} />
            <StatusBadge value={alert.status} />
            <StatusBadge value={alert.environment} />
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        <div className="lg:col-span-2 rounded-xl border border-slate-800 bg-navy-900/70 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-200">Alert Details</h2>
          <p className="text-sm text-slate-300 whitespace-pre-wrap">
            {alert.description || 'No description provided by monitoring source.'}
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-3 border-t border-slate-800 text-xs">
            <div>
              <span className="text-slate-400 block">Occurrence Count</span>
              <span className="text-base font-bold text-slate-100">{alert.occurrenceCount}x</span>
            </div>
            <div>
              <span className="text-slate-400 block">First Seen</span>
              <span className="text-slate-200">{formatDateTime(alert.firstSeenAt)}</span>
            </div>
            <div>
              <span className="text-slate-400 block">Last Seen</span>
              <span className="text-slate-200">{formatDateTime(alert.lastSeenAt)}</span>
            </div>
            <div>
              <span className="text-slate-400 block">Dedup Window Expires</span>
              <span className="text-slate-200">{formatDateTime(alert.dedupWindowExpiresAt)}</span>
            </div>
            <div>
              <span className="text-slate-400 block">Latest Source Event ID</span>
              <span className="text-slate-200 font-mono">{alert.latestSourceEventId || '—'}</span>
            </div>
            <div>
              <span className="text-slate-400 block">Full Fingerprint</span>
              <span className="text-slate-300 font-mono break-all text-[11px]">
                {alert.fingerprint}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-200">Related Context</h2>
          <div>
            <span className="text-xs text-slate-400 block mb-1">Service</span>
            {alert.serviceId ? (
              <Link
                to={`/services/${alert.serviceId._id}`}
                className="text-sm font-semibold text-sky-400 hover:text-sky-300"
              >
                {alert.serviceId.name}
              </Link>
            ) : (
              <span className="text-sm text-slate-400">—</span>
            )}
          </div>
          <div>
            <span className="text-xs text-slate-400 block mb-1">Correlated Incident</span>
            {alert.incidentId ? (
              <Link
                to={`/incidents/${alert.incidentId._id}`}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-sky-300 hover:border-sky-500/40"
              >
                <span>{alert.incidentId.incidentNumber}</span>
                <StatusBadge value={alert.incidentId.priority} />
                <StatusBadge value={alert.incidentId.status} />
              </Link>
            ) : (
              <span className="text-xs text-slate-400">Not linked to an incident</span>
            )}
          </div>
        </div>
      </div>

      {/* Occurrence History */}
      <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-5 overflow-x-auto">
        <h2 className="text-sm font-semibold text-slate-200 mb-4">
          Ingested Event History (Occurrences)
        </h2>
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 uppercase text-slate-400">
              <th className="py-2 pr-4">Ingested At</th>
              <th className="py-2 pr-4">Occurred At</th>
              <th className="py-2 pr-4">Source Event ID</th>
              <th className="py-2 pr-4">Severity</th>
              <th className="py-2 pr-4">Deduplicated</th>
              <th className="py-2">Description</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {events.map((evt) => (
              <tr key={evt._id} className="hover:bg-slate-800/30">
                <td className="py-2.5 pr-4 text-slate-200">{formatDateTime(evt.ingestedAt)}</td>
                <td className="py-2.5 pr-4 text-slate-300">{formatDateTime(evt.occurredAt)}</td>
                <td className="py-2.5 pr-4 font-mono text-slate-300">
                  {evt.sourceEventId || '—'}
                </td>
                <td className="py-2.5 pr-4">
                  <StatusBadge value={evt.severity} />
                </td>
                <td className="py-2.5 pr-4">
                  {evt.isDuplicate ? (
                    <span className="text-amber-300 font-medium">Duplicate merged</span>
                  ) : (
                    <span className="text-emerald-400 font-medium">Initial group</span>
                  )}
                </td>
                <td className="py-2.5 text-slate-300">{evt.description || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Pagination pagination={eventsPagination} onPageChange={setEventsPage} />
      </div>
    </div>
  );
}
