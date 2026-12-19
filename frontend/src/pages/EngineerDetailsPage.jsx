import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { incidentService, userService } from '../services/domainServices';
import { PageHeader } from '../components/PageHeader';
import { StatusBadge } from '../components/StatusBadge';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/FeedbackStates';
import { extractErrorMessage, formatDateTime } from '../utils/formatters';

export function EngineerDetailsPage() {
  const { id } = useParams();
  const [engineer, setEngineer] = useState(null);
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [userRes, incRes] = await Promise.all([
        userService.getById(id),
        incidentService.list({ assignedTo: id, limit: 50 })
      ]);
      setEngineer(userRes.user);
      setIncidents(incRes.items || []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load engineer profile'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (loading) return <LoadingSkeleton rows={5} />;
  if (error) return <ErrorState message={error} onRetry={loadData} />;
  if (!engineer) return null;

  const activeCount = incidents.filter((i) => i.status !== 'RESOLVED').length;
  const resolvedCount = incidents.filter((i) => i.status === 'RESOLVED').length;

  return (
    <div>
      <PageHeader
        title={engineer.name}
        subtitle={`${engineer.jobTitle || 'Responder'} · ${engineer.email}`}
        breadcrumbs={[
          { label: 'Dashboard', to: '/' },
          { label: 'Engineers', to: '/engineers' },
          { label: engineer.name }
        ]}
        actions={
          <div className="flex items-center gap-2">
            <StatusBadge value={engineer.role} />
            <StatusBadge value={engineer.status} />
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-4">
          <span className="text-xs text-slate-400">Active Assigned Incidents</span>
          <p className="text-2xl font-bold text-amber-300 mt-1">{activeCount}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-4">
          <span className="text-xs text-slate-400">Resolved Incidents</span>
          <p className="text-2xl font-bold text-emerald-400 mt-1">{resolvedCount}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-4">
          <span className="text-xs text-slate-400">Skills</span>
          <p className="text-xs text-slate-200 mt-2">
            {engineer.skills?.length ? engineer.skills.join(', ') : 'No skills listed'}
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-5">
        <h2 className="text-sm font-semibold text-slate-200 mb-4">Assigned Incidents</h2>
        {incidents.length === 0 ? (
          <EmptyState
            title="No incidents assigned"
            description="Assign an incident to this engineer from any incident detail page."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-xs uppercase text-slate-400">
                  <th className="py-2 pr-4">Incident</th>
                  <th className="py-2 pr-4">Priority</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Service</th>
                  <th className="py-2">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {incidents.map((inc) => (
                  <tr key={inc._id} className="hover:bg-slate-800/30">
                    <td className="py-3 pr-4">
                      <Link
                        to={`/incidents/${inc._id}`}
                        className="font-medium text-sky-400 hover:text-sky-300"
                      >
                        {inc.incidentNumber} — {inc.title}
                      </Link>
                    </td>
                    <td className="py-3 pr-4">
                      <StatusBadge value={inc.priority} />
                    </td>
                    <td className="py-3 pr-4">
                      <StatusBadge value={inc.status} />
                    </td>
                    <td className="py-3 pr-4 text-slate-300">{inc.serviceId?.name || '—'}</td>
                    <td className="py-3 text-xs text-slate-400">{formatDateTime(inc.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
