const BADGE_STYLES = {
  // Priorities
  P1: 'bg-red-500/15 text-red-400 border-red-500/35',
  P2: 'bg-amber-500/15 text-amber-400 border-amber-500/35',
  P3: 'bg-sky-500/15 text-sky-400 border-sky-500/35',
  P4: 'bg-slate-500/15 text-slate-300 border-slate-500/35',

  // Severities & Criticality
  CRITICAL: 'bg-red-500/15 text-red-400 border-red-500/35',
  HIGH: 'bg-orange-500/15 text-orange-400 border-orange-500/35',
  MEDIUM: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  LOW: 'bg-slate-500/15 text-slate-300 border-slate-500/35',

  // Incident & Alert Statuses
  OPEN: 'bg-red-500/15 text-red-400 border-red-500/35',
  ACKNOWLEDGED: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  IN_PROGRESS: 'bg-sky-500/15 text-sky-400 border-sky-500/35',
  RESOLVED: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35',

  // Service / User / Health
  ACTIVE: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35',
  INACTIVE: 'bg-slate-600/20 text-slate-400 border-slate-600/40',
  HEALTHY: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35',
  DEGRADED: 'bg-amber-500/15 text-amber-300 border-amber-500/35',

  // Environments
  PRODUCTION: 'bg-purple-500/15 text-purple-300 border-purple-500/35',
  STAGING: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35',
  DEVELOPMENT: 'bg-slate-600/20 text-slate-300 border-slate-600/40',

  // Roles
  ADMIN: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35',
  MANAGER: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  ENGINEER: 'bg-teal-500/15 text-teal-300 border-teal-500/35'
};

export function StatusBadge({ value, className = '' }) {
  const normalized = String(value || 'UNKNOWN').toUpperCase();
  const style = BADGE_STYLES[normalized] || 'bg-slate-700/40 text-slate-300 border-slate-600/40';
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold tracking-wide border ${style} ${className}`}
    >
      {normalized.replace(/_/g, ' ')}
    </span>
  );
}
