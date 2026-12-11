import React, { useState, useEffect } from 'react';
import { 
  Users, Search, Plus, Phone, MessageSquare, Facebook, ClipboardCheck, 
  Trash2, Award, Calendar, CreditCard, ChevronRight, Edit3, UserCheck, 
  CheckCircle, Mail, KeyRound, UserX, AlertCircle, RefreshCw, Eye, EyeOff,
  ShoppingBag, Shield, CheckCircle2
} from 'lucide-react';
import { Customer, Order, Warranty, Reservation } from '../../types';
import { formatPrice } from '../../lib/utils';
import { apiService } from '../../lib/apiService';
import { validateAndFormatPhone } from '../../lib/phoneValidation';
import { evaluatePasswordStrength } from '../../lib/passwordValidation';

interface CustomerModuleProps {
  customers: Customer[];
  orders: Order[];
  warranties: Warranty[];
  reservations: Reservation[];
  onAddCustomer: (customer: Partial<Customer>) => void;
  onEditCustomer: (customerId: string, customer: Partial<Customer>) => void;
  onDeleteCustomer: (customerId: string) => void;
  onLogActivity: (action: string, entity: string, details: string) => void;
  showToast: (msg: string) => void;
  userRole: string; // OWNER, MANAGER, EMPLOYEE, ADMIN, SUPER_ADMIN
}

export default function CustomerModule({
  customers,
  orders,
  warranties,
  reservations,
  onAddCustomer,
  onEditCustomer,
  onDeleteCustomer,
  onLogActivity,
  showToast,
  userRole
}: CustomerModuleProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Auth User Directory synced from backend
  const [authUsers, setAuthUsers] = useState<any[]>([]);
  const [loadingAuthUsers, setLoadingAuthUsers] = useState(false);

  // Create Customer Modal State
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createEmail, setCreateEmail] = useState('');
  const [createFullName, setCreateFullName] = useState('');
  const [createPhone, setCreatePhone] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [sendInvite, setSendInvite] = useState(true);
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [isCreatingCustomer, setIsCreatingCustomer] = useState(false);
  const [createModalError, setCreateModalError] = useState<string | null>(null);

  // Edit / CRM Form
  const [formCustomer, setFormCustomer] = useState<Partial<Customer>>({
    fullName: '',
    phoneNumber: '',
    whatsApp: '',
    facebookProfile: '',
    notes: ''
  });

  const pwdStrength = evaluatePasswordStrength(createPassword);

  // Load auth users from backend
  const fetchAuthUsers = async () => {
    try {
      setLoadingAuthUsers(true);
      const res = await apiService.listAdminUsers();
      if (res && res.users) {
        setAuthUsers(res.users);
      }
    } catch (err) {
      console.warn('Could not list auth users:', err);
    } finally {
      setLoadingAuthUsers(false);
    }
  };

  useEffect(() => {
    fetchAuthUsers();
  }, []);

  // Merge customer list from CRM with Auth users
  const mergedCustomerList = React.useMemo(() => {
    const map = new Map<string, any>();

    // 1. Add CRM customers
    customers.forEach(c => {
      map.set(c.id, {
        id: c.id,
        fullName: c.fullName,
        phoneNumber: c.phoneNumber,
        whatsApp: c.whatsApp || c.phoneNumber,
        facebookProfile: c.facebookProfile,
        notes: c.notes,
        email: '',
        emailVerified: false,
        disabled: false,
        source: 'CRM'
      });
    });

    // 2. Merge Auth users
    authUsers.forEach(u => {
      const existing = map.get(u.uid);
      if (existing) {
        existing.email = u.email || existing.email;
        existing.fullName = existing.fullName || u.displayName || 'Gamer';
        existing.phoneNumber = existing.phoneNumber || u.phoneNumber;
        existing.emailVerified = u.emailVerified;
        existing.disabled = u.disabled;
        existing.totalSpending = u.totalSpending;
        existing.orderCount = u.orderCount;
      } else {
        map.set(u.uid, {
          id: u.uid,
          fullName: u.displayName || u.email?.split('@')[0] || 'Customer',
          email: u.email,
          phoneNumber: u.phoneNumber || '',
          whatsApp: u.phoneNumber || '',
          emailVerified: u.emailVerified,
          disabled: u.disabled,
          totalSpending: u.totalSpending,
          orderCount: u.orderCount,
          source: 'AUTH'
        });
      }
    });

    return Array.from(map.values());
  }, [customers, authUsers]);

  // Filters
  const filteredCustomers = mergedCustomerList.filter(c => 
    (c.fullName || '').toLowerCase().includes((searchQuery || '').toLowerCase()) ||
    (c.email || '').toLowerCase().includes((searchQuery || '').toLowerCase()) ||
    (c.phoneNumber || '').includes(searchQuery) ||
    (c.whatsApp || '').includes(searchQuery)
  );

  // Auto select first customer if found and none selected
  useEffect(() => {
    if (filteredCustomers.length > 0 && !selectedCustomerId) {
      setSelectedCustomerId(filteredCustomers[0].id);
    }
  }, [filteredCustomers, selectedCustomerId]);

  const activeCustomer = mergedCustomerList.find(c => c.id === selectedCustomerId);

  // Customer sub-records
  const customerOrders = orders.filter(o => o.customerId === selectedCustomerId || (o as any).userId === selectedCustomerId || (activeCustomer?.email && (o as any).userEmail === activeCustomer.email));
  const customerWarranties = warranties.filter(w => w.customerId === selectedCustomerId || (w as any).customerPhone === activeCustomer?.phoneNumber || w.customerName === activeCustomer?.fullName);
  const customerReservations = reservations.filter(r => r.customerId === selectedCustomerId);
  
  const totalSpent = customerOrders
    .filter(o => o.status === 'Delivered' || (o.status as any) === 'Paid' || (o.status as any) === 'Completed')
    .reduce((sum, current) => sum + (current.price || (current as any).total || 0), 0);

  // Handle Save CRM Customer
  const handleSaveCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formCustomer.fullName || !formCustomer.phoneNumber) {
      showToast('Name and Phone are mandatory');
      return;
    }

    const payload = {
      ...formCustomer,
      whatsApp: formCustomer.whatsApp || formCustomer.phoneNumber
    };

    if (editingId) {
      onEditCustomer(editingId, payload);
      showToast('CRM record updated');
      onLogActivity('Modified', 'Customer CRM', `Edited contact profile details for ${payload.fullName}`);
    } else {
      onAddCustomer(payload);
      showToast('Customer registered in CRM core');
      onLogActivity('Created', 'Customer CRM', `Registered new client target ${payload.fullName}`);
    }

    setIsEditing(false);
    setEditingId(null);
    setFormCustomer({ fullName: '', phoneNumber: '', whatsApp: '', facebookProfile: '', notes: '' });
  };

  // Handle Create Verified Customer via Admin API
  const handleCreateCustomerAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateModalError(null);

    const cleanEmail = createEmail.trim().toLowerCase();
    const cleanName = createFullName.trim();
    const cleanPhone = createPhone.trim();

    if (!cleanEmail || !cleanEmail.includes('@')) {
      setCreateModalError('Valid email address is required.');
      return;
    }

    if (!cleanName) {
      setCreateModalError('Customer full name is required.');
      return;
    }

    let formattedPhone = '';
    if (cleanPhone) {
      const phoneVal = validateAndFormatPhone(cleanPhone);
      if (!phoneVal.isValid) {
        setCreateModalError(phoneVal.error || 'Invalid phone number.');
        return;
      }
      formattedPhone = phoneVal.formattedNumber;
    }

    if (createPassword && !pwdStrength.isValid) {
      setCreateModalError('Password must be at least 8 characters and include numbers/symbols.');
      return;
    }

    setIsCreatingCustomer(true);

    try {
      const result = await apiService.createCustomerAccount({
        email: cleanEmail,
        fullName: cleanName,
        phoneNumber: formattedPhone || undefined,
        temporaryPassword: createPassword || undefined,
        sendInviteEmail: sendInvite
      });

      showToast(`Customer account for ${cleanEmail} created successfully!`);
      onLogActivity('Created', 'Customer Directory', `Admin provisioned user account for ${cleanEmail}`);

      setShowCreateModal(false);
      setCreateEmail('');
      setCreateFullName('');
      setCreatePhone('');
      setCreatePassword('');

      await fetchAuthUsers();
      if (result.user?.uid) {
        setSelectedCustomerId(result.user.uid);
      }
    } catch (err: any) {
      console.error('Create customer error:', err);
      setCreateModalError(err.message || 'Failed to create customer account.');
    } finally {
      setIsCreatingCustomer(false);
    }
  };

  // Toggle Suspend / Active status
  const handleToggleCustomerStatus = async (customer: any) => {
    const newDisabledState = !customer.disabled;
    const action = newDisabledState ? 'suspend' : 'activate';

    if (!window.confirm(`Are you sure you want to ${action} customer ${customer.fullName || customer.email}?`)) {
      return;
    }

    try {
      await apiService.toggleUserAccountStatus(customer.id, newDisabledState);
      showToast(`Customer account is now ${newDisabledState ? 'Suspended' : 'Active'}`);
      onLogActivity('Modified', 'Customer Directory', `Changed account status of ${customer.email || customer.fullName} to ${newDisabledState ? 'DISABLED' : 'ACTIVE'}`);
      await fetchAuthUsers();
    } catch (err: any) {
      console.error('Toggle status error:', err);
      showToast('Action failed: ' + (err.message || 'Error'));
    }
  };

  // Send Password Reset
  const handleSendPasswordReset = async (email: string) => {
    if (!email) {
      showToast('No email address registered for this customer.');
      return;
    }

    try {
      await apiService.triggerPasswordReset(email);
      showToast(`Password reset link dispatched to ${email}`);
      onLogActivity('Dispatched', 'Customer CRM', `Triggered password reset link for ${email}`);
    } catch (err: any) {
      console.error('Reset error:', err);
      showToast('Failed to trigger reset: ' + (err.message || 'Error'));
    }
  };

  const handleEditClick = (c: Customer, e: React.MouseEvent) => {
    e.stopPropagation();
    setFormCustomer(c);
    setEditingId(c.id);
    setIsEditing(true);
  };

  // WhatsApp helper
  const sendWhatsAppMsg = (c: any) => {
    const targetPhone = (c.whatsApp || c.phoneNumber || '').replace(/\D/g, '');
    if (!targetPhone) {
      showToast('No phone number provided for WhatsApp');
      return;
    }
    const textMsg = encodeURIComponent(`Hello ${c.fullName}! This is ZeroLag Games Support regarding your store account...`);
    window.open(`https://wa.me/${targetPhone}?text=${textMsg}`, '_blank');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Customer Directory Sidebar */}
      <div className="p-5 sm:p-6 bg-[#151619] rounded-2xl sm:rounded-[2rem] border border-white/5 space-y-6 lg:col-span-1 h-fit min-w-0">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black uppercase tracking-widest text-[#00F0FF] flex items-center gap-2">
            <Users size={16} /> CLIENT DIRECTORY
          </h3>
          <div className="flex items-center gap-1.5">
            <button
              onClick={fetchAuthUsers}
              disabled={loadingAuthUsers}
              className="p-2 bg-white/5 hover:bg-white/10 rounded-xl text-gray-400 hover:text-white transition-colors"
              title="Sync Directory"
            >
              <RefreshCw size={13} className={loadingAuthUsers ? 'animate-spin' : ''} />
            </button>
            <button 
              onClick={() => { setShowCreateModal(true); setCreateModalError(null); }}
              className="p-2 bg-[#00F0FF]/10 text-[#00F0FF] hover:bg-[#00F0FF] hover:text-black rounded-xl text-xs font-black transition-all flex items-center gap-1 cursor-pointer"
              title="Provision Customer Account"
            >
              <Plus size={14} /> New
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div className="relative">
          <input
            type="text"
            placeholder="Search by name, email, or phone..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full ps-9 pe-4 py-2.5 bg-[#0B0B0F] border border-white/10 rounded-xl text-xs text-white placeholder-gray-500 focus:outline-none focus:border-[#00F0FF]"
          />
          <Search className="absolute start-3 top-3 text-gray-500" size={13} />
        </div>

        {/* Customer List */}
        <div className="space-y-2 max-h-[600px] overflow-y-auto pe-1">
          {filteredCustomers.length === 0 ? (
            <div className="text-center py-8 text-xs text-gray-500">
              No matching customers found.
            </div>
          ) : (
            filteredCustomers.map(c => (
              <div 
                key={c.id}
                onClick={() => setSelectedCustomerId(c.id)}
                className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between ${
                  selectedCustomerId === c.id 
                    ? 'bg-[#00F0FF]/10 border-[#00F0FF]/40 text-white' 
                    : 'bg-[#0B0B0F] border-white/5 text-gray-400 hover:bg-white/5'
                }`}
              >
                <div className="space-y-1 min-w-0 truncate pe-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-xs text-white truncate block">{c.fullName || 'Customer'}</span>
                    {c.emailVerified && (
                      <span title="Email Verified" className="text-emerald-400 shrink-0">
                        <CheckCircle2 size={12} />
                      </span>
                    )}
                    {c.disabled && (
                      <span className="px-1.5 py-0.2 bg-red-500/20 text-red-400 text-[8px] font-black uppercase rounded shrink-0">
                        Suspended
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-gray-500 truncate flex items-center gap-1">
                    <span>{c.email || c.phoneNumber || 'No phone set'}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button 
                    onClick={(e) => handleEditClick(c, e)}
                    className="p-1.5 bg-white/5 hover:bg-white/10 rounded-lg text-gray-400 hover:text-white transition-colors"
                    title="Edit Customer"
                  >
                    <Edit3 size={12} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Main Details & CRM Pane */}
      <div className="lg:col-span-2 space-y-6 min-w-0">
        {isEditing ? (
          /* EDIT CRM RECORD FORM */
          <div className="p-5 sm:p-8 bg-[#151619] rounded-2xl sm:rounded-[2rem] border border-white/5 space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black uppercase tracking-tight text-white flex items-center gap-2">
                <Edit3 className="text-[#00F0FF]" size={18} /> {editingId ? 'Edit CRM Customer' : 'Add New CRM Record'}
              </h3>
              <button 
                onClick={() => { setIsEditing(false); setEditingId(null); }}
                className="text-xs text-gray-400 hover:text-white"
              >
                Cancel
              </button>
            </div>

            <form onSubmit={handleSaveCustomer} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={formCustomer.fullName}
                    onChange={(e) => setFormCustomer({ ...formCustomer, fullName: e.target.value })}
                    className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-2.5 px-3 text-xs text-white focus:outline-none focus:border-[#00F0FF]"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">Phone Number</label>
                  <input
                    type="tel"
                    required
                    value={formCustomer.phoneNumber}
                    onChange={(e) => setFormCustomer({ ...formCustomer, phoneNumber: e.target.value })}
                    className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-2.5 px-3 text-xs text-white focus:outline-none focus:border-[#00F0FF]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">WhatsApp Number</label>
                  <input
                    type="tel"
                    value={formCustomer.whatsApp}
                    onChange={(e) => setFormCustomer({ ...formCustomer, whatsApp: e.target.value })}
                    placeholder="Same as phone if left empty"
                    className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-2.5 px-3 text-xs text-white focus:outline-none focus:border-[#00F0FF]"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">Facebook / Social Link</label>
                  <input
                    type="text"
                    value={formCustomer.facebookProfile}
                    onChange={(e) => setFormCustomer({ ...formCustomer, facebookProfile: e.target.value })}
                    className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-2.5 px-3 text-xs text-white focus:outline-none focus:border-[#00F0FF]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">Internal Admin Notes</label>
                <textarea
                  rows={3}
                  value={formCustomer.notes}
                  onChange={(e) => setFormCustomer({ ...formCustomer, notes: e.target.value })}
                  placeholder="Notes about customer preferences, warranty disputes, or VIP tier..."
                  className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-2 px-3 text-xs text-white focus:outline-none focus:border-[#00F0FF]"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-[#00F0FF] text-black font-black uppercase tracking-wider text-xs rounded-xl hover:bg-[#33f3ff] transition-all"
                >
                  Save Record
                </button>
              </div>
            </form>
          </div>
        ) : activeCustomer ? (
          /* ACTIVE CUSTOMER INSPECTION & ACTIONS */
          <div className="space-y-6">
            {/* Header & Quick Action Buttons */}
            <div className="p-5 sm:p-8 bg-[#151619] rounded-2xl sm:rounded-[2rem] border border-white/5 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#00F0FF]/15 to-transparent border border-[#00F0FF]/30 flex items-center justify-center text-[#00F0FF] font-black text-xl">
                    {(activeCustomer.fullName || 'C')[0].toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-black uppercase tracking-tight text-white break-words">
                        {activeCustomer.fullName || 'Unnamed Customer'}
                      </h2>
                      <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-wider shrink-0 ${
                        activeCustomer.disabled 
                          ? 'bg-red-500/20 text-red-400' 
                          : 'bg-emerald-500/20 text-emerald-400'
                      }`}>
                        {activeCustomer.disabled ? 'Suspended' : 'Active'}
                      </span>
                    </div>
                    <div className="text-xs text-gray-400 flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 break-all">
                      {activeCustomer.email && <span>{activeCustomer.email}</span>}
                      {activeCustomer.phoneNumber && <span>• {activeCustomer.phoneNumber}</span>}
                    </div>
                  </div>
                </div>

                {/* Top Action Buttons */}
                <div className="flex flex-wrap items-center gap-2">
                  {activeCustomer.email && (
                    <button
                      onClick={() => handleSendPasswordReset(activeCustomer.email)}
                      className="px-3.5 py-2 bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                      title="Send Password Reset Email"
                    >
                      <KeyRound size={13} />
                      <span>Reset Pass</span>
                    </button>
                  )}

                  <button
                    onClick={() => sendWhatsAppMsg(activeCustomer)}
                    className="px-3.5 py-2 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                    title="Send WhatsApp Message"
                  >
                    <MessageSquare size={13} />
                    <span>WhatsApp</span>
                  </button>

                  <button
                    onClick={() => handleToggleCustomerStatus(activeCustomer)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                      activeCustomer.disabled 
                        ? 'bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20'
                        : 'bg-red-500/10 text-red-400 hover:bg-red-500/20'
                    }`}
                  >
                    {activeCustomer.disabled ? <UserCheck size={13} /> : <UserX size={13} />}
                    <span>{activeCustomer.disabled ? 'Unsuspend' : 'Suspend'}</span>
                  </button>
                </div>
              </div>

              {/* Quick Metrics */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-white/5">
                <div className="p-4 bg-black/40 border border-white/5 rounded-xl">
                  <span className="text-[10px] text-gray-500 uppercase font-black block">Total Spending</span>
                  <span className="text-base font-black text-[#00F0FF]">{formatPrice(totalSpent)}</span>
                </div>
                <div className="p-4 bg-black/40 border border-white/5 rounded-xl">
                  <span className="text-[10px] text-gray-500 uppercase font-black block">Completed Orders</span>
                  <span className="text-base font-black text-white">{customerOrders.length}</span>
                </div>
                <div className="p-4 bg-black/40 border border-white/5 rounded-xl">
                  <span className="text-[10px] text-gray-500 uppercase font-black block">Active Warranties</span>
                  <span className="text-base font-black text-pink-400">{customerWarranties.length}</span>
                </div>
              </div>
            </div>

            {/* ORDER HISTORY ACCORDION */}
            <div className="p-5 sm:p-8 bg-[#151619] rounded-2xl sm:rounded-[2rem] border border-white/5 space-y-4">
              <h3 className="text-sm font-black uppercase tracking-tight text-white flex items-center gap-2">
                <ShoppingBag size={16} className="text-[#00F0FF]" /> Order Purchase History ({customerOrders.length})
              </h3>

              {customerOrders.length === 0 ? (
                <div className="text-center py-6 text-xs text-gray-500">
                  No orders recorded for this customer yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {customerOrders.map(ord => (
                    <div key={ord.id} className="p-4 bg-[#0B0B0F] border border-white/5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white break-words">
                          {(ord as any).items?.map((it: any) => it.name).join(', ') || ord.productName || 'Game Order'}
                        </div>
                        <div className="text-[10px] text-gray-500 font-mono mt-0.5 break-all">
                          ID: {ord.id} • {new Date(ord.createdAt || Date.now()).toLocaleDateString()}
                        </div>
                      </div>
                      <div className="text-start sm:text-end shrink-0">
                        <div className="text-xs font-black text-[#00F0FF]">{formatPrice(ord.price || (ord as any).total || 0)}</div>
                        <span className="px-2 py-0.5 bg-white/5 rounded text-[9px] font-black uppercase text-gray-400">
                          {ord.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="p-6 sm:p-12 bg-[#151619] rounded-2xl sm:rounded-[2rem] border border-white/5 text-center text-xs text-gray-500">
            Select a customer from the directory to inspect account status and purchase history.
          </div>
        )}
      </div>

      {/* CREATE CUSTOMER MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#151619] border border-white/10 rounded-2xl sm:rounded-3xl p-5 sm:p-8 space-y-6 relative shadow-2xl max-h-[90dvh] overflow-y-auto">
            <div>
              <h3 className="text-lg font-black uppercase tracking-tight text-white flex items-center gap-2">
                <Plus className="text-[#00F0FF]" size={20} /> Provision Customer Account
              </h3>
              <p className="text-xs text-gray-400 mt-1">
                Creates a real customer account with authentication credentials and CRM link.
              </p>
            </div>

            {createModalError && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 text-red-400 text-xs rounded-xl flex items-start gap-2">
                <AlertCircle size={15} className="shrink-0 mt-0.5" />
                <div>{createModalError}</div>
              </div>
            )}

            <form onSubmit={handleCreateCustomerAccount} className="space-y-4">
              <div>
                <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">
                  Customer Full Name
                </label>
                <input
                  type="text"
                  required
                  value={createFullName}
                  onChange={(e) => setCreateFullName(e.target.value)}
                  placeholder="Ahmed Gamer"
                  className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-2.5 px-3 text-xs text-white focus:outline-none focus:border-[#00F0FF]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">
                  Customer Email Address
                </label>
                <input
                  type="email"
                  required
                  value={createEmail}
                  onChange={(e) => setCreateEmail(e.target.value)}
                  placeholder="customer@example.com"
                  className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-2.5 px-3 text-xs text-white focus:outline-none focus:border-[#00F0FF]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">
                  Mobile Number (Egypt / International)
                </label>
                <input
                  type="tel"
                  value={createPhone}
                  onChange={(e) => setCreatePhone(e.target.value)}
                  placeholder="01012345678"
                  className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-2.5 px-3 text-xs text-white focus:outline-none focus:border-[#00F0FF]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">
                  Initial Password
                </label>
                <div className="relative">
                  <input
                    type={showCreatePassword ? 'text' : 'password'}
                    value={createPassword}
                    onChange={(e) => setCreatePassword(e.target.value)}
                    placeholder="Leave empty for auto-generated password"
                    className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-2.5 ps-3 pe-10 text-xs text-white focus:outline-none focus:border-[#00F0FF]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCreatePassword(!showCreatePassword)}
                    aria-label={showCreatePassword ? 'Hide password' : 'Show password'}
                    className="absolute end-3 top-2.5 text-gray-500 hover:text-white"
                  >
                    {showCreatePassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="sendInviteCheckbox"
                  checked={sendInvite}
                  onChange={(e) => setSendInvite(e.target.checked)}
                  className="w-4 h-4 rounded bg-[#0B0B0F] border-white/20 text-[#00F0FF]"
                />
                <label htmlFor="sendInviteCheckbox" className="text-xs text-gray-300 cursor-pointer">
                  Generate and send password setup link to customer
                </label>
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
                  disabled={isCreatingCustomer}
                  className="px-6 py-2.5 bg-[#00F0FF] text-black font-black uppercase tracking-wider text-xs rounded-xl shadow-[0_0_20px_rgba(0,240,255,0.3)] hover:bg-[#33f3ff] transition-all disabled:opacity-50"
                >
                  {isCreatingCustomer ? 'Creating...' : 'Create Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
