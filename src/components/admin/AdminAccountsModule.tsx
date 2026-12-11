import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, ShieldAlert, UserPlus, KeyRound, Mail, Phone, Lock, Eye, EyeOff, 
  Search, RefreshCw, CheckCircle2, AlertCircle, UserX, UserCheck, Shield, Award,
  Clock, Calendar, Sparkles
} from 'lucide-react';
import { apiService } from '../../lib/apiService';
import { validateAndFormatPhone } from '../../lib/phoneValidation';
import { evaluatePasswordStrength } from '../../lib/passwordValidation';

interface AdminAccountsModuleProps {
  currentUserEmail?: string | null;
  userRole: string; // OWNER, SUPER_ADMIN, MANAGER, ADMIN, etc.
  onLogActivity: (action: string, entity: string, details: string) => void;
  showToast: (msg: string) => void;
}

export default function AdminAccountsModule({
  currentUserEmail,
  userRole,
  onLogActivity,
  showToast
}: AdminAccountsModuleProps) {
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');

  // Modal / Form state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [formEmail, setFormEmail] = useState('');
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formRole, setFormRole] = useState('STAFF');
  const [formPassword, setFormPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Password strength for form
  const pwdStrength = evaluatePasswordStrength(formPassword);

  const isSuperAdmin = userRole === 'OWNER' || userRole === 'SUPER_ADMIN' || currentUserEmail === 'zerolag0000@gmail.com' || currentUserEmail === 'osamashsgshfff@gmail.com';

  const fetchUsers = async () => {
    try {
      setLoading(true);
      const res = await apiService.listAdminUsers();
      if (res && res.users) {
        setUsers(res.users);
      }
    } catch (err: any) {
      console.warn('Failed to load user directory:', err);
      showToast('Could not sync user directory: ' + (err.message || 'Error'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  // Filter admins / staff vs customers
  const adminRoles = ['OWNER', 'SUPER_ADMIN', 'MANAGER', 'ADMIN', 'EMPLOYEE', 'STAFF'];
  
  const filteredUsers = users.filter(u => {
    const isAdmin = adminRoles.includes((u.role || '').toUpperCase());
    const matchesSearch = 
      (u.displayName || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (u.email || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (u.phoneNumber || '').includes(searchQuery);

    const matchesRole = roleFilter === 'ALL' ? true : (u.role || '').toUpperCase() === roleFilter;

    return isAdmin && matchesSearch && matchesRole;
  });

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) {
      showToast('Only Super Admins can create administrative accounts');
      return;
    }

    setModalError(null);

    const cleanEmail = formEmail.trim().toLowerCase();
    const cleanName = formName.trim();

    if (!cleanEmail || !cleanEmail.includes('@')) {
      setModalError('Valid email address is required.');
      return;
    }

    if (!cleanName) {
      setModalError('Full name is required.');
      return;
    }

    if (formPassword && !pwdStrength.isValid) {
      setModalError('Temporary password must satisfy strength requirements (min 8 chars, numbers/symbols).');
      return;
    }

    let cleanPhone = formPhone.trim();
    if (cleanPhone) {
      const phoneVal = validateAndFormatPhone(cleanPhone);
      if (!phoneVal.isValid) {
        setModalError(phoneVal.error || 'Invalid phone number.');
        return;
      }
      cleanPhone = phoneVal.formattedNumber;
    }

    setIsSubmitting(true);

    try {
      const result = await apiService.createAdminUser({
        email: cleanEmail,
        fullName: cleanName,
        role: formRole,
        temporaryPassword: formPassword || undefined,
        phoneNumber: cleanPhone || undefined
      });

      showToast(`Administrator (${formRole}) created successfully!`);
      onLogActivity('Created', 'Admin Accounts', `Provisioned ${formRole} account for ${cleanEmail}`);

      setShowCreateModal(false);
      setFormEmail('');
      setFormName('');
      setFormPhone('');
      setFormPassword('');
      setFormRole('STAFF');

      await fetchUsers();
    } catch (err: any) {
      console.error('Create admin error:', err);
      setModalError(err.message || 'Failed to create administrator account.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async (userRecord: any) => {
    if (userRecord.email === currentUserEmail) {
      showToast('You cannot disable your own active account');
      return;
    }

    const newDisabledState = !userRecord.disabled;
    const actionLabel = newDisabledState ? 'suspend' : 'activate';

    if (!window.confirm(`Are you sure you want to ${actionLabel} ${userRecord.email}?`)) {
      return;
    }

    try {
      await apiService.toggleUserAccountStatus(userRecord.uid, newDisabledState);
      showToast(`Account ${userRecord.email} is now ${newDisabledState ? 'Disabled' : 'Active'}`);
      onLogActivity('Modified', 'Admin Accounts', `Set account status of ${userRecord.email} to ${newDisabledState ? 'DISABLED' : 'ACTIVE'}`);
      await fetchUsers();
    } catch (err: any) {
      console.error('Toggle status error:', err);
      showToast('Action failed: ' + (err.message || 'Error'));
    }
  };

  const handleSendReset = async (email: string) => {
    try {
      const res = await apiService.triggerPasswordReset(email);
      showToast(`Password reset link generated for ${email}`);
      onLogActivity('Dispatched', 'Admin Accounts', `Triggered password reset link for ${email}`);
    } catch (err: any) {
      console.error('Reset error:', err);
      showToast('Reset failed: ' + (err.message || 'Error'));
    }
  };

  const handleRoleChange = async (uid: string, currentRole: string, newRole: string) => {
    if (!isSuperAdmin) {
      showToast('Only Super Admins can reassign administrative roles');
      return;
    }

    if (currentRole === newRole) return;

    try {
      await apiService.updateAdminRole(uid, newRole);
      showToast(`Role updated to ${newRole}`);
      onLogActivity('Modified', 'Admin Accounts', `Changed role of user ${uid} to ${newRole}`);
      await fetchUsers();
    } catch (err: any) {
      console.error('Update role error:', err);
      showToast('Role update failed: ' + (err.message || 'Error'));
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 sm:p-6 bg-[#151619] rounded-2xl sm:rounded-[2rem] border border-white/5">
        <div className="min-w-0">
          <h2 className="text-lg sm:text-xl font-black uppercase tracking-tight flex items-center gap-3">
            <ShieldCheck className="text-[#00F0FF] shrink-0" size={22} /> Staff & Admin Account Management
          </h2>
          <p className="text-xs text-gray-400 mt-1">
            Enterprise role-based access control, credentials provisioning, and account lifecycle management.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={fetchUsers}
            disabled={loading}
            className="p-3 bg-white/5 hover:bg-white/10 rounded-xl text-gray-400 hover:text-white transition-colors cursor-pointer"
            title="Refresh Directory"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>

          {isSuperAdmin && (
            <button
              onClick={() => { setShowCreateModal(true); setModalError(null); }}
              className="px-4 sm:px-5 py-3 bg-[#00F0FF] text-black font-black uppercase tracking-wider text-xs rounded-xl shadow-[0_0_20px_rgba(0,240,255,0.3)] hover:bg-[#33f3ff] transition-all flex items-center gap-2 cursor-pointer"
            >
              <UserPlus size={15} />
              <span>Create Administrator</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="p-4 bg-[#151619] rounded-2xl border border-white/5 flex flex-col md:flex-row items-center gap-4">
        <div className="relative flex-1 w-full">
          <input
            type="text"
            placeholder="Search admins by name, email, or phone..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full ps-10 pe-4 py-2.5 bg-[#0B0B0F] border border-white/10 rounded-xl text-xs text-white placeholder-gray-500 focus:outline-none focus:border-[#00F0FF]"
          />
          <Search className="absolute start-3.5 top-3 text-gray-500" size={14} />
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto">
          <span className="text-[10px] text-gray-500 uppercase font-black tracking-wider shrink-0">Role:</span>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="flex-1 md:flex-initial bg-[#0B0B0F] border border-white/10 rounded-xl py-2 px-3 text-xs text-white focus:outline-none focus:border-[#00F0FF]"
          >
            <option value="ALL">All Roles</option>
            <option value="SUPER_ADMIN">Super Admin / Owner</option>
            <option value="MANAGER">Manager</option>
            <option value="ADMIN">Admin</option>
            <option value="STAFF">Staff / Employee</option>
          </select>
        </div>
      </div>

      {/* Directory Table */}
      <div className="bg-[#151619] rounded-2xl sm:rounded-[2rem] border border-white/5 overflow-hidden p-3 sm:p-0">
        {loading ? (
          <div className="p-12 text-center text-gray-500 text-xs">
            <RefreshCw className="animate-spin mx-auto mb-3" size={24} />
            Loading administrator directory...
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="p-12 text-center text-gray-500 text-xs">
            No administrative accounts match the selected filters.
          </div>
        ) : (
          <>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-start text-xs text-gray-300">
              <thead className="bg-black/40 text-[10px] uppercase font-black tracking-wider text-gray-500 border-b border-white/5">
                <tr>
                  <th className="py-4 px-6">User & Identity</th>
                  <th className="py-4 px-6">Assigned Role</th>
                  <th className="py-4 px-6">Status</th>
                  <th className="py-4 px-6">Created / Last Active</th>
                  <th className="py-4 px-6 text-end">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredUsers.map((u) => {
                  const isCurrent = u.email === currentUserEmail;
                  const isUserSuper = u.role === 'OWNER' || u.role === 'SUPER_ADMIN';

                  return (
                    <tr key={u.uid} className="hover:bg-white/[0.02] transition-colors">
                      <td className="py-4 px-6">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#00F0FF]/15 to-transparent border border-[#00F0FF]/25 flex items-center justify-center text-[#00F0FF] font-black shrink-0">
                            {(u.displayName || u.email || 'A')[0].toUpperCase()}
                          </div>
                          <div>
                            <div className="font-bold text-white flex items-center gap-2">
                              <span>{u.displayName || 'Unnamed Admin'}</span>
                              {isCurrent && (
                                <span className="px-1.5 py-0.5 bg-[#00F0FF]/20 text-[#00F0FF] rounded text-[9px] font-black uppercase">
                                  You
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-gray-400 flex items-center gap-2">
                              <span>{u.email}</span>
                              {u.phoneNumber && <span className="text-gray-500">• {u.phoneNumber}</span>}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-4 px-6">
                        {isSuperAdmin && !isCurrent ? (
                          <select
                            value={(u.role || 'STAFF').toUpperCase()}
                            onChange={(e) => handleRoleChange(u.uid, u.role, e.target.value)}
                            className="bg-[#0B0B0F] border border-white/10 rounded-lg py-1 px-2.5 text-[11px] font-bold text-white focus:outline-none focus:border-[#00F0FF]"
                          >
                            <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                            <option value="MANAGER">MANAGER</option>
                            <option value="ADMIN">ADMIN</option>
                            <option value="STAFF">STAFF</option>
                            <option value="EMPLOYEE">EMPLOYEE</option>
                            <option value="CUSTOMER">Demote to Customer</option>
                          </select>
                        ) : (
                          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[9px] font-black uppercase tracking-wider ${
                            isUserSuper 
                              ? 'bg-purple-500/20 text-purple-400 border border-purple-500/30'
                              : u.role === 'MANAGER'
                              ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30'
                              : 'bg-white/10 text-gray-300'
                          }`}>
                            <Shield size={10} />
                            {u.role || 'STAFF'}
                          </span>
                        )}
                      </td>

                      <td className="py-4 px-6">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[9px] font-black uppercase tracking-wider ${
                          u.disabled 
                            ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                            : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        }`}>
                          {u.disabled ? <UserX size={10} /> : <UserCheck size={10} />}
                          {u.disabled ? 'Disabled' : 'Active'}
                        </span>
                      </td>

                      <td className="py-4 px-6 text-[11px] text-gray-400">
                        <div>{new Date(u.creationTime).toLocaleDateString()}</div>
                        {u.lastSignInTime && (
                          <div className="text-[10px] text-gray-500">
                            Last seen: {new Date(u.lastSignInTime).toLocaleDateString()}
                          </div>
                        )}
                      </td>

                      <td className="py-4 px-6 text-end space-x-2 rtl:space-x-reverse">
                        <button
                          onClick={() => handleSendReset(u.email)}
                          className="px-3 py-1.5 bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white rounded-lg text-[10px] font-bold uppercase transition-colors"
                          title="Generate Password Reset Link"
                        >
                          Reset Pass
                        </button>

                        {!isCurrent && (
                          <button
                            onClick={() => handleToggleStatus(u)}
                            className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase transition-colors ${
                              u.disabled 
                                ? 'bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20'
                                : 'bg-red-500/10 text-red-400 hover:bg-red-500/20'
                            }`}
                          >
                            {u.disabled ? 'Enable' : 'Disable'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Card Layout */}
          <div className="md:hidden space-y-3">
            {filteredUsers.map((u) => {
              const isCurrent = u.email === currentUserEmail;
              const isUserSuper = u.role === 'OWNER' || u.role === 'SUPER_ADMIN';
              return (
                <div key={u.uid} className="bg-[#1A1C20]/80 rounded-2xl border border-white/5 p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#00F0FF]/15 to-transparent border border-[#00F0FF]/25 flex items-center justify-center text-[#00F0FF] font-black shrink-0">
                        {(u.displayName || u.email || 'A')[0].toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-white text-xs flex items-center gap-1.5 truncate">
                          <span className="truncate">{u.displayName || 'Unnamed Admin'}</span>
                          {isCurrent && (
                            <span className="px-1.5 py-0.5 bg-[#00F0FF]/20 text-[#00F0FF] rounded text-[8px] font-black uppercase shrink-0">You</span>
                          )}
                        </div>
                        <div className="text-[11px] text-gray-400 break-all">{u.email}</div>
                      </div>
                    </div>
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[8px] font-black uppercase shrink-0 ${
                      u.disabled ? 'bg-red-500/20 text-red-400' : 'bg-emerald-500/20 text-emerald-400'
                    }`}>
                      {u.disabled ? 'Disabled' : 'Active'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/5">
                    {isSuperAdmin && !isCurrent ? (
                      <select
                        value={(u.role || 'STAFF').toUpperCase()}
                        onChange={(e) => handleRoleChange(u.uid, u.role, e.target.value)}
                        className="bg-[#0B0B0F] border border-white/10 rounded-lg py-1.5 px-2.5 text-[11px] font-bold text-white focus:outline-none focus:border-[#00F0FF]"
                      >
                        <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                        <option value="MANAGER">MANAGER</option>
                        <option value="ADMIN">ADMIN</option>
                        <option value="STAFF">STAFF</option>
                        <option value="EMPLOYEE">EMPLOYEE</option>
                        <option value="CUSTOMER">Demote to Customer</option>
                      </select>
                    ) : (
                      <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[9px] font-black uppercase ${
                        isUserSuper ? 'bg-purple-500/20 text-purple-400' : 'bg-white/10 text-gray-300'
                      }`}>
                        <Shield size={10} />
                        {u.role || 'STAFF'}
                      </span>
                    )}

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleSendReset(u.email)}
                        className="px-3 py-1.5 bg-white/5 hover:bg-white/10 text-gray-300 rounded-lg text-[10px] font-bold uppercase"
                      >
                        Reset Pass
                      </button>
                      {!isCurrent && (
                        <button
                          onClick={() => handleToggleStatus(u)}
                          className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase ${
                            u.disabled ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400'
                          }`}
                        >
                          {u.disabled ? 'Enable' : 'Disable'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          </>
        )}
      </div>

      {/* CREATE ADMINISTRATOR MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#151619] border border-white/10 rounded-2xl sm:rounded-3xl p-5 sm:p-8 space-y-5 relative shadow-2xl max-h-[90dvh] overflow-y-auto">
            <div>
              <h3 className="text-lg font-black uppercase tracking-tight text-white flex items-center gap-2">
                <UserPlus className="text-[#00F0FF]" size={20} /> Provision Administrative Account
              </h3>
              <p className="text-xs text-gray-400 mt-1">
                Creates a secure administrator profile in Firebase Authentication & Firestore.
              </p>
            </div>

            {modalError && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 text-red-400 text-xs rounded-xl flex items-start gap-2">
                <AlertCircle size={15} className="shrink-0 mt-0.5" />
                <div>{modalError}</div>
              </div>
            )}

            <form onSubmit={handleCreateAdmin} className="space-y-4">
              <div>
                <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">
                  Administrator Full Name
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Osama Staff"
                  className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-2.5 px-3 text-xs text-white focus:outline-none focus:border-[#00F0FF]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">
                  Work Email Address
                </label>
                <input
                  type="email"
                  required
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  placeholder="staff@zerolag.com"
                  className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-2.5 px-3 text-xs text-white focus:outline-none focus:border-[#00F0FF]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">
                  Mobile Number (Optional)
                </label>
                <input
                  type="tel"
                  value={formPhone}
                  onChange={(e) => setFormPhone(e.target.value)}
                  placeholder="01012345678"
                  className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-2.5 px-3 text-xs text-white focus:outline-none focus:border-[#00F0FF]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">
                  Role Permission Level
                </label>
                <select
                  value={formRole}
                  onChange={(e) => setFormRole(e.target.value)}
                  className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-2.5 px-3 text-xs text-white focus:outline-none focus:border-[#00F0FF]"
                >
                  <option value="STAFF">STAFF (Orders & Catalog view)</option>
                  <option value="MANAGER">MANAGER (Catalog & Customer modification)</option>
                  <option value="ADMIN">ADMIN (Full Operational Access)</option>
                  <option value="SUPER_ADMIN">SUPER_ADMIN (Complete Access + Role Assignment)</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">
                  Initial Temporary Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={formPassword}
                    onChange={(e) => setFormPassword(e.target.value)}
                    placeholder="Leave empty for auto-generated password"
                    className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-2.5 ps-3 pe-10 text-xs text-white focus:outline-none focus:border-[#00F0FF]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute end-3 top-2.5 text-gray-500 hover:text-white"
                  >
                    {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-white/5">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2.5 bg-white/5 text-gray-400 hover:text-white text-xs font-bold rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-6 py-2.5 bg-[#00F0FF] text-black font-black uppercase tracking-wider text-xs rounded-xl shadow-[0_0_20px_rgba(0,240,255,0.3)] hover:bg-[#33f3ff] transition-all disabled:opacity-50"
                >
                  {isSubmitting ? 'Creating...' : 'Provision Admin'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
