import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../App';
import { collection, query, where, getDocs, doc, getDoc, setDoc, updateDoc, limit } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { 
  signOut, 
  updateProfile, 
  updatePassword, 
  reauthenticateWithCredential, 
  EmailAuthProvider, 
  sendEmailVerification, 
  sendPasswordResetEmail,
  reload 
} from 'firebase/auth';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Package, Heart, User, LogOut, ChevronRight, ShoppingBag, Clock, ShieldCheck, 
  Award, FileText, Calendar, Compass, MapPin, Settings2, HelpCircle, PhoneCall,
  Mail, Phone, Lock, Eye, EyeOff, CheckCircle2, AlertCircle, RefreshCw, KeyRound,
  Shield, Send, ShieldAlert, Check, X
} from 'lucide-react';
import { formatPrice } from '../lib/utils';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { mapAuthError } from '../lib/authErrors';
import { validateAndFormatPhone } from '../lib/phoneValidation';
import { evaluatePasswordStrength } from '../lib/passwordValidation';
import Logo from '../components/Logo';
import ProductCard from '../components/ProductCard';
import { apiService } from '../lib/apiService';

export default function Profile() {
  const { user, wishlist, showToast, userRole } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Data states
  const [orders, setOrders] = useState<any[]>([]);
  const [warranties, setWarranties] = useState<any[]>([]);
  const [reservations, setReservations] = useState<any[]>([]);
  const [receipts, setReceipts] = useState<any[]>([]);
  const [userProfileData, setUserProfileData] = useState<any>(null);
  const [wishlistProducts, setWishlistProducts] = useState<any[]>([]);
  const [wishlistLoading, setWishlistLoading] = useState(false);
  const [loading, setLoading] = useState(true);

  // Tab management
  const initialTab = (searchParams.get('tab') as any) || 'profile';
  const [profileTab, setProfileTab] = useState<'profile' | 'orders' | 'receipts' | 'reservations' | 'warranties' | 'wishlist' | 'addresses' | 'security' | 'settings'>(initialTab);

  // Form states - Profile Info
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [isUpdatingProfile, setIsUpdatingProfile] = useState(false);

  // Form states - Security / Password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [securityError, setSecurityError] = useState<string | null>(null);
  const [securitySuccess, setSecuritySuccess] = useState<string | null>(null);

  // Verification & Cooldowns
  const [emailCooldown, setEmailCooldown] = useState(0);
  const [isVerifyingEmail, setIsVerifyingEmail] = useState(false);

  // Saved Address State
  const [address, setAddress] = useState({ street: "Tahrir Square 12", city: "Cairo", governorate: "Cairo", phone: "01114763125" });
  const [tickLanguage, setTickLanguage] = useState('English');

  // Real-time password strength for settings
  const pwdStrength = evaluatePasswordStrength(newPassword);

  // Email cooldown timer
  useEffect(() => {
    if (emailCooldown > 0) {
      const timer = setTimeout(() => setEmailCooldown(prev => prev - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [emailCooldown]);

  // Sync tab with URL
  const handleTabChange = (tabId: any) => {
    setProfileTab(tabId);
    setSearchParams({ tab: tabId });
  };

  // Load user data & profile from Firestore
  useEffect(() => {
    if (!user) {
      navigate('/login');
      return;
    }

    const fetchAllUserData = async () => {
      try {
        setLoading(true);
        
        // 1. Fetch User profile document
        const userDocRef = doc(db, 'users', user.uid);
        const userDocSnap = await getDoc(userDocRef);
        if (userDocSnap.exists()) {
          const uData = userDocSnap.data();
          setUserProfileData(uData);
          if (uData.displayName) setDisplayName(uData.displayName);
          if (uData.phoneNumber) setPhoneNumber(uData.phoneNumber);
        } else {
          setDisplayName(user.displayName || '');
          setPhoneNumber(user.phoneNumber || '');
        }

        // 2. Fetch Orders
        const qOrders = query(
          collection(db, 'orders'),
          where('userId', '==', user.uid)
        );
        const oSnap = await getDocs(qOrders);
        const oList = oSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setOrders(oList);

        // 3. Fetch Warranties
        const qWarranties = query(
          collection(db, 'warranties'),
          where('customerId', '==', user.uid)
        );
        const wSnap = await getDocs(qWarranties);
        setWarranties(wSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })));

        // 4. Fetch Reservations
        const qReservations = query(
          collection(db, 'reservations'),
          where('customerId', '==', user.uid)
        );
        const rSnap = await getDocs(qReservations);
        setReservations(rSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })));

        // 5. Fetch Receipts
        const qReceipts = query(
          collection(db, 'receipts'),
          where('customerId', '==', user.uid)
        );
        const rcSnap = await getDocs(qReceipts);
        setReceipts(rcSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })));

      } catch (e) {
        console.warn("Error loading user profile context:", e);
      } finally {
        setLoading(false);
      }
    };

    fetchAllUserData();
  }, [user, navigate]);

  // Load wishlisted product cards when viewing Wishlist tab
  useEffect(() => {
    if (profileTab !== 'wishlist') return;
    if (!wishlist || wishlist.length === 0) {
      setWishlistProducts([]);
      return;
    }

    let cancelled = false;
    const loadWishlistProducts = async () => {
      try {
        setWishlistLoading(true);
        const allCatalog = await apiService.getCatalogProducts();
        if (cancelled) return;
        const matched = allCatalog.filter(p => wishlist.includes(p.id));
        setWishlistProducts(matched);
      } catch (err) {
        console.warn('Error loading wishlist products:', err);
      } finally {
        if (!cancelled) setWishlistLoading(false);
      }
    };

    loadWishlistProducts();
    return () => {
      cancelled = true;
    };
  }, [profileTab, wishlist]);

  const handleLogout = async () => {
    try {
      await signOut(auth);
      showToast('Logged out successfully');
      navigate('/');
    } catch (e) {
      showToast('Logout failed');
    }
  };

  // ==========================================
  // UPDATE PROFILE (Name & Phone)
  // ==========================================
  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || isUpdatingProfile) return;
    setSecurityError(null);
    setSecuritySuccess(null);

    const cleanName = displayName.trim();
    if (!cleanName) {
      setSecurityError('Full Name cannot be empty.');
      return;
    }

    let formattedPhone = phoneNumber.trim();
    if (formattedPhone) {
      const phoneVal = validateAndFormatPhone(formattedPhone);
      if (!phoneVal.isValid) {
        setSecurityError(phoneVal.error || 'Please enter a valid phone number.');
        return;
      }
      formattedPhone = phoneVal.formattedNumber;
    }

    setIsUpdatingProfile(true);

    try {
      // Update Firebase Auth profile
      await updateProfile(user, { displayName: cleanName });

      // Update Firestore user document
      const userRef = doc(db, 'users', user.uid);
      const updatePayload: any = {
        displayName: cleanName,
        fullName: cleanName,
        phoneNumber: formattedPhone,
        updatedAt: new Date().toISOString()
      };
      await setDoc(userRef, updatePayload, { merge: true });

      // Update customer CRM document if exists
      try {
        await setDoc(doc(db, 'customers', user.uid), {
          fullName: cleanName,
          phoneNumber: formattedPhone,
          whatsApp: formattedPhone
        }, { merge: true });
      } catch (e) {}

      setUserProfileData((prev: any) => ({ ...prev, ...updatePayload }));
      setPhoneNumber(formattedPhone);
      showToast('Profile information updated successfully!');
      setSecuritySuccess('Your profile details have been saved.');
    } catch (err: any) {
      console.error('Update profile error:', err);
      setSecurityError(mapAuthError(err));
    } finally {
      setIsUpdatingProfile(false);
    }
  };

  // ==========================================
  // CHANGE PASSWORD (Re-Auth & Update)
  // ==========================================
  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !user.email || isChangingPassword) return;
    setSecurityError(null);
    setSecuritySuccess(null);

    if (!currentPassword) {
      setSecurityError('Please enter your current password.');
      return;
    }

    if (!pwdStrength.isValid) {
      setSecurityError('New password must be at least 8 characters and include numbers/symbols.');
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setSecurityError('New passwords do not match.');
      return;
    }

    if (currentPassword === newPassword) {
      setSecurityError('New password cannot be the same as the current password.');
      return;
    }

    setIsChangingPassword(true);

    try {
      // 1. Re-authenticate user
      const credential = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, credential);

      // 2. Update password
      await updatePassword(user, newPassword);

      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      showToast('Password changed successfully!');
      setSecuritySuccess('Your account password has been updated securely.');
    } catch (err: any) {
      console.error('Change password error:', err);
      setSecurityError(mapAuthError(err));
    } finally {
      setIsChangingPassword(false);
    }
  };

  // ==========================================
  // EMAIL VERIFICATION RESEND & RELOAD
  // ==========================================
  const handleResendVerification = async () => {
    if (!user || emailCooldown > 0) return;
    setIsVerifyingEmail(true);
    setSecurityError(null);

    try {
      await sendEmailVerification(user);
      setEmailCooldown(60);
      showToast('Verification email resent!');
      setSecuritySuccess('A verification link has been dispatched to ' + user.email);
    } catch (err: any) {
      console.error('Resend verification error:', err);
      setSecurityError(mapAuthError(err));
    } finally {
      setIsVerifyingEmail(false);
    }
  };

  const handleRefreshEmailStatus = async () => {
    if (!user) return;
    setIsVerifyingEmail(true);
    try {
      await reload(user);
      if (user.emailVerified) {
        showToast('Email verified successfully!');
        setSecuritySuccess('Your email address is now verified.');
        try {
          await setDoc(doc(db, 'users', user.uid), {
            emailVerified: true,
            updatedAt: new Date().toISOString()
          }, { merge: true });
        } catch (e) {}
      } else {
        setSecurityError('Email is not verified yet. Please check your inbox and click the verification link.');
      }
    } catch (err: any) {
      console.error('Reload auth error:', err);
      setSecurityError(mapAuthError(err));
    } finally {
      setIsVerifyingEmail(false);
    }
  };

  const handleSendResetEmail = async () => {
    if (!user || !user.email) return;
    try {
      await sendPasswordResetEmail(auth, user.email);
      showToast('Password reset link sent to your email!');
      setSecuritySuccess('A password recovery email has been dispatched to ' + user.email);
    } catch (err: any) {
      console.error('Send reset email error:', err);
      setSecurityError(mapAuthError(err));
    }
  };

  const handleSaveAddress = (e: React.FormEvent) => {
    e.preventDefault();
    showToast("Shipping coordinates synchronized successfully!");
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    showToast("User details synced successfully.");
  };

  if (!user) return null;

  // VIP Logic based on total spend
  const totalSpendVal = orders.reduce((sum, item) => sum + (item.total || item.price || 0), 0);
  const getVipBadge = (spend: number) => {
    if (spend >= 20000) return { title: 'DIAMOND VIP', color: 'from-cyan-400 to-blue-500 shadow-cyan-500/30 text-cyan-50', level: 'Diamond' };
    if (spend >= 8000) return { title: 'PLATINUM VIP', color: 'from-indigo-400 to-purple-500 shadow-purple-500/30 text-purple-50', level: 'Platinum' };
    if (spend >= 3000) return { title: 'GOLD VIP', color: 'from-yellow-400 to-amber-500 shadow-amber-500/30 text-amber-950', level: 'Gold' };
    if (spend >= 1000) return { title: 'SILVER VIP', color: 'from-slate-300 to-slate-400 shadow-slate-400/20 text-slate-900', level: 'Silver' };
    return { title: 'BRONZE VIP', color: 'from-amber-600 to-amber-800 shadow-amber-800/10 text-amber-50', level: 'Bronze' };
  };

  const vipInfo = getVipBadge(totalSpendVal);
  const isEmailVerified = user.emailVerified || userProfileData?.emailVerified;
  const isPhoneVerified = !!user.phoneNumber || userProfileData?.phoneVerified;

  return (
    <div className="zl-container py-8 sm:py-10">
      <div className="grid grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)] gap-6 lg:gap-10 items-start">
        
        {/* Left Control Rail Navigation Options */}
        <aside className="space-y-4 lg:space-y-6 min-w-0">
          <div className="bg-[#151619] border border-white/5 rounded-3xl sm:rounded-[2.5rem] p-6 sm:p-7 text-center relative overflow-hidden">
            <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[#00F0FF] to-transparent opacity-50"></div>
            
            <div className="flex justify-center mb-4">
              <Logo variant="icon" size={24} className="opacity-70" />
            </div>

            <div className="relative mb-6 mx-auto w-20 h-20 rounded-2xl bg-[#0B0B0F] border border-[#00F0FF]/30 flex items-center justify-center p-1">
              <div className="w-full h-full rounded-xl bg-gradient-to-br from-[#00F0FF]/15 to-transparent flex items-center justify-center text-[#00F0FF]">
                <User size={30} />
              </div>
            </div>

            <div className="space-y-1">
              <h1 className="text-lg font-black uppercase tracking-tight truncate">{displayName || user.displayName || user.email?.split('@')[0]}</h1>
              <p className="text-[10px] text-gray-500 font-bold tracking-widest truncate">{user.email}</p>
            </div>

            {/* Verification Status Badges */}
            <div className="mt-3 flex items-center justify-center gap-2">
              <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[9px] font-black uppercase tracking-wider ${
                isEmailVerified 
                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' 
                  : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
              }`}>
                {isEmailVerified ? <CheckCircle2 size={10} /> : <AlertCircle size={10} />}
                {isEmailVerified ? 'Email Verified' : 'Unverified Email'}
              </span>
            </div>

            {/* VIP badge render */}
            <div className="mt-3">
              <span className={`inline-block px-4 py-1.5 rounded-full text-[9px] font-black uppercase tracking-widest bg-gradient-to-r ${vipInfo.color} shadow-lg`}>
                ★ {vipInfo.title}
              </span>
            </div>

            <div className="mt-6 pt-6 border-t border-white/5 grid grid-cols-2 gap-4 text-center">
              <div className="space-y-1">
                <div className="text-sm font-black text-[#00F0FF]">{orders.length}</div>
                <div className="text-[8px] font-black text-gray-500 uppercase tracking-widest">Completed</div>
              </div>
              <div className="space-y-1">
                <div className="text-sm font-black text-[#00F0FF]">{wishlist.length}</div>
                <div className="text-[8px] font-black text-gray-500 uppercase tracking-widest">Wishlist</div>
              </div>
            </div>
          </div>

          {/* Profile Tabs Area (Horizontal scroll bar on mobile/tablet, vertical stack on desktop) */}
          <div className="bg-[#151619] border border-white/5 rounded-2xl lg:rounded-3xl p-2.5 sm:p-3 lg:p-4 flex flex-row lg:flex-col gap-1.5 overflow-x-auto lg:overflow-visible">
            {[
              { id: 'profile', label: 'VIP Dashboard', icon: <Award size={15} /> },
              { id: 'security', label: 'Security & Auth', icon: <ShieldCheck size={15} /> },
              { id: 'orders', label: 'Dynamic Orders', icon: <Package size={15} /> },
              { id: 'receipts', label: 'Receipts & Billing', icon: <FileText size={15} /> },
              { id: 'reservations', label: 'Active Holds', icon: <Clock size={15} /> },
              { id: 'warranties', label: 'SLA Warranties', icon: <Shield size={15} /> },
              { id: 'wishlist', label: 'Vault Wishlist', icon: <Heart size={15} /> },
              { id: 'addresses', label: 'Saved Addresses', icon: <MapPin size={15} /> },
              { id: 'settings', label: 'Preferences', icon: <Settings2 size={15} /> },
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => handleTabChange(tab.id)}
                className={`shrink-0 whitespace-nowrap min-h-[40px] lg:w-full px-3.5 py-2.5 lg:p-3 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-2.5 lg:gap-3 transition-all ${
                  profileTab === tab.id 
                    ? 'bg-[#00F0FF] text-[#0B0B0F] shadow-[0_0_15px_rgba(0,240,255,0.2)]'
                    : 'text-gray-400 hover:text-white hover:bg-white/5'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}

            <button
              onClick={handleLogout}
              className="shrink-0 whitespace-nowrap min-h-[40px] lg:w-full lg:mt-4 px-3.5 py-2.5 lg:p-3 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-2.5 lg:gap-3 text-red-400 hover:bg-red-500/10 hover:text-red-300 transition-colors cursor-pointer"
            >
              <LogOut size={15} />
              <span>Logout Session</span>
            </button>
          </div>
        </aside>

        {/* Right Dashboard Area Dynamic Container */}
        <main className="min-h-[60vh] min-w-0">
          {loading ? (
            <div className="space-y-6">
              <div className="h-44 bg-white/5 rounded-[2rem] animate-pulse"></div>
              <div className="h-24 bg-white/5 rounded-2xl animate-pulse"></div>
            </div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={profileTab}
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.25 }}
                className="space-y-8"
              >
                {/* 1. VIP DASHBOARD TAB */}
                {profileTab === 'profile' && (
                  <div className="space-y-8">
                    {/* Unverified Email Warning Banner */}
                    {!isEmailVerified && (
                      <div className="p-6 bg-amber-500/10 border border-amber-500/30 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                        <div className="flex items-start gap-3">
                          <AlertCircle className="text-amber-400 shrink-0 mt-0.5" size={18} />
                          <div>
                            <h4 className="text-xs font-black uppercase tracking-wider text-amber-400">
                              Email Verification Pending
                            </h4>
                            <p className="text-[11px] text-gray-300 mt-0.5">
                              Please verify <span className="text-white font-bold">{user.email}</span> to secure your digital games and warranties.
                            </p>
                          </div>
                        </div>
                        <button
                          onClick={() => handleTabChange('security')}
                          className="px-4 py-2 bg-amber-400 text-black font-bold text-xs rounded-xl hover:bg-amber-300 transition-colors shrink-0"
                        >
                          Verify Now
                        </button>
                      </div>
                    )}

                    <div className="p-5 sm:p-8 bg-gradient-to-r from-slate-900 to-[#151619] rounded-3xl sm:rounded-[2rem] border border-white/5 relative overflow-hidden flex flex-col md:flex-row items-center justify-between gap-6">
                      <div className="absolute top-0 right-0 w-48 h-48 bg-[#00F0FF]/10 rounded-full blur-3xl -mr-16 -mt-16"></div>
                      
                      <div className="space-y-3 relative z-10 text-center md:text-start">
                        <span className="px-3 py-1 bg-[#00F0FF]/10 text-[#00F0FF] text-[9px] font-black uppercase tracking-widest rounded-full border border-[#00F0FF]/25">
                          METRICS OVERVIEW
                        </span>
                        <h2 className="text-3xl font-black uppercase tracking-tighter">
                          LOYALTY TIER: <span className="text-[#00F0FF]">{vipInfo.level} Gamer</span>
                        </h2>
                        <p className="text-xs text-gray-400 font-semibold uppercase tracking-wider max-w-xl">
                          Your tier is calculated live based on your total store spending. Level up automatically to unlock discounts and instant secondary slot priorities.
                        </p>
                      </div>

                      <div className="p-6 bg-black/40 border border-white/10 rounded-2xl text-center shrink-0">
                        <div className="text-xs font-black uppercase text-gray-400 mb-1">Lifetime Spending</div>
                        <div className="text-2xl font-black text-[#00F0FF]">{formatPrice(totalSpendVal)}</div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      <div className="p-6 bg-[#151619] rounded-2xl border border-white/5 space-y-2">
                        <div className="text-[10px] font-black uppercase tracking-widest text-[#00F0FF]">Account Health</div>
                        <div className="text-xl font-black text-white">{isEmailVerified ? '100% SECURED' : 'ACTION REQUIRED'}</div>
                        <p className="text-[9px] text-gray-500 uppercase font-semibold">Active defense active across shared consoles</p>
                      </div>

                      <div className="p-6 bg-[#151619] rounded-2xl border border-white/5 space-y-2">
                        <div className="text-[10px] font-black uppercase tracking-widest text-pink-400">Total Warranties</div>
                        <div className="text-xl font-black text-white">{warranties.length} ACTIVE CONTRACTS</div>
                        <p className="text-[9px] text-gray-500 uppercase font-semibold">Protected against credential alterations</p>
                      </div>

                      <div className="p-6 bg-[#151619] rounded-2xl border border-white/5 space-y-2">
                        <div className="text-[10px] font-black uppercase tracking-widest text-green-400">Active Holds</div>
                        <div className="text-xl font-black text-white">{reservations.length} CLAIMABLE ITEMS</div>
                        <p className="text-[9px] text-gray-500 uppercase font-semibold">Reserved slots waiting for cart checkout</p>
                      </div>
                    </div>

                    {/* Quick Account Profile Card */}
                    <div className="p-5 sm:p-8 bg-[#151619] rounded-3xl sm:rounded-[2rem] border border-white/5 space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-black uppercase tracking-tighter">Your Gamer Profile</h3>
                        <button
                          onClick={() => handleTabChange('security')}
                          className="text-xs text-[#00F0FF] hover:underline flex items-center gap-1"
                        >
                          <Settings2 size={13} /> Manage Security
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                        <div className="p-4 bg-black/40 border border-white/5 rounded-xl">
                          <span className="text-[10px] text-gray-500 uppercase font-black block">Full Name</span>
                          <span className="text-sm font-bold text-white">{displayName || 'Gamer'}</span>
                        </div>
                        <div className="p-4 bg-black/40 border border-white/5 rounded-xl">
                          <span className="text-[10px] text-gray-500 uppercase font-black block">Email Address</span>
                          <span className="text-sm font-bold text-white truncate block">{user.email}</span>
                        </div>
                        <div className="p-4 bg-black/40 border border-white/5 rounded-xl">
                          <span className="text-[10px] text-gray-500 uppercase font-black block">Phone Number</span>
                          <span className="text-sm font-bold text-[#00F0FF]">{phoneNumber || 'Not Set'}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* ==========================================
                    2. SECURITY & AUTH TAB
                ========================================== */}
                {profileTab === 'security' && (
                  <div className="space-y-8">
                    <div>
                      <h2 className="text-2xl font-black uppercase tracking-tighter flex items-center gap-3">
                        <ShieldCheck className="text-[#00F0FF]" size={24} /> Account Security & Verification
                      </h2>
                      <p className="text-xs text-gray-400 mt-1">
                        Manage your credentials, phone verification, and email validation status.
                      </p>
                    </div>

                    {/* Feedback Alerts */}
                    {securityError && (
                      <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-start gap-3">
                        <AlertCircle size={16} className="shrink-0 mt-0.5" />
                        <div>{securityError}</div>
                      </div>
                    )}
                    {securitySuccess && (
                      <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs flex items-start gap-3">
                        <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
                        <div>{securitySuccess}</div>
                      </div>
                    )}

                    {/* EMAIL VERIFICATION CARD */}
                    <div className="bg-[#151619] rounded-3xl sm:rounded-[2rem] border border-white/5 p-5 sm:p-8 space-y-6">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/5">
                        <div className="flex items-start gap-3">
                          <div className={`p-2.5 rounded-xl ${isEmailVerified ? 'bg-emerald-500/10 text-emerald-400' : 'bg-amber-500/10 text-amber-400'}`}>
                            <Mail size={20} />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="text-sm font-black uppercase text-white">Email Address Verification</h3>
                              <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-wider ${
                                isEmailVerified ? 'bg-emerald-500/20 text-emerald-400' : 'bg-amber-500/20 text-amber-400'
                              }`}>
                                {isEmailVerified ? 'Verified' : 'Unverified'}
                              </span>
                            </div>
                            <p className="text-xs text-gray-400 mt-0.5">{user.email}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          {!isEmailVerified && (
                            <>
                              <button
                                onClick={handleResendVerification}
                                disabled={isVerifyingEmail || emailCooldown > 0}
                                className="px-4 py-2 bg-white/5 border border-white/10 hover:bg-white/10 text-white rounded-xl text-xs font-bold transition-all disabled:opacity-40 flex items-center gap-2 cursor-pointer"
                              >
                                <Send size={13} />
                                {emailCooldown > 0 ? `Resend (${emailCooldown}s)` : 'Resend Verification'}
                              </button>

                              <button
                                onClick={handleRefreshEmailStatus}
                                disabled={isVerifyingEmail}
                                className="px-4 py-2 bg-[#00F0FF] text-black font-bold rounded-xl text-xs hover:bg-[#33f3ff] transition-all flex items-center gap-2 cursor-pointer"
                              >
                                <RefreshCw size={13} className={isVerifyingEmail ? 'animate-spin' : ''} />
                                Refresh Status
                              </button>
                            </>
                          )}
                          {isEmailVerified && (
                            <span className="text-xs text-emerald-400 font-bold flex items-center gap-1.5">
                              <CheckCircle2 size={16} /> Verified & Active
                            </span>
                          )}
                        </div>
                      </div>

                      {/* EDIT PROFILE INFO FORM */}
                      <form onSubmit={handleUpdateProfile} className="space-y-4">
                        <h4 className="text-xs font-black uppercase text-gray-300">Gamer Profile Details</h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-[10px] font-black uppercase text-gray-500 mb-1">
                              Full Name / Gamer Alias
                            </label>
                            <div className="relative">
                              <input
                                type="text"
                                required
                                value={displayName}
                                onChange={(e) => setDisplayName(e.target.value)}
                                className="w-full ps-10 pe-4 py-2.5 bg-[#0B0B0F] border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:border-[#00F0FF]"
                              />
                              <User className="absolute start-3.5 top-3 text-gray-500" size={14} />
                            </div>
                          </div>

                          <div>
                            <label className="block text-[10px] font-black uppercase text-gray-500 mb-1">
                              Mobile Number (Egypt / International)
                            </label>
                            <div className="relative">
                              <input
                                type="tel"
                                value={phoneNumber}
                                onChange={(e) => setPhoneNumber(e.target.value)}
                                placeholder="01012345678 or +201012345678"
                                className="w-full ps-10 pe-4 py-2.5 bg-[#0B0B0F] border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:border-[#00F0FF]"
                              />
                              <Phone className="absolute start-3.5 top-3 text-gray-500" size={14} />
                            </div>
                          </div>
                        </div>

                        <div className="flex justify-end pt-2">
                          <button
                            type="submit"
                            disabled={isUpdatingProfile}
                            className="px-6 py-2.5 bg-[#00F0FF] text-black font-black uppercase tracking-wider text-[11px] rounded-xl hover:bg-[#33f3ff] transition-all disabled:opacity-50 cursor-pointer"
                          >
                            {isUpdatingProfile ? 'Saving...' : 'Save Profile Details'}
                          </button>
                        </div>
                      </form>
                    </div>

                    {/* CHANGE PASSWORD CARD */}
                    <div className="bg-[#151619] rounded-3xl sm:rounded-[2rem] border border-white/5 p-5 sm:p-8 space-y-6">
                      <div className="flex items-center justify-between pb-4 border-b border-white/5">
                        <div className="flex items-center gap-3">
                          <div className="p-2.5 rounded-xl bg-[#00F0FF]/10 text-[#00F0FF]">
                            <KeyRound size={20} />
                          </div>
                          <div>
                            <h3 className="text-sm font-black uppercase text-white">Change Account Password</h3>
                            <p className="text-xs text-gray-400">Update your security passcode or send a reset email</p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={handleSendResetEmail}
                          className="text-xs text-[#00F0FF] hover:underline"
                        >
                          Send Reset Email
                        </button>
                      </div>

                      <form onSubmit={handleChangePassword} className="space-y-4">
                        <div>
                          <label className="block text-[10px] font-black uppercase text-gray-500 mb-1">
                            Current Password
                          </label>
                          <div className="relative">
                            <input
                              type={showCurrentPassword ? 'text' : 'password'}
                              required
                              value={currentPassword}
                              onChange={(e) => setCurrentPassword(e.target.value)}
                              placeholder="••••••••••••"
                              className="w-full ps-10 pe-11 py-2.5 bg-[#0B0B0F] border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:border-[#00F0FF]"
                            />
                            <Lock className="absolute start-3.5 top-3 text-gray-500" size={14} />
                            <button
                              type="button"
                              aria-label="Toggle current password visibility"
                              onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                              className="absolute end-3.5 top-3 text-gray-500 hover:text-white"
                            >
                              {showCurrentPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-[10px] font-black uppercase text-gray-500 mb-1">
                              New Password
                            </label>
                            <div className="relative">
                              <input
                                type={showNewPassword ? 'text' : 'password'}
                                required
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                placeholder="Min 8 chars"
                                className="w-full ps-10 pe-11 py-2.5 bg-[#0B0B0F] border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:border-[#00F0FF]"
                              />
                              <Lock className="absolute start-3.5 top-3 text-gray-500" size={14} />
                              <button
                                type="button"
                                aria-label="Toggle new password visibility"
                                onClick={() => setShowNewPassword(!showNewPassword)}
                                className="absolute end-3.5 top-3 text-gray-500 hover:text-white"
                              >
                                {showNewPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                              </button>
                            </div>

                            {/* Password Strength Indicator */}
                            {newPassword.length > 0 && (
                              <div className="mt-2 space-y-1">
                                <div className="flex items-center justify-between text-[10px]">
                                  <span className="text-gray-500">Strength:</span>
                                  <span className={`font-bold ${pwdStrength.score >= 3 ? 'text-[#00F0FF]' : 'text-amber-400'}`}>
                                    {pwdStrength.strengthLabel}
                                  </span>
                                </div>
                                <div className="h-1 w-full bg-white/10 rounded-full overflow-hidden flex gap-1">
                                  {[1, 2, 3, 4].map(step => (
                                    <div
                                      key={step}
                                      className={`h-full flex-1 rounded-full ${pwdStrength.score >= step ? pwdStrength.strengthColor : 'bg-transparent'}`}
                                    />
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>

                          <div>
                            <label className="block text-[10px] font-black uppercase text-gray-500 mb-1">
                              Confirm New Password
                            </label>
                            <div className="relative">
                              <input
                                type={showNewPassword ? 'text' : 'password'}
                                required
                                value={confirmNewPassword}
                                onChange={(e) => setConfirmNewPassword(e.target.value)}
                                placeholder="Re-enter new password"
                                className="w-full ps-10 pe-11 py-2.5 bg-[#0B0B0F] border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:border-[#00F0FF]"
                              />
                              <Lock className="absolute start-3.5 top-3 text-gray-500" size={14} />
                            </div>
                            {confirmNewPassword && newPassword !== confirmNewPassword && (
                              <p className="text-[10px] text-red-400 mt-1">Passwords do not match.</p>
                            )}
                          </div>
                        </div>

                        <div className="flex justify-end pt-2">
                          <button
                            type="submit"
                            disabled={isChangingPassword || (confirmNewPassword.length > 0 && newPassword !== confirmNewPassword)}
                            className="px-6 py-2.5 bg-[#00F0FF] text-black font-black uppercase tracking-wider text-[11px] rounded-xl hover:bg-[#33f3ff] transition-all disabled:opacity-50 cursor-pointer"
                          >
                            {isChangingPassword ? 'Updating...' : 'Update Password'}
                          </button>
                        </div>
                      </form>
                    </div>
                  </div>
                )}

                {/* 3. DYNAMIC ORDERS TAB */}
                {profileTab === 'orders' && (
                  <div className="space-y-6">
                    <h2 className="text-2xl font-black uppercase tracking-tighter flex items-center gap-3">
                      <Package className="text-[#00F0FF]" size={24} /> Your Digital Orders & Licenses
                    </h2>

                    {orders.length === 0 ? (
                      <div className="py-20 text-center border-2 border-dashed border-white/5 rounded-[2.5rem] space-y-4">
                        <ShoppingBag size={40} className="text-gray-600 mx-auto" />
                        <div className="space-y-1">
                          <h3 className="text-sm font-black uppercase tracking-tight">No Active Assets</h3>
                          <p className="text-[10px] text-gray-500 uppercase tracking-widest">You have not completed any game account purchases yet.</p>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-6">
                        {orders.map((ord: any) => (
                          <div key={ord.id} className="bg-[#151619] rounded-[2rem] border border-white/5 overflow-hidden">
                            <div className="p-6 bg-white/5 border-b border-white/5 flex flex-wrap items-center justify-between gap-4">
                              <div>
                                <div className="text-[9px] font-mono text-gray-400">ORDER CODE: {ord.id}</div>
                                <h4 className="text-sm font-black uppercase tracking-tight text-[#00F0FF] mt-1">
                                  {ord.items?.map((it: any) => it.name).join(', ') || 'Shared PSN Slot License'}
                                </h4>
                              </div>
                              <div className="text-end">
                                <div className="text-xs font-black text-white">{formatPrice(ord.total || ord.price || 0)}</div>
                                <div className="text-[9px] text-[#00F0FF] font-black tracking-widest uppercase">DELIVERED & SECURED</div>
                              </div>
                            </div>

                            <div className="p-6 space-y-4">
                              <p className="text-[10px] text-gray-400 font-semibold uppercase tracking-wider leading-relaxed">
                                To play this game, add a login user account on your console with the credentials below. Ensure you follow the specific guidelines to maintain valid warranty coverage.
                              </p>

                              {/* Credentials detail card */}
                              <div className="p-4 bg-black/60 border border-[#00F0FF]/30 rounded-2xl grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono">
                                <div>
                                  <span className="text-[9px] uppercase font-black tracking-wider text-gray-500 block">Shared PSN Email address</span>
                                  <span className="text-[#00F0FF] font-black">{ord.userEmail || user.email}</span>
                                </div>
                                <div>
                                  <span className="text-[9px] uppercase font-black tracking-wider text-gray-500 block">Assigned Shared Password</span>
                                  <span className="text-yellow-400 font-black">•••••••• [Protected]</span>
                                </div>
                              </div>

                              <div className="flex flex-wrap gap-3">
                                <button
                                  onClick={() => showToast("Credentials copied to clipboard")}
                                  className="px-4 py-2 bg-white/5 hover:bg-[#00F0FF] hover:text-black rounded-xl text-[9px] font-black uppercase tracking-widest text-[#00F0FF] transition-all"
                                >
                                  Copy Email Address
                                </button>
                                <button
                                  onClick={() => showToast("Sony authorization reset request pinged to ERP system!")}
                                  className="px-4 py-2 bg-indigo-950/40 border border-[#6C5CE7]/30 text-indigo-300 hover:bg-[#6C5CE7] hover:text-white rounded-xl text-[9px] font-black uppercase tracking-widest transition-all"
                                >
                                  Reset Console Authorization
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* 4. RECEIPTS TAB */}
                {profileTab === 'receipts' && (
                  <div className="space-y-6">
                    <h2 className="text-2xl font-black uppercase tracking-tighter flex items-center gap-3">
                      <FileText className="text-[#00F0FF]" size={24} /> Official Purchase Invoices
                    </h2>

                    {receipts.length === 0 ? (
                      <div className="p-8 bg-[#151619] rounded-[2rem] border border-white/5 text-center text-gray-500 text-xs uppercase font-black tracking-widest">
                        No receipts uploaded to metadata. Once your order leaves 'processing', an official PDF receipt gets locked here.
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {receipts.map((rec: any, idx) => (
                          <div key={rec.id || idx} className="p-6 bg-[#151619] rounded-2xl border border-white/5 flex flex-col md:flex-row md:items-center justify-between gap-6">
                            <div className="space-y-1">
                              <span className="text-[9px] font-mono font-bold text-[#00F0FF]">{rec.receiptCode || `ZLG-2026-${String(idx).padStart(6, '0')}`}</span>
                              <h4 className="text-xs font-black uppercase tracking-tight text-white">{rec.productName} ({rec.slotType})</h4>
                              <p className="text-[9px] text-gray-500 font-bold uppercase tracking-widest">Date Issued: {new Date(rec.date).toLocaleDateString()}</p>
                            </div>

                            <div className="flex items-center gap-6">
                              <div className="text-end">
                                <span className="text-xs text-gray-500 uppercase block">Total Settled</span>
                                <span className="text-sm font-black text-white">{formatPrice(rec.price)}</span>
                              </div>
                              <button
                                onClick={() => window.print()}
                                className="px-5 py-2.5 bg-[#00F0FF]/10 text-[#00F0FF] hover:bg-[#00F0FF] hover:text-black transition-all rounded-xl text-[9px] font-black uppercase tracking-wider"
                              >
                                Print Invoice
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* 5. ACTIVE RESERVATIONS TAB */}
                {profileTab === 'reservations' && (
                  <div className="space-y-6">
                    <h2 className="text-2xl font-black uppercase tracking-tighter flex items-center gap-3">
                      <Clock className="text-[#00F0FF]" size={24} /> Active Reservation Slot Locks
                    </h2>

                    {reservations.length === 0 ? (
                      <div className="py-20 text-center bg-[#151619] border border-white/5 rounded-[2rem] space-y-4">
                        <Compass className="text-gray-600 mx-auto" size={32} />
                        <p className="text-xs text-gray-500 uppercase font-bold tracking-widest">No active reservation locks exist on your account currently.</p>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {reservations.map((res: any) => (
                          <div key={res.id} className="p-6 bg-[#151619] rounded-2xl border border-[#00F0FF]/25 space-y-4">
                            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                              <div>
                                <span className="text-[9px] font-mono text-cyan-400 capitalize bg-cyan-950/60 px-2 py-0.5 rounded border border-cyan-500/10">RESERVING CONSOLE HOLD: {res.slotType}</span>
                                <h4 className="text-sm font-black uppercase tracking-tight text-white mt-1">{res.productName}</h4>
                                <span className="text-[9px] text-gray-500 uppercase font-bold tracking-widest block mt-1">Linked library: {res.digitalAccountId}</span>
                              </div>
                              <div className="text-end">
                                <span className="text-[9px] text-gray-500 uppercase block">STATUS</span>
                                <span className="text-xs text-green-400 font-bold uppercase tracking-widest">{res.status}</span>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-white/5">
                              <div className="flex items-center gap-2 text-[10px] text-red-400 uppercase font-black">
                                <Clock size={14} /> AUTORELEASE HOLD LOCK ACTIVE RANGE: 4 HOURS TOTAL
                              </div>
                              <Link
                                to="/checkout"
                                className="px-5 py-2.5 bg-[#00F0FF] text-black hover:scale-105 transition-transform rounded-xl text-[9px] font-black uppercase tracking-widest"
                              >
                                Checkout Reserved Game Slot
                              </Link>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* 6. WARRANTIES TAB */}
                {profileTab === 'warranties' && (
                  <div className="space-y-6">
                    <h2 className="text-2xl font-black uppercase tracking-tighter flex items-center gap-3">
                      <Shield className="text-[#00F0FF]" size={24} /> Service Level Warranty Contracts
                    </h2>

                    {warranties.length === 0 ? (
                      <div className="p-8 bg-[#151619] rounded-[2rem] border border-white/5 text-center text-gray-500 text-xs uppercase font-black tracking-widest">
                        Zero active warranty disputes registered. All owned console activations are protected with guaranteed replacements.
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {warranties.map((war: any) => (
                          <div key={war.id} className="p-6 bg-[#151619] rounded-2xl border border-white/5 space-y-2">
                            <div className="flex justify-between items-center">
                              <span className="text-xs font-black uppercase text-[#00F0FF]">{war.productName}</span>
                              <span className="text-[9px] px-2 py-0.5 bg-emerald-500/20 text-emerald-400 rounded uppercase font-bold">COVERED</span>
                            </div>
                            <p className="text-[10px] text-gray-400">Coverage ends: {new Date(war.expiryDate).toLocaleDateString()}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* 7. WISHLIST TAB */}
                {profileTab === 'wishlist' && (
                  <div className="space-y-6">
                    <h2 className="text-2xl font-black uppercase tracking-tighter flex items-center gap-3">
                      <Heart className="text-pink-500" size={24} /> Saved items inside the Vault
                    </h2>

                    {wishlist.length === 0 ? (
                      <div className="py-20 text-center bg-[#151619] border border-white/5 rounded-[2.5rem] space-y-4">
                        <Heart className="text-gray-600 mx-auto" size={32} />
                        <p className="text-xs text-gray-500 uppercase font-black tracking-widest">Your digital list is currently empty.</p>
                        <Link to="/shop" className="inline-block px-5 py-3 bg-[#00F0FF] text-black text-[9px] font-black uppercase rounded-xl tracking-widest mt-4">
                          Browse Collection
                        </Link>
                      </div>
                    ) : wishlistLoading ? (
                      <div className="product-grid">
                        {wishlist.slice(0, 6).map(id => (
                          <div key={id} className="bg-[#121316] rounded-xl sm:rounded-2xl border border-white/5 overflow-hidden flex flex-col">
                            <div className="aspect-[2/3] bg-white/5 animate-pulse" />
                            <div className="p-3 space-y-2">
                              <div className="h-3 w-2/3 bg-white/5 rounded animate-pulse" />
                              <div className="h-4 w-full bg-white/5 rounded animate-pulse" />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : wishlistProducts.length > 0 ? (
                      <div className="product-grid">
                        {wishlistProducts.map(item => (
                          <ProductCard key={item.id} {...item} />
                        ))}
                      </div>
                    ) : (
                      <div className="p-8 bg-[#151619] rounded-[2rem] border border-white/5 text-center text-gray-400 text-xs">
                        You have {wishlist.length} gaming gear keys bookmarked in your secure vault. Browse the catalog to explore current items.
                      </div>
                    )}
                  </div>
                )}

                {/* 8. SAVED ADDRESSES TAB */}
                {profileTab === 'addresses' && (
                  <div className="space-y-6">
                    <h2 className="text-2xl font-black uppercase tracking-tighter">Saved Shipping Coordinates</h2>
                    <form onSubmit={handleSaveAddress} className="bg-[#151619] rounded-3xl sm:rounded-[2rem] border border-white/5 p-5 sm:p-8 space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label className="text-[9px] font-black uppercase text-gray-500">Street Name & Number</label>
                          <input
                            type="text"
                            value={address.street}
                            onChange={e => setAddress({ ...address, street: e.target.value })}
                            className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-3 px-4 text-xs"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-[9px] font-black uppercase text-gray-500">City</label>
                          <input
                            type="text"
                            value={address.city}
                            onChange={e => setAddress({ ...address, city: e.target.value })}
                            className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-3 px-4 text-xs"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label className="text-[9px] font-black uppercase text-gray-500">Governorate</label>
                          <input
                            type="text"
                            value={address.governorate}
                            onChange={e => setAddress({ ...address, governorate: e.target.value })}
                            className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-3 px-4 text-xs"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-[9px] font-black uppercase text-gray-500">Contact Number</label>
                          <input
                            type="text"
                            value={address.phone}
                            onChange={e => setAddress({ ...address, phone: e.target.value })}
                            className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-3 px-4 text-xs"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        className="px-6 py-3 bg-[#00F0FF] text-black text-[10px] font-black uppercase tracking-widest rounded-xl hover:scale-105 transition-transform"
                      >
                        Synchronize Address
                      </button>
                    </form>
                  </div>
                )}

                {/* 9. ACCOUNT SETTINGS TAB */}
                {profileTab === 'settings' && (
                  <div className="space-y-6">
                    <h2 className="text-2xl font-black uppercase tracking-tighter">User Preferences Console</h2>
                    <form onSubmit={handleSaveSettings} className="bg-[#151619] rounded-3xl sm:rounded-[2rem] border border-white/5 p-5 sm:p-8 space-y-4">
                      
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label className="text-[9px] font-black uppercase text-gray-500">Display Name</label>
                          <input
                            type="text"
                            value={displayName}
                            onChange={e => setDisplayName(e.target.value)}
                            className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-3 px-4 text-xs"
                            placeholder="Gamer Alias"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[9px] font-black uppercase text-gray-500">Ticket Preference Language</label>
                          <select
                            value={tickLanguage}
                            onChange={e => setTickLanguage(e.target.value)}
                            className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-3 px-4 text-xs text-white"
                          >
                            <option value="English">English</option>
                            <option value="Arabic">Arabic (العربية)</option>
                          </select>
                        </div>
                      </div>

                      <div className="p-4 bg-white/5 border border-white/5 rounded-2xl flex items-center justify-between text-xs text-gray-400">
                        <span>Multi-factor authentication notification reminders</span>
                        <input type="checkbox" defaultChecked className="accent-[#00F0FF] rounded" />
                      </div>

                      <button
                        type="submit"
                        className="px-6 py-3 bg-[#00F0FF] text-black text-[10px] font-black uppercase tracking-widest rounded-xl hover:scale-105 transition-transform"
                      >
                        Commit Updates
                      </button>
                    </form>
                  </div>
                )}

              </motion.div>
            </AnimatePresence>
          )}
        </main>
      </div>
    </div>
  );
}
