import { useCallback, useEffect, useState } from 'react';
import { Plus, Search, UserCog, X } from 'lucide-react';
import { userService } from '../services/domainServices';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/PageHeader';
import { StatusBadge } from '../components/StatusBadge';
import { ConfirmModal } from '../components/ConfirmModal';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/FeedbackStates';
import { Pagination } from '../components/Pagination';
import { extractErrorMessage, formatDateTime } from '../utils/formatters';

export function UserManagementPage() {
  const { user: currentUser } = useAuth();
  const toast = useToast();
  const isAdmin = currentUser?.role === 'ADMIN';

  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [filters, setFilters] = useState({ search: '', role: '', status: '', page: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'ENGINEER',
    jobTitle: '',
    skills: ''
  });

  const [confirmToggleUser, setConfirmToggleUser] = useState(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page: filters.page, limit: 20 };
      if (filters.search) params.search = filters.search;
      if (filters.role) params.role = filters.role;
      if (filters.status) params.status = filters.status;

      const res = await userService.list(params);
      setUsers(res.items || []);
      setPagination(res.pagination);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load users'));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await userService.create({
        name: form.name,
        email: form.email,
        password: form.password,
        role: form.role,
        jobTitle: form.jobTitle,
        skills: form.skills
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      });
      toast.success('User created', `Account created for ${form.email}.`);
      setShowCreate(false);
      setForm({ name: '', email: '', password: '', role: 'ENGINEER', jobTitle: '', skills: '' });
      void loadUsers();
    } catch (err) {
      toast.error('Creation failed', extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleChange = async (targetUser, newRole) => {
    try {
      await userService.update(targetUser.id, { role: newRole });
      toast.success('Role updated', `${targetUser.name} is now ${newRole}.`);
      void loadUsers();
    } catch (err) {
      toast.error('Role update failed', extractErrorMessage(err));
    }
  };

  const executeToggleStatus = async () => {
    if (!confirmToggleUser) return;
    setSubmitting(true);
    try {
      const nextStatus = confirmToggleUser.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
      await userService.update(confirmToggleUser.id, { status: nextStatus });
      toast.success('Account updated', `${confirmToggleUser.email} is now ${nextStatus}.`);
      setConfirmToggleUser(null);
      void loadUsers();
    } catch (err) {
      toast.error('Status update failed', extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="User Management"
        subtitle="Manage organization members, RBAC roles, and account activation status."
        breadcrumbs={[{ label: 'Dashboard', to: '/' }, { label: 'User Management' }]}
        actions={
          isAdmin ? (
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 px-3.5 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-4 w-4" />
              Add User
            </button>
          ) : null
        }
      />

      <div className="mb-5 grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-slate-800 bg-navy-900/70 p-4">
        <div className="relative">
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search name or email..."
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value, page: 1 }))}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 pl-9 pr-3 py-2 text-sm text-slate-100"
          />
        </div>
        <select
          value={filters.role}
          onChange={(e) => setFilters((f) => ({ ...f, role: e.target.value, page: 1 }))}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
        >
          <option value="">All Roles</option>
          <option value="ADMIN">ADMIN</option>
          <option value="MANAGER">MANAGER</option>
          <option value="ENGINEER">ENGINEER</option>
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
        <LoadingSkeleton rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadUsers} />
      ) : users.length === 0 ? (
        <EmptyState icon={UserCog} title="No users found" />
      ) : (
        <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-xs uppercase text-slate-400">
                <th className="py-2.5 pr-4">User</th>
                <th className="py-2.5 pr-4">Role</th>
                <th className="py-2.5 pr-4">Status</th>
                <th className="py-2.5 pr-4">Last Login</th>
                {isAdmin && <th className="py-2.5">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-800/30">
                  <td className="py-3 pr-4">
                    <p className="font-medium text-slate-100">{u.name}</p>
                    <p className="text-xs text-slate-400">
                      {u.email} {u.jobTitle ? `· ${u.jobTitle}` : ''}
                    </p>
                  </td>
                  <td className="py-3 pr-4">
                    {isAdmin ? (
                      <select
                        value={u.role}
                        onChange={(e) => void handleRoleChange(u, e.target.value)}
                        className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                      >
                        <option value="ADMIN">ADMIN</option>
                        <option value="MANAGER">MANAGER</option>
                        <option value="ENGINEER">ENGINEER</option>
                      </select>
                    ) : (
                      <StatusBadge value={u.role} />
                    )}
                  </td>
                  <td className="py-3 pr-4">
                    <StatusBadge value={u.status} />
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-400">
                    {formatDateTime(u.lastLoginAt)}
                  </td>
                  {isAdmin && (
                    <td className="py-3">
                      <button
                        type="button"
                        onClick={() => setConfirmToggleUser(u)}
                        className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
                      >
                        {u.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  )}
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

      {showCreate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-slate-100">Add Organization Member</h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="space-y-3.5">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  Initial Password (10+ chars, upper, lower, digit, symbol)
                </label>
                <input
                  type="password"
                  required
                  value={form.password}
                  onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Role</label>
                  <select
                    value={form.role}
                    onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                  >
                    <option value="ENGINEER">ENGINEER</option>
                    <option value="MANAGER">MANAGER</option>
                    <option value="ADMIN">ADMIN</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Job Title</label>
                  <input
                    type="text"
                    value={form.jobTitle}
                    onChange={(e) => setForm((f) => ({ ...f, jobTitle: e.target.value }))}
                    placeholder="SRE Engineer"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  Skills (comma-separated)
                </label>
                <input
                  type="text"
                  value={form.skills}
                  onChange={(e) => setForm((f) => ({ ...f, skills: e.target.value }))}
                  placeholder="kubernetes, nodejs, mongodb"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                />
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
                  {submitting ? 'Creating...' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmToggleUser)}
        destructive={confirmToggleUser?.status === 'ACTIVE'}
        title={
          confirmToggleUser?.status === 'ACTIVE'
            ? `Deactivate ${confirmToggleUser?.name}?`
            : `Activate ${confirmToggleUser?.name}?`
        }
        message={
          confirmToggleUser?.status === 'ACTIVE'
            ? 'Deactivating this user immediately invalidates their active sessions and blocks login.'
            : 'Reactivating this user restores their ability to sign in and receive incident assignments.'
        }
        confirmLabel={confirmToggleUser?.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
        loading={submitting}
        onConfirm={executeToggleStatus}
        onCancel={() => setConfirmToggleUser(null)}
      />
    </div>
  );
}
