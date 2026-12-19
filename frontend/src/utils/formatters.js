export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function formatRelativeTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  const diffMs = Date.now() - date.getTime();
  if (Number.isNaN(diffMs)) return '—';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function formatMinutes(value) {
  if (value === null || value === undefined) return 'N/A';
  if (value < 1) return `${Math.round(value * 60)}s`;
  if (value < 60) return `${value}m`;
  const hours = Math.floor(value / 60);
  const remMins = Math.round(value % 60);
  return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
}

export function extractErrorMessage(err, fallback = 'Something went wrong') {
  if (!err) return fallback;
  const apiMessage = err.response?.data?.message;
  const details = err.response?.data?.details;
  if (Array.isArray(details) && details.length > 0) {
    return `${apiMessage}: ${details.map((d) => d.message).join('; ')}`;
  }
  return apiMessage || err.message || fallback;
}
