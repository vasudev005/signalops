import { useState } from 'react';
import { authService } from '../services/authService';
import { organizationService } from '../services/domainServices';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/PageHeader';
import { extractErrorMessage } from '../utils/formatters';

export function SettingsPage() {
  const { user, organization, setOrganization } = useAuth();
  const toast = useToast();
  const isAdmin = user?.role === 'ADMIN';

  const [orgForm, setOrgForm] = useState({
    name: organization?.name || '',
    deduplicationWindowMinutes: organization?.settings?.deduplicationWindowMinutes || 15,
    correlationWindowMinutes: organization?.settings?.correlationWindowMinutes || 60,
    defaultAckTimeoutMinutes: organization?.settings?.defaultAckTimeoutMinutes || 15
  });
  const [savingOrg, setSavingOrg] = useState(false);

  const [pwdForm, setPwdForm] = useState({
    currentPassword: '',
    newPassword: ''
  });
  const [savingPwd, setSavingPwd] = useState(false);

  const handleSaveOrg = async (e) => {
    e.preventDefault();
    setSavingOrg(true);
    try {
      const res = await organizationService.updateCurrent({
        name: orgForm.name,
        settings: {
          deduplicationWindowMinutes: Number(orgForm.deduplicationWindowMinutes),
          correlationWindowMinutes: Number(orgForm.correlationWindowMinutes),
          defaultAckTimeoutMinutes: Number(orgForm.defaultAckTimeoutMinutes)
        }
      });
      setOrganization(res.organization);
      toast.success('Organization updated', 'Operational window settings saved.');
    } catch (err) {
      toast.error('Save failed', extractErrorMessage(err));
    } finally {
      setSavingOrg(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setSavingPwd(true);
    try {
      await authService.changePassword(pwdForm);
      setPwdForm({ currentPassword: '', newPassword: '' });
      toast.success('Password changed', 'Other active sessions have been invalidated.');
    } catch (err) {
      toast.error('Password change failed', extractErrorMessage(err));
    } finally {
      setSavingPwd(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Settings"
        subtitle="Organization triage window configuration and personal account security."
        breadcrumbs={[{ label: 'Dashboard', to: '/' }, { label: 'Settings' }]}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Organization Settings */}
        <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-6">
          <h2 className="text-base font-semibold text-slate-100 mb-1">
            Organization Configuration
          </h2>
          <p className="text-xs text-slate-400 mb-4">
            {isAdmin
              ? 'Configure deduplication and correlation windows for incoming alerts.'
              : 'Read-only view. Only administrators can modify organization settings.'}
          </p>

          <form onSubmit={handleSaveOrg} className="space-y-4">
            <div>
              <label className="block text-xs text-slate-300 mb-1">Organization Name</label>
              <input
                type="text"
                required
                disabled={!isAdmin}
                value={orgForm.name}
                onChange={(e) => setOrgForm((f) => ({ ...f, name: e.target.value }))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">
                Alert Deduplication Window (minutes)
              </label>
              <input
                type="number"
                min={1}
                max={1440}
                disabled={!isAdmin}
                value={orgForm.deduplicationWindowMinutes}
                onChange={(e) =>
                  setOrgForm((f) => ({ ...f, deduplicationWindowMinutes: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">
                Incident Correlation Window (minutes)
              </label>
              <input
                type="number"
                min={1}
                max={10080}
                disabled={!isAdmin}
                value={orgForm.correlationWindowMinutes}
                onChange={(e) =>
                  setOrgForm((f) => ({ ...f, correlationWindowMinutes: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">
                Default Acknowledgement Timeout (minutes)
              </label>
              <input
                type="number"
                min={1}
                max={1440}
                disabled={!isAdmin}
                value={orgForm.defaultAckTimeoutMinutes}
                onChange={(e) =>
                  setOrgForm((f) => ({ ...f, defaultAckTimeoutMinutes: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 disabled:opacity-60"
              />
            </div>

            {isAdmin && (
              <button
                type="submit"
                disabled={savingOrg}
                className="rounded-lg bg-sky-600 hover:bg-sky-500 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {savingOrg ? 'Saving...' : 'Save Organization Settings'}
              </button>
            )}
          </form>
        </div>

        {/* Security / Change Password */}
        <div className="rounded-xl border border-slate-800 bg-navy-900/70 p-6">
          <h2 className="text-base font-semibold text-slate-100 mb-1">Account Security</h2>
          <p className="text-xs text-slate-400 mb-4">
            Update your password. Updating your password rotates your session token version.
          </p>

          <form onSubmit={handleChangePassword} className="space-y-4">
            <div>
              <label className="block text-xs text-slate-300 mb-1">Current Password</label>
              <input
                type="password"
                required
                value={pwdForm.currentPassword}
                onChange={(e) =>
                  setPwdForm((f) => ({ ...f, currentPassword: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">
                New Password (10+ chars, upper, lower, digit, symbol)
              </label>
              <input
                type="password"
                required
                value={pwdForm.newPassword}
                onChange={(e) => setPwdForm((f) => ({ ...f, newPassword: e.target.value }))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </div>

            <button
              type="submit"
              disabled={savingPwd}
              className="rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-100 disabled:opacity-50"
            >
              {savingPwd ? 'Updating...' : 'Change Password'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
