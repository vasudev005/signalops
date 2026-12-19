import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertOctagon,
  CheckCircle2,
  Clock,
  Flame,
  Info,
  RefreshCw,
  ShieldAlert
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { dashboardService, serviceService } from '../services/domainServices';
import { PageHeader } from '../components/PageHeader';
import { StatusBadge } from '../components/StatusBadge';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/FeedbackStates';
import { extractErrorMessage, formatMinutes } from '../utils/formatters';

const PRIORITY_COLORS = {
  P1: '#ef4444',
  P2: '#f59e0b',
  P3: '#38bdf8',
  P4: '#64748b'
};

const SEVERITY_COLORS = {
  CRITICAL: '#ef4444',
  HIGH: '#f97316',
  MEDIUM: '#f59e0b',
  LOW: '#64748b'
};

export function DashboardPage() {
  const [services, setServices] = useState([]);
  const [filters, setFilters] = useState({
    range: '14d',
    serviceId: '',
    environment: ''
  });
  const [stats, setStats] = useState(null);
  const [trends, setTrends] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const buildDateParams = useCallback((range) => {
    const now = new Date();
    if (range === 'all') return {};
    const days = range === '24h' ? 1 : range === '7d' ? 7 : range === '30d' ? 30 : 14;
    const from = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    return {
      from: from.toISOString(),
      to: now.toISOString(),
      interval: range === '24h' ? 'hour' : 'day'
    };
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const dateParams = buildDateParams(filters.range);
      const query = {
        ...(filters.serviceId ? { serviceId: filters.serviceId } : {}),
        ...(filters.environment ? { environment: filters.environment } : {}),
        ...dateParams
      };

      const [statsData, trendsData, svcData] = await Promise.all([
        dashboardService.getStats(query),
        dashboardService.getTrends(query),
        serviceService.list({ limit: 100 })
      ]);

      setStats(statsData);
      setTrends(trendsData);
      setServices(svcData.items || []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load dashboard metrics'));
    } finally {
      setLoading(false);
    }
  }, [filters, buildDateParams]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const summary = stats?.summary || {};
  const timeline = trends?.timeline || [];

  return (
    <div>
      <PageHeader
        title="Operational Dashboard"
        subtitle="Live incident response metrics, alert volumes, and service health computed from MongoDB."
        actions={
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        }
      />

      {/* Filter Bar */}
      <div className="mb-6 grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-slate-800 bg-navy-900/70 p-4">
        <div>
          <label className="block text-[11px] font-medium uppercase tracking-wider text-slate-400 mb-1">
            Time Window
          </label>
          <select
            value={filters.range}
            onChange={(e) => setFilters((f) => ({ ...f, range: e.target.value }))}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
          >
            <option value="24h">Last 24 Hours</option>
            <option value="7d">Last 7 Days</option>
            <option value="14d">Last 14 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="all">All Time</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium uppercase tracking-wider text-slate-400 mb-1">
            Service
          </label>
          <select
            value={filters.serviceId}
            onChange={(e) => setFilters((f) => ({ ...f, serviceId: e.target.value }))}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
          >
            <option value="">All Services</option>
            {services.map((svc) => (
              <option key={svc._id} value={svc._id}>
                {svc.name} ({svc.environment})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium uppercase tracking-wider text-slate-400 mb-1">
            Environment
          </label>
          <select
            value={filters.environment}
            onChange={(e) => setFilters((f) => ({ ...f, environment: e.target.value }))}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
          >
            <option value="">All Environments</option>
            <option value="PRODUCTION">PRODUCTION</option>
            <option value="STAGING">STAGING</option>
            <option value="DEVELOPMENT">DEVELOPMENT</option>
          </select>
        </div>
      </div>

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : (
        <div className="space-y-6">
          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
            <KpiCard
              label="Open Incidents"
              value={summary.openIncidents ?? 0}
              sub={`${summary.unacknowledgedIncidents ?? 0} unacknowledged`}
              icon={Flame}
              accent="text-amber-400"
            />
            <KpiCard
              label="Critical P1 Active"
              value={summary.criticalIncidents ?? 0}
              sub="Requires immediate triage"
              icon={ShieldAlert}
              accent="text-red-400"
            />
            <KpiCard
              label="Active Alerts"
              value={summary.activeAlerts ?? 0}
              sub={`${summary.totalAlerts ?? 0} total groups`}
              icon={AlertOctagon}
              accent="text-sky-400"
            />
            <KpiCard
              label="Resolved Incidents"
              value={summary.resolvedIncidents ?? 0}
              sub={`${summary.totalIncidents ?? 0} total in scope`}
              icon={CheckCircle2}
              accent="text-emerald-400"
            />
            <KpiCard
              label="Avg Ack Time"
              value={formatMinutes(summary.avgAcknowledgementTimeMinutes)}
              sub="Created -> Acknowledged"
              icon={Clock}
              accent="text-sky-300"
            />
            <KpiCard
              label="Avg Resolution Time"
              value={formatMinutes(summary.avgResolutionTimeMinutes)}
              sub="Resolved incidents only"
              icon={Clock}
              accent="text-emerald-300"
            />
          </div>

          {stats?.methodology && (
            <div className="flex items-start gap-2 rounded-lg border border-slate-800/80 bg-navy-900/50 px-4 py-2.5 text-xs text-slate-400">
              <Info className="h-4 w-4 text-sky-400 shrink-0 mt-0.5" />
              <span>
                <strong className="text-slate-300">Metric Calculation:</strong>{' '}
                {stats.methodology.avgAcknowledgementTime} {stats.methodology.avgResolutionTime}
              </span>
            </div>
          )}

          {/* Trends & Priority Chart */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 rounded-xl border border-slate-800 bg-navy-900/70 p-5">
              <h2 className="text-sm font-semibold text-slate-200 mb-4">
                Incidents &amp; Alert Volume Over Time
              </h2>
              {timeline.length === 0 ? (
                <EmptyState
                  title="No timeline activity in selected window"
                  description="Ingest alerts or broaden the date filter to inspect trends."
                />
              ) : (
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={timeline}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="date" stroke="#64748b" fontSize={11} />
                      <YAxis stroke="#64748b" fontSize={11} allowDecimals={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          borderColor: '#334155',
                          borderRadius: '8px',
                          fontSize: '12px'
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="alertEvents"
                        name="Alert Events"
                        stroke="#38bdf8"
                        fill="#38bdf8"
                        fillOpacity={0.15}
                      />
                      <Area
                        type="monotone"
                        dataKey="incidentsCreated"
                        name="Incidents Created"
                        stroke="#f59e0b"
                        fill="#f59e0b"
                        fillOpacity={0.18}
                      />
                      <Area
                        type="monotone"
                        dataKey="incidentsResolved"
                        name="Incidents Resolved"
                        stroke="#10b981"
                        fill="#10b981"
                        fillOpacity={0.15}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-5">
              <h2 className="text-sm font-semibold text-slate-200 mb-4">Incidents by Priority</h2>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats?.distributions?.incidentsByPriority || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="priority" stroke="#64748b" fontSize={12} />
                    <YAxis stroke="#64748b" fontSize={11} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '8px',
                        fontSize: '12px'
                      }}
                    />
                    <Bar dataKey="count" name="Incidents" radius={[6, 6, 0, 0]}>
                      {(stats?.distributions?.incidentsByPriority || []).map((entry) => (
                        <Cell
                          key={entry.priority}
                          fill={PRIORITY_COLORS[entry.priority] || '#38bdf8'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Status & Severity Distributions */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-5">
              <h2 className="text-sm font-semibold text-slate-200 mb-4">Incidents by Status</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {(stats?.distributions?.incidentsByStatus || []).map((row) => (
                  <div
                    key={row.status}
                    className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-center"
                  >
                    <StatusBadge value={row.status} />
                    <p className="mt-2 text-2xl font-bold text-slate-100">{row.count}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-5">
              <h2 className="text-sm font-semibold text-slate-200 mb-4">Alerts by Severity</h2>
              <div className="h-40">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats?.distributions?.alertsBySeverity || []} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis type="number" stroke="#64748b" fontSize={11} allowDecimals={false} />
                    <YAxis type="category" dataKey="severity" stroke="#94a3b8" fontSize={11} width={75} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '8px',
                        fontSize: '12px'
                      }}
                    />
                    <Bar dataKey="count" name="Alerts" radius={[0, 4, 4, 0]}>
                      {(stats?.distributions?.alertsBySeverity || []).map((entry) => (
                        <Cell
                          key={entry.severity}
                          fill={SEVERITY_COLORS[entry.severity] || '#38bdf8'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Service Health Overview */}
          <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-slate-200">Service Health Overview</h2>
              <Link to="/services" className="text-xs text-sky-400 hover:text-sky-300">
                Manage services
              </Link>
            </div>
            {!stats?.serviceHealth || stats.serviceHealth.length === 0 ? (
              <EmptyState
                title="No active services registered"
                description="Register monitored services to track service health and ingest alerts."
                action={
                  <Link
                    to="/services"
                    className="rounded-lg bg-sky-600 hover:bg-sky-500 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Register Service
                  </Link>
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-800 text-xs uppercase text-slate-400">
                      <th className="py-2.5 pr-4">Service</th>
                      <th className="py-2.5 pr-4">Environment</th>
                      <th className="py-2.5 pr-4">Criticality</th>
                      <th className="py-2.5 pr-4">Owner</th>
                      <th className="py-2.5 pr-4">Open Incidents</th>
                      <th className="py-2.5 pr-4">Active Alerts</th>
                      <th className="py-2.5">Health</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {stats.serviceHealth.map((svc) => (
                      <tr key={svc.serviceId} className="hover:bg-slate-800/30">
                        <td className="py-3 pr-4 font-medium text-slate-100">
                          <Link
                            to={`/services/${svc.serviceId}`}
                            className="hover:text-sky-400 transition-colors"
                          >
                            {svc.name}
                          </Link>
                        </td>
                        <td className="py-3 pr-4">
                          <StatusBadge value={svc.environment} />
                        </td>
                        <td className="py-3 pr-4">
                          <StatusBadge value={svc.criticality} />
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-300">
                          {svc.owner?.name || 'Unassigned'}
                        </td>
                        <td className="py-3 pr-4 text-slate-200 font-mono">{svc.openIncidents}</td>
                        <td className="py-3 pr-4 text-slate-200 font-mono">{svc.activeAlerts}</td>
                        <td className="py-3">
                          <StatusBadge value={svc.health} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function KpiCard({ label, value, sub, icon: Icon, accent }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-400">{label}</span>
        <Icon className={`h-4 w-4 ${accent}`} />
      </div>
      <p className="mt-2 text-2xl font-bold text-slate-100 tracking-tight">{value}</p>
      <p className="mt-1 text-[11px] text-slate-400 truncate">{sub}</p>
    </div>
  );
}
