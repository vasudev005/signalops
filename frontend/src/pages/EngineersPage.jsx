import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Users } from 'lucide-react';
import { userService } from '../services/domainServices';
import { PageHeader } from '../components/PageHeader';
import { StatusBadge } from '../components/StatusBadge';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/FeedbackStates';
import { extractErrorMessage } from '../utils/formatters';

export function EngineersPage() {
  const [engineers, setEngineers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadEngineers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await userService.listEngineers();
      setEngineers(data.items || []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load engineers'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEngineers();
  }, [loadEngineers]);

  return (
    <div>
      <PageHeader
        title="Engineers &amp; Responders"
        subtitle="Real-time responder workload, active incident counts, and resolved history."
        breadcrumbs={[{ label: 'Dashboard', to: '/' }, { label: 'Engineers' }]}
      />

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadEngineers} />
      ) : engineers.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No responders found"
          description="Create engineer or manager accounts in User Management."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {engineers.map((eng) => (
            <Link
              key={eng.id}
              to={`/engineers/${eng.id}`}
              className="rounded-xl border border-slate-800 bg-navy-900/70 p-5 hover:border-sky-500/40 transition-colors block"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-slate-100">{eng.name}</h3>
                  <p className="text-xs text-slate-400">{eng.jobTitle || eng.email}</p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <StatusBadge value={eng.role} />
                  <StatusBadge value={eng.status} />
                </div>
              </div>

              {eng.skills?.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {eng.skills.slice(0, 5).map((skill) => (
                    <span
                      key={skill}
                      className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              )}

              <div className="mt-4 pt-3 border-t border-slate-800 grid grid-cols-3 gap-2 text-center text-xs">
                <div>
                  <span className="text-slate-400 block">Active</span>
                  <span className="text-base font-bold text-amber-300">
                    {eng.workload?.activeIncidents ?? 0}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">P1 Active</span>
                  <span className="text-base font-bold text-red-400">
                    {eng.workload?.criticalActiveIncidents ?? 0}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Resolved</span>
                  <span className="text-base font-bold text-emerald-400">
                    {eng.workload?.resolvedIncidents ?? 0}
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
