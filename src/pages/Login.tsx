import React, { useEffect, useState, useRef, useTransition } from 'react';
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  sendPasswordResetEmail, 
  sendEmailVerification,
  updateProfile, 
  signOut,
  reload,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  ConfirmationResult,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  confirmPasswordReset,
  verifyPasswordResetCode
} from 'firebase/auth';
import { doc, setDoc, getDoc } from 'firebase/firestore';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { 
  LogIn, UserPlus, KeyRound, Mail, Lock, User as UserIcon, 
  Phone, Eye, EyeOff, ShieldCheck, CheckCircle2, AlertCircle, 
  ArrowLeft, RefreshCw, Smartphone, Send, Clock, ShieldAlert,
  Sparkles, Check, X
} from 'lucide-react';

import { auth, db } from '../firebase';
import { useAuth } from '../App';
import Logo from '../components/Logo';
import { mapAuthError } from '../lib/authErrors';
import { validateAndFormatPhone } from '../lib/phoneValidation';
import { evaluatePasswordStrength } from '../lib/passwordValidation';

type AuthMode = 'login' | 'register' | 'forgot' | 'verify-email' | 'verify-phone' | 'reset-password';

export default function Login() {
  const { user, showToast } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // Mode from URL params or default
  const initialMode = (searchParams.get('mode') as AuthMode) || 'login';
  const oobCode = searchParams.get('oobCode');

  const [mode, setMode] = useState<AuthMode>(() => {
    if (oobCode && searchParams.get('mode') === 'reset') return 'reset-password';
    return initialMode;
  });

  // State management
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Async & UI states
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  
  // Verification states
  const [emailCooldown, setEmailCooldown] = useState(0);
  const [phoneCooldown, setPhoneCooldown] = useState(0);
  const [otpCode, setOtpCode] = useState('');
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
  const [phoneToVerify, setPhoneToVerify] = useState('');

  // Password reset code validation
  const [resetEmail, setResetEmail] = useState<string | null>(null);
  const [resetCodeValid, setResetCodeValid] = useState<boolean | null>(null);

  // Refs for anti-duplicate submissions and reCAPTCHA
  const isSubmittingRef = useRef(false);
  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);
  const cooldownTimerRef = useRef<any>(null);

  // Evaluate password strength in real-time
  const pwdStrength = evaluatePasswordStrength(password);

  // If user is already verified and logged in, redirect to profile unless explicitly in verify state
  useEffect(() => {
    if (user && mode === 'login') {
      navigate('/profile');
    } else if (user && !user.emailVerified && mode !== 'verify-email' && mode !== 'verify-phone') {
      // If unverified user lands here, offer email verification state
      // setMode('verify-email');
    }
  }, [user, navigate, mode]);

  // Handle URL oobCode for password reset
  useEffect(() => {
    if (oobCode && mode === 'reset-password') {
      verifyPasswordResetCode(auth, oobCode)
        .then((userEmail) => {
          setResetEmail(userEmail);
          setResetCodeValid(true);
        })
        .catch((err) => {
          console.warn('Invalid reset code:', err);
          setResetCodeValid(false);
          setErrorMsg('The password reset link has expired or has already been used. Please request a new one.');
        });
    }
  }, [oobCode, mode]);

  // Email resend cooldown countdown
  useEffect(() => {
    if (emailCooldown > 0) {
      const timer = setTimeout(() => setEmailCooldown(prev => prev - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [emailCooldown]);

  // Phone resend cooldown countdown
  useEffect(() => {
    if (phoneCooldown > 0) {
      const timer = setTimeout(() => setPhoneCooldown(prev => prev - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [phoneCooldown]);

  // Clean up reCAPTCHA on unmount
  useEffect(() => {
    return () => {
      if (recaptchaVerifierRef.current) {
        try {
          recaptchaVerifierRef.current.clear();
        } catch (e) {}
      }
    };
  }, []);

  // ==========================================
  // 1. EMAIL & PASSWORD LOGIN
  // ==========================================
  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current || loading) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setErrorMsg('Please enter both your email address and password.');
      return;
    }

    isSubmittingRef.current = true;
    setLoading(true);

    try {
      // Configure session persistence based on "Remember Me"
      await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);

      const credential = await signInWithEmailAndPassword(auth, cleanEmail, password);
      
      // Check if account is disabled in Firestore
      try {
        const userDoc = await getDoc(doc(db, 'users', credential.user.uid));
        if (userDoc.exists()) {
          const uData = userDoc.data();
          if (uData.accountStatus === 'DISABLED' || uData.disabled === true) {
            await signOut(auth);
            setErrorMsg('This account has been disabled by administration. Please contact ZeroLag support.');
            isSubmittingRef.current = false;
            setLoading(false);
            return;
          }
        }
      } catch (checkErr) {
        console.warn('Profile status lookup note:', checkErr);
      }

      showToast('Welcome back to ZeroLag Games!');
      
      // If email is not verified, warn customer but let them navigate or verify
      if (!credential.user.emailVerified) {
        showToast('Tip: Please verify your email address to unlock full security privileges.');
      }

      navigate('/profile');
    } catch (err: any) {
      console.error('Login error:', err);
      setErrorMsg(mapAuthError(err));
    } finally {
      isSubmittingRef.current = false;
      setLoading(false);
    }
  };

  // ==========================================
  // 2. CUSTOMER REGISTRATION
  // ==========================================
  const handleEmailRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current || loading) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.trim();

    // 1. Validation
    if (!cleanName) {
      setErrorMsg('Please enter your full name.');
      return;
    }

    if (!cleanEmail || !cleanEmail.includes('@') || !cleanEmail.includes('.')) {
      setErrorMsg('Please provide a valid email address.');
      return;
    }

    // Validate phone number
    const phoneVal = validateAndFormatPhone(cleanPhone);
    if (!phoneVal.isValid) {
      setErrorMsg(phoneVal.error || 'Please enter a valid phone number (e.g. 01012345678).');
      return;
    }

    if (!pwdStrength.isValid) {
      setErrorMsg('Password must be at least 8 characters and include both letters and numbers/symbols.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMsg('Password confirmation does not match.');
      return;
    }

    isSubmittingRef.current = true;
    setLoading(true);

    try {
      // 1. Create Firebase Auth user
      const result = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      
      // 2. Update Display Name
      await updateProfile(result.user, {
        displayName: cleanName
      });

      // 3. Send verification email immediately
      try {
        await sendEmailVerification(result.user);
        setEmailCooldown(60);
      } catch (emailErr) {
        console.warn('Initial verification email note:', emailErr);
      }

      // 4. Save Customer Profile to Firestore
      const now = new Date().toISOString();
      const userRef = doc(db, 'users', result.user.uid);
      const isOwnerEmail = cleanEmail === 'zerolag0000@gmail.com' || cleanEmail === 'osamashsgshfff@gmail.com';

      try {
        await setDoc(userRef, {
          uid: result.user.uid,
          displayName: cleanName,
          fullName: cleanName,
          email: cleanEmail,
          phoneNumber: phoneVal.formattedNumber,
          role: isOwnerEmail ? 'OWNER' : 'CUSTOMER',
          accountStatus: 'ACTIVE',
          emailVerified: false,
          phoneVerified: false,
          createdAt: now
        }, { merge: true });
      } catch (profileDocErr) {
        console.warn('User profile document creation note:', profileDocErr);
      }

      // Save to CRM /customers
      try {
        const custRef = doc(db, 'customers', result.user.uid);
        await setDoc(custRef, {
          id: result.user.uid,
          fullName: cleanName,
          email: cleanEmail,
          phoneNumber: phoneVal.formattedNumber,
          whatsApp: phoneVal.formattedNumber,
          totalSpending: 0,
          orderCount: 0,
          createdAt: now
        }, { merge: true });
      } catch (custDocErr) {
        console.warn('Customer record creation note:', custDocErr);
      }

      showToast('Account created successfully! Verification email dispatched.');
      setPhoneToVerify(phoneVal.formattedNumber);
      setMode('verify-email');
    } catch (err: any) {
      console.error('Registration error:', err);
      setErrorMsg(mapAuthError(err));
    } finally {
      isSubmittingRef.current = false;
      setLoading(false);
    }
  };

  // ==========================================
  // 3. EMAIL VERIFICATION ACTIONS
  // ==========================================
  const handleResendEmailVerification = async () => {
    if (emailCooldown > 0 || !auth.currentUser) return;
    setLoading(true);
    setErrorMsg(null);

    try {
      await sendEmailVerification(auth.currentUser);
      setEmailCooldown(60);
      setSuccessMsg('A new verification link has been sent to ' + auth.currentUser.email);
      showToast('Verification email resent!');
    } catch (err: any) {
      console.error('Resend verification email error:', err);
      setErrorMsg(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleRefreshEmailStatus = async () => {
    if (!auth.currentUser) return;
    setLoading(true);
    setErrorMsg(null);

    try {
      await reload(auth.currentUser);
      if (auth.currentUser.emailVerified) {
        showToast('Email verified successfully! Profile unlocked.');
        setSuccessMsg('Your email is now verified!');
        // Update firestore profile
        try {
          await setDoc(doc(db, 'users', auth.currentUser.uid), {
            emailVerified: true,
            updatedAt: new Date().toISOString()
          }, { merge: true });
        } catch (e) {}

        setTimeout(() => {
          navigate('/profile');
        }, 1200);
      } else {
        setErrorMsg('Email is not verified yet. Please click the link inside the email sent to ' + auth.currentUser.email);
      }
    } catch (err: any) {
      console.error('Reload auth error:', err);
      setErrorMsg(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  // ==========================================
  // 4. PHONE VERIFICATION (SMS OTP)
  // ==========================================
  const setupRecaptcha = () => {
    if (!recaptchaVerifierRef.current) {
      recaptchaVerifierRef.current = new RecaptchaVerifier(auth, 'recaptcha-container', {
        size: 'invisible',
        callback: () => {
          // reCAPTCHA solved
        },
        'expired-callback': () => {
          setErrorMsg('reCAPTCHA expired. Please try requesting OTP again.');
        }
      });
    }
    return recaptchaVerifierRef.current;
  };

  const handleSendPhoneOtp = async () => {
    if (phoneCooldown > 0 || !phoneToVerify) return;
    setLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const appVerifier = setupRecaptcha();
      const confirmation = await signInWithPhoneNumber(auth, phoneToVerify, appVerifier);
      setConfirmationResult(confirmation);
      setPhoneCooldown(60);
      setSuccessMsg(`SMS verification code sent to ${phoneToVerify}`);
      showToast('SMS verification code sent!');
    } catch (err: any) {
      console.error('Phone OTP error:', err);
      if (err.code === 'auth/operation-not-allowed') {
        setErrorMsg('Phone Authentication is not enabled yet in Firebase Console. You can complete email verification first.');
      } else {
        setErrorMsg(mapAuthError(err));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmationResult || !otpCode.trim()) {
      setErrorMsg('Please enter the 6-digit verification code.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    try {
      await confirmationResult.confirm(otpCode.trim());
      showToast('Phone number verified successfully!');
      
      // Update Firestore user document
      if (auth.currentUser) {
        await setDoc(doc(db, 'users', auth.currentUser.uid), {
          phoneVerified: true,
          phoneNumber: phoneToVerify,
          updatedAt: new Date().toISOString()
        }, { merge: true });
      }

      setMode('verify-email');
    } catch (err: any) {
      console.error('Verify OTP error:', err);
      setErrorMsg(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  // ==========================================
  // 5. FORGOT PASSWORD REQUEST
  // ==========================================
  const handlePasswordResetRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current || loading) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMsg('Please enter a valid email address to receive the password recovery link.');
      return;
    }

    isSubmittingRef.current = true;
    setLoading(true);

    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setSuccessMsg(`If an account exists for ${cleanEmail}, a secure password reset link has been dispatched to your inbox.`);
      showToast('Password recovery email dispatched!');
    } catch (err: any) {
      console.error('Password reset error:', err);
      // For security, do not expose whether email exists
      if (err.code === 'auth/user-not-found') {
        setSuccessMsg(`If an account exists for ${cleanEmail}, a secure password reset link has been dispatched to your inbox.`);
      } else {
        setErrorMsg(mapAuthError(err));
      }
    } finally {
      isSubmittingRef.current = false;
      setLoading(false);
    }
  };

  // ==========================================
  // 6. CONFIRM PASSWORD RESET (From Action Link)
  // ==========================================
  const handleConfirmPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oobCode || isSubmittingRef.current || loading) return;
    setErrorMsg(null);

    if (!pwdStrength.isValid) {
      setErrorMsg('New password must be at least 8 characters and satisfy strength requirements.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    isSubmittingRef.current = true;
    setLoading(true);

    try {
      await confirmPasswordReset(auth, oobCode, password);
      showToast('Password successfully updated! You can now log in.');
      setSuccessMsg('Your password has been securely reset. Please log in with your new credentials.');
      setTimeout(() => {
        setMode('login');
      }, 2000);
    } catch (err: any) {
      console.error('Confirm reset error:', err);
      setErrorMsg(mapAuthError(err));
    } finally {
      isSubmittingRef.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[85vh] flex items-center justify-center px-4 py-12 relative overflow-hidden">
      {/* Background aesthetic glow */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-gradient-to-tr from-[#00F0FF]/10 to-[#6C5CE7]/10 rounded-full blur-[120px] pointer-events-none -z-10" />

      {/* Hidden reCAPTCHA container for Phone Auth */}
      <div id="recaptcha-container"></div>

      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="w-full max-w-md bg-[#151619]/90 backdrop-blur-xl border border-white/10 rounded-3xl p-5 sm:p-8 lg:p-10 shadow-[0_0_50px_rgba(0,0,0,0.6)] relative z-10"
      >
        {/* Top Header */}
        <div className="text-center mb-8">
          <div className="flex justify-center mb-4">
            <Logo />
          </div>
          <h2 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-white">
            {mode === 'login' && 'Account Login'}
            {mode === 'register' && 'Create Gamer Account'}
            {mode === 'forgot' && 'Reset Password'}
            {mode === 'verify-email' && 'Verify Your Email'}
            {mode === 'verify-phone' && 'Verify Phone Number'}
            {mode === 'reset-password' && 'Set New Password'}
          </h2>
          <p className="text-xs text-gray-400 mt-1">
            {mode === 'login' && 'Sign in to access your digital games, licenses & warranties'}
            {mode === 'register' && 'Join ZeroLag Games Store for instant digital delivery'}
            {mode === 'forgot' && 'Enter your email to receive recovery instructions'}
            {mode === 'verify-email' && 'Secure your account with email confirmation'}
            {mode === 'verify-phone' && 'Enter SMS one-time passcode'}
            {mode === 'reset-password' && `Setting new password for ${resetEmail || 'your account'}`}
          </p>
        </div>

        {/* Dynamic Error & Success Alerts */}
        <AnimatePresence mode="wait">
          {errorMsg && (
            <motion.div 
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-start gap-3"
            >
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <div className="leading-relaxed break-words">{errorMsg}</div>
            </motion.div>
          )}

          {successMsg && (
            <motion.div 
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mb-6 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs flex items-start gap-3"
            >
              <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
              <div className="leading-relaxed break-words">{successMsg}</div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ==========================================
            VIEW 1: LOGIN FORM
        ========================================== */}
        {mode === 'login' && (
          <form onSubmit={handleEmailLogin} className="space-y-5">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full ps-10 pe-4 py-3 bg-[#0B0B0F] border border-white/10 rounded-xl text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#00F0FF] focus:ring-1 focus:ring-[#00F0FF] transition-all"
                />
                <Mail className="absolute start-3.5 top-3.5 text-gray-500" size={16} />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-400">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => { setErrorMsg(null); setSuccessMsg(null); setMode('forgot'); }}
                  className="text-[11px] text-[#00F0FF] hover:underline transition-colors"
                >
                  Forgot Password?
                </button>
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full ps-10 pe-11 py-3 bg-[#0B0B0F] border border-white/10 rounded-xl text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#00F0FF] focus:ring-1 focus:ring-[#00F0FF] transition-all"
                />
                <Lock className="absolute start-3.5 top-3.5 text-gray-500" size={16} />
                <button
                  type="button"
                  aria-label="Toggle password visibility"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute end-3.5 top-3.5 text-gray-500 hover:text-white transition-colors"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded bg-[#0B0B0F] border-white/20 text-[#00F0FF] focus:ring-[#00F0FF] focus:ring-offset-0"
                />
                <span className="text-xs text-gray-400">Keep me logged in</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 bg-[#00F0FF] text-black font-black uppercase tracking-wider text-xs rounded-xl shadow-[0_0_20px_rgba(0,240,255,0.3)] hover:shadow-[0_0_30px_rgba(0,240,255,0.5)] hover:bg-[#33f3ff] transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <LogIn size={15} />
                  <span>Sign In</span>
                </>
              )}
            </button>

            <div className="pt-4 text-center border-t border-white/5">
              <p className="text-xs text-gray-400">
                Don't have an account yet?{' '}
                <button
                  type="button"
                  onClick={() => { setErrorMsg(null); setSuccessMsg(null); setMode('register'); }}
                  className="text-[#00F0FF] font-bold hover:underline ms-1"
                >
                  Register here
                </button>
              </p>
            </div>
          </form>
        )}

        {/* ==========================================
            VIEW 2: REGISTRATION FORM
        ========================================== */}
        {mode === 'register' && (
          <form onSubmit={handleEmailRegister} className="space-y-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1">
                Full Name
              </label>
              <div className="relative">
                <input
                  type="text"
                  required
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ahmed Hassan"
                  className="w-full ps-10 pe-4 py-2.5 bg-[#0B0B0F] border border-white/10 rounded-xl text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#00F0FF] focus:ring-1 focus:ring-[#00F0FF] transition-all"
                />
                <UserIcon className="absolute start-3.5 top-3 text-gray-500" size={16} />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1">
                Email Address
              </label>
              <div className="relative">
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full ps-10 pe-4 py-2.5 bg-[#0B0B0F] border border-white/10 rounded-xl text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#00F0FF] focus:ring-1 focus:ring-[#00F0FF] transition-all"
                />
                <Mail className="absolute start-3.5 top-3 text-gray-500" size={16} />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1">
                Mobile Number (Egypt / International)
              </label>
              <div className="relative">
                <input
                  type="tel"
                  required
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="01012345678 or +201012345678"
                  className="w-full ps-10 pe-4 py-2.5 bg-[#0B0B0F] border border-white/10 rounded-xl text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#00F0FF] focus:ring-1 focus:ring-[#00F0FF] transition-all"
                />
                <Phone className="absolute start-3.5 top-3 text-gray-500" size={16} />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 8 chars, mixed case & numbers"
                  className="w-full ps-10 pe-11 py-2.5 bg-[#0B0B0F] border border-white/10 rounded-xl text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#00F0FF] focus:ring-1 focus:ring-[#00F0FF] transition-all"
                />
                <Lock className="absolute start-3.5 top-3 text-gray-500" size={16} />
                <button
                  type="button"
                  aria-label="Toggle password visibility"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute end-3.5 top-3 text-gray-500 hover:text-white transition-colors"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>

              {/* Real-time Password Strength Meter */}
              {password.length > 0 && (
                <div className="mt-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-gray-400">Strength:</span>
                    <span className={`font-bold ${pwdStrength.score >= 3 ? 'text-[#00F0FF]' : pwdStrength.score === 2 ? 'text-yellow-400' : 'text-red-400'}`}>
                      {pwdStrength.strengthLabel}
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-white/10 rounded-full overflow-hidden flex gap-1">
                    {[1, 2, 3, 4].map((step) => (
                      <div 
                        key={step} 
                        className={`h-full flex-1 rounded-full transition-all duration-300 ${
                          pwdStrength.score >= step ? pwdStrength.strengthColor : 'bg-transparent'
                        }`}
                      />
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-1 text-[10px] text-gray-400 pt-1">
                    <span className={`flex items-center gap-1 ${pwdStrength.hasMinLength ? 'text-emerald-400' : 'text-gray-500'}`}>
                      {pwdStrength.hasMinLength ? <Check size={10} /> : <X size={10} />} 8+ characters
                    </span>
                    <span className={`flex items-center gap-1 ${pwdStrength.hasNumber || pwdStrength.hasSpecialChar ? 'text-emerald-400' : 'text-gray-500'}`}>
                      {pwdStrength.hasNumber || pwdStrength.hasSpecialChar ? <Check size={10} /> : <X size={10} />} Number or symbol
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1">
                Confirm Password
              </label>
              <div className="relative">
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full ps-10 pe-11 py-2.5 bg-[#0B0B0F] border border-white/10 rounded-xl text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#00F0FF] focus:ring-1 focus:ring-[#00F0FF] transition-all"
                />
                <Lock className="absolute start-3.5 top-3 text-gray-500" size={16} />
                <button
                  type="button"
                  aria-label="Toggle confirm password visibility"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute end-3.5 top-3 text-gray-500 hover:text-white transition-colors"
                >
                  {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {confirmPassword && password !== confirmPassword && (
                <p className="text-[10px] text-red-400 mt-1">Passwords do not match.</p>
              )}
            </div>

            <button
              type="submit"
              disabled={loading || (confirmPassword.length > 0 && password !== confirmPassword)}
              className="w-full py-3.5 mt-2 bg-[#00F0FF] text-black font-black uppercase tracking-wider text-xs rounded-xl shadow-[0_0_20px_rgba(0,240,255,0.3)] hover:shadow-[0_0_30px_rgba(0,240,255,0.5)] hover:bg-[#33f3ff] transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <UserPlus size={15} />
                  <span>Create Account</span>
                </>
              )}
            </button>

            <div className="pt-3 text-center border-t border-white/5">
              <p className="text-xs text-gray-400">
                Already registered?{' '}
                <button
                  type="button"
                  onClick={() => { setErrorMsg(null); setSuccessMsg(null); setMode('login'); }}
                  className="text-[#00F0FF] font-bold hover:underline ms-1"
                >
                  Sign in
                </button>
              </p>
            </div>
          </form>
        )}

        {/* ==========================================
            VIEW 3: FORGOT PASSWORD REQUEST
        ========================================== */}
        {mode === 'forgot' && (
          <form onSubmit={handlePasswordResetRequest} className="space-y-5">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">
                Registered Email Address
              </label>
              <div className="relative">
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full ps-10 pe-4 py-3 bg-[#0B0B0F] border border-white/10 rounded-xl text-sm text-white placeholder-gray-600 focus:outline-none focus:border-[#00F0FF] focus:ring-1 focus:ring-[#00F0FF] transition-all"
                />
                <Mail className="absolute start-3.5 top-3.5 text-gray-500" size={16} />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 bg-[#00F0FF] text-black font-black uppercase tracking-wider text-xs rounded-xl shadow-[0_0_20px_rgba(0,240,255,0.3)] hover:shadow-[0_0_30px_rgba(0,240,255,0.5)] hover:bg-[#33f3ff] transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <Send size={15} />
                  <span>Send Recovery Email</span>
                </>
              )}
            </button>

            <div className="pt-4 text-center border-t border-white/5">
              <button
                type="button"
                onClick={() => { setErrorMsg(null); setSuccessMsg(null); setMode('login'); }}
                className="inline-flex items-center gap-2 text-xs text-gray-400 hover:text-white transition-colors"
              >
                <ArrowLeft size={14} className="rtl:rotate-180" /> Back to Sign In
              </button>
            </div>
          </form>
        )}

        {/* ==========================================
            VIEW 4: DEDICATED EMAIL VERIFICATION STATE
        ========================================== */}
        {mode === 'verify-email' && (
          <div className="space-y-6 text-center">
            <div className="w-16 h-16 rounded-2xl bg-[#00F0FF]/10 border border-[#00F0FF]/30 mx-auto flex items-center justify-center text-[#00F0FF]">
              <Mail size={32} />
            </div>

            <div className="space-y-2">
              <h3 className="text-base font-black uppercase text-white">Check Your Inbox</h3>
              <p className="text-xs text-gray-300 leading-relaxed">
                We've sent a verification link to:
                <br />
                <span className="font-bold text-[#00F0FF]">{auth.currentUser?.email || email}</span>
              </p>
              <p className="text-[11px] text-gray-500">
                Click the confirmation link inside the email, then tap the button below.
              </p>
            </div>

            <div className="space-y-3 pt-2">
              <button
                type="button"
                onClick={handleRefreshEmailStatus}
                disabled={loading}
                className="w-full py-3.5 bg-[#00F0FF] text-black font-black uppercase tracking-wider text-xs rounded-xl shadow-[0_0_20px_rgba(0,240,255,0.3)] hover:shadow-[0_0_30px_rgba(0,240,255,0.5)] transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {loading ? (
                  <div className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <RefreshCw size={15} />
                    <span>I've Verified My Email</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleResendEmailVerification}
                disabled={loading || emailCooldown > 0}
                className="w-full py-3 bg-white/5 border border-white/10 text-white font-bold text-xs rounded-xl hover:bg-white/10 transition-all flex items-center justify-center gap-2 disabled:opacity-40"
              >
                {emailCooldown > 0 ? (
                  <>
                    <Clock size={14} className="text-gray-400" />
                    <span>Resend available in {emailCooldown}s</span>
                  </>
                ) : (
                  <>
                    <Send size={14} />
                    <span>Resend Verification Email</span>
                  </>
                )}
              </button>
            </div>

            <div className="pt-4 border-t border-white/5 flex items-center justify-between text-xs text-gray-400">
              <button
                type="button"
                onClick={() => navigate('/profile')}
                className="text-[#00F0FF] hover:underline"
              >
                Go to Profile
              </button>
              <button
                type="button"
                onClick={async () => {
                  await signOut(auth);
                  setMode('login');
                }}
                className="text-gray-500 hover:text-white"
              >
                Log Out
              </button>
            </div>
          </div>
        )}

        {/* ==========================================
            VIEW 5: PHONE NUMBER OTP VERIFICATION
        ========================================== */}
        {mode === 'verify-phone' && (
          <div className="space-y-5">
            <div className="text-center space-y-1">
              <div className="w-14 h-14 rounded-2xl bg-[#00F0FF]/10 border border-[#00F0FF]/30 mx-auto flex items-center justify-center text-[#00F0FF] mb-2">
                <Smartphone size={28} />
              </div>
              <p className="text-xs text-gray-300">
                Target phone number: <span className="text-[#00F0FF] font-bold">{phoneToVerify}</span>
              </p>
            </div>

            {!confirmationResult ? (
              <div className="space-y-4">
                <p className="text-xs text-gray-400 text-center">
                  Press Send Code to receive a 6-digit one-time passcode via SMS to confirm your device.
                </p>
                <button
                  type="button"
                  onClick={handleSendPhoneOtp}
                  disabled={loading || phoneCooldown > 0}
                  className="w-full py-3.5 bg-[#00F0FF] text-black font-black uppercase tracking-wider text-xs rounded-xl shadow-[0_0_20px_rgba(0,240,255,0.3)] hover:shadow-[0_0_30px_rgba(0,240,255,0.5)] transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {loading ? (
                    <div className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
                  ) : phoneCooldown > 0 ? (
                    <span>Resend in {phoneCooldown}s</span>
                  ) : (
                    <>
                      <Send size={15} />
                      <span>Send SMS Verification Code</span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <form onSubmit={handleVerifyPhoneOtp} className="space-y-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1.5 text-center">
                    Enter 6-Digit SMS Code
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    required
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    className="w-full text-center tracking-[0.4em] text-lg font-mono py-3 bg-[#0B0B0F] border border-white/10 rounded-xl text-white focus:outline-none focus:border-[#00F0FF]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading || otpCode.length !== 6}
                  className="w-full py-3.5 bg-[#00F0FF] text-black font-black uppercase tracking-wider text-xs rounded-xl shadow-[0_0_20px_rgba(0,240,255,0.3)] hover:shadow-[0_0_30px_rgba(0,240,255,0.5)] transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {loading ? (
                    <div className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <>
                      <ShieldCheck size={16} />
                      <span>Verify & Confirm Phone</span>
                    </>
                  )}
                </button>

                <div className="text-center pt-2">
                  <button
                    type="button"
                    onClick={handleSendPhoneOtp}
                    disabled={loading || phoneCooldown > 0}
                    className="text-xs text-[#00F0FF] hover:underline disabled:opacity-40"
                  >
                    {phoneCooldown > 0 ? `Resend SMS Code in ${phoneCooldown}s` : 'Resend SMS Code'}
                  </button>
                </div>
              </form>
            )}

            <div className="pt-4 text-center border-t border-white/5">
              <button
                type="button"
                onClick={() => setMode('verify-email')}
                className="text-xs text-gray-400 hover:text-white"
              >
                Skip for now
              </button>
            </div>
          </div>
        )}

        {/* ==========================================
            VIEW 6: SET NEW PASSWORD (From Link)
        ========================================== */}
        {mode === 'reset-password' && (
          <form onSubmit={handleConfirmPasswordReset} className="space-y-4">
            {resetCodeValid === false ? (
              <div className="text-center space-y-4">
                <p className="text-xs text-red-400">
                  This password reset link is invalid or expired.
                </p>
                <button
                  type="button"
                  onClick={() => setMode('forgot')}
                  className="py-2.5 px-4 bg-[#00F0FF] text-black font-bold text-xs rounded-xl"
                >
                  Request a New Link
                </button>
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1">
                    New Password
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min 8 chars"
                      className="w-full ps-10 pe-11 py-2.5 bg-[#0B0B0F] border border-white/10 rounded-xl text-sm text-white focus:outline-none focus:border-[#00F0FF]"
                    />
                    <Lock className="absolute start-3.5 top-3 text-gray-500" size={16} />
                    <button
                      type="button"
                      aria-label="Toggle new password visibility"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute end-3.5 top-3 text-gray-500 hover:text-white"
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1">
                    Confirm New Password
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full ps-10 pe-11 py-2.5 bg-[#0B0B0F] border border-white/10 rounded-xl text-sm text-white focus:outline-none focus:border-[#00F0FF]"
                    />
                    <Lock className="absolute start-3.5 top-3 text-gray-500" size={16} />
                    <button
                      type="button"
                      aria-label="Toggle confirm password visibility"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute end-3.5 top-3 text-gray-500 hover:text-white"
                    >
                      {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading || password !== confirmPassword}
                  className="w-full py-3.5 bg-[#00F0FF] text-black font-black uppercase tracking-wider text-xs rounded-xl shadow-[0_0_20px_rgba(0,240,255,0.3)] transition-all disabled:opacity-50"
                >
                  {loading ? 'Updating Password...' : 'Save New Password'}
                </button>
              </>
            )}

            <div className="pt-3 text-center border-t border-white/5">
              <button
                type="button"
                onClick={() => setMode('login')}
                className="text-xs text-gray-400 hover:text-white"
              >
                Return to Sign In
              </button>
            </div>
          </form>
        )}
      </motion.div>
    </div>
  );
}
