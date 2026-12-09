// pages/AuthPage.jsx
// Polished Patient & Admin Authentication Portal:
//   - Clean 2-mode switch: Sign In / Create Account (Forgot Password opens via link)
//   - Submitting Create Account transitions to a dedicated 6-digit OTP verification view
//   - Patient: Email+Password, Email OTP registration, Forgot Password OTP, Google Sign-In
//   - Admin:   Email+Password, Owner-Approval Email OTP registration, Forgot Password OTP

import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  User,
  UserCog,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import {
  getAuthConfig,
  loginUser,
  loginWithGoogle,
  requestForgotPasswordOtp,
  requestRegisterOtp,
  resendGoogleOtp,
  resetPasswordWithOtp,
  verifyGoogleOtp,
  verifyRegisterOtp,
} from '../services/api'
import { signInWithGoogleFirebase } from '../services/firebase'

function GoogleIcon() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  )
}

function OtpDigitBoxes({ value, onChange, disabled }) {
  const inputsRef = useRef([])
  const digits = Array.from({ length: 6 }, (_, i) => value[i] || '')

  function handleDigitChange(index, raw) {
    const clean = raw.replace(/\D/g, '')
    if (!clean) {
      const next = digits.map((d, i) => (i === index ? '' : d)).join('')
      onChange(next)
      return
    }
    // Support pasting full 6-digit code
    if (clean.length > 1) {
      const pasted = clean.slice(0, 6)
      onChange(pasted)
      const focusIdx = Math.min(pasted.length, 5)
      inputsRef.current[focusIdx]?.focus()
      return
    }
    const nextDigits = [...digits]
    nextDigits[index] = clean
    onChange(nextDigits.join(''))
    if (index < 5) {
      inputsRef.current[index + 1]?.focus()
    }
  }

  function handleKeyDown(index, e) {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputsRef.current[index - 1]?.focus()
    }
  }

  return (
    <div className="grid grid-cols-6 gap-2 sm:gap-2.5">
      {digits.map((digit, idx) => (
        <input
          key={idx}
          ref={(el) => {
            inputsRef.current[idx] = el
          }}
          type="text"
          inputMode="numeric"
          maxLength={6}
          disabled={disabled}
          value={digit}
          onChange={(e) => handleDigitChange(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          aria-label={`OTP digit ${idx + 1}`}
          className="h-12 sm:h-13 text-center font-mono text-lg sm:text-xl font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600 dark:focus:border-teal-400 transition-all"
        />
      ))}
    </div>
  )
}

export default function AuthPage({ defaultRole = 'patient', defaultMode = 'login' }) {
  const { isAuthenticated, loginSession } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  // view: 'login' | 'register' | 'register-otp' | 'forgot' | 'forgot-otp'
  const [role, setRole] = useState(defaultRole)
  const [view, setView] = useState(defaultMode === 'forgot' ? 'forgot' : defaultMode === 'register' ? 'register' : 'login')

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [otp, setOtp] = useState('')

  const [authConfig, setAuthConfig] = useState({
    admin_approval_email_masked: 'an**********2@gmail.com',
    otp_expiry_minutes: 10,
  })
  const [otpMeta, setOtpMeta] = useState(null)
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState(() => location.state?.notice || '')

  useEffect(() => {
    if (isAuthenticated) {
      const target = location.state?.from || '/'
      navigate(target, { replace: true })
    }
  }, [isAuthenticated, navigate, location.state])

  useEffect(() => {
    getAuthConfig()
      .then(setAuthConfig)
      .catch(() => {})
  }, [])

  function clearFeedback() {
    setError('')
    setInfo('')
  }

  function switchRole(nextRole) {
    setRole(nextRole)
    setView('login')
    setOtp('')
    setOtpMeta(null)
    setShowPassword(false)
    clearFeedback()
  }

  function switchView(nextView) {
    setView(nextView)
    setOtp('')
    if (nextView === 'login' || nextView === 'register' || nextView === 'forgot') {
      setOtpMeta(null)
    }
    setShowPassword(false)
    clearFeedback()
  }

  async function handleLoginSubmit(e) {
    e.preventDefault()
    clearFeedback()
    if (!email.trim() || !password) {
      setError('Please enter your email and password.')
      return
    }
    setLoading(true)
    try {
      const res = await loginUser({ email: email.trim(), password, role })
      loginSession(res.token, res.user)
      navigate(res.user.role === 'admin' ? '/admin' : '/', { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function handleRegisterSubmit(e) {
    e.preventDefault()
    clearFeedback()
    if (name.trim().length < 2) {
      setError('Please enter your full name (at least 2 characters).')
      return
    }
    if (!email.trim()) {
      setError('Please enter a valid email address.')
      return
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters long.')
      return
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setLoading(true)
    try {
      const res = await requestRegisterOtp({
        name: name.trim(),
        email: email.trim(),
        password,
        role,
      })
      setOtpMeta(res)
      setOtp('')
      setInfo(res.message)
      setView('register-otp')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function handleVerifyRegisterOtp(e) {
    e.preventDefault()
    setError('')
    if (otp.trim().length !== 6) {
      setError('Please enter the complete 6-digit verification code.')
      return
    }
    setLoading(true)
    try {
      const res = await verifyRegisterOtp({
        email: email.trim(),
        otp: otp.trim(),
        role,
      })
      loginSession(res.token, res.user)
      navigate(res.user.role === 'admin' ? '/admin' : '/', { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function handleForgotRequestOtp(e) {
    e.preventDefault()
    clearFeedback()
    if (!email.trim()) {
      setError('Please enter your registered email address.')
      return
    }
    setLoading(true)
    try {
      const res = await requestForgotPasswordOtp({ email: email.trim(), role })
      setOtpMeta(res)
      setOtp('')
      setPassword('')
      setConfirmPassword('')
      setInfo(res.message)
      setView('forgot-otp')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function handleForgotResetSubmit(e) {
    e.preventDefault()
    setError('')
    if (otp.trim().length !== 6) {
      setError('Please enter the complete 6-digit reset code.')
      return
    }
    if (password.length < 6) {
      setError('New password must be at least 6 characters long.')
      return
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }
    setLoading(true)
    try {
      const res = await resetPasswordWithOtp({
        email: email.trim(),
        otp: otp.trim(),
        new_password: password,
        role,
      })
      setOtp('')
      setOtpMeta(null)
      setPassword('')
      setConfirmPassword('')
      setView('login')
      setInfo(res.message)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function handleGoogleLogin() {
    clearFeedback()
    setGoogleLoading(true)
    try {
      const { idToken } = await signInWithGoogleFirebase()
      const res = await loginWithGoogle(idToken)
      if (res.requires_otp) {
        setRole('patient')
        setEmail(res.email)
        setOtpMeta(res)
        setOtp('')
        setInfo(res.message)
        setView('google-otp')
        return
      }
      loginSession(res.token, res.user)
      navigate('/', { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setGoogleLoading(false)
    }
  }

  async function handleVerifyGoogleOtp(e) {
    e.preventDefault()
    setError('')
    if (otp.trim().length !== 6) {
      setError('Please enter the complete 6-digit verification code.')
      return
    }
    setLoading(true)
    try {
      const res = await verifyGoogleOtp({ email: email.trim(), otp: otp.trim() })
      loginSession(res.token, res.user)
      navigate('/', { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function handleResendGoogleOtp() {
    clearFeedback()
    setLoading(true)
    try {
      const res = await resendGoogleOtp(email.trim())
      setOtpMeta(res)
      setOtp('')
      setInfo(res.message)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const isAdminPortal = role === 'admin'
  const isOtpView = view === 'register-otp' || view === 'forgot-otp' || view === 'google-otp'
  const isForgotFlow = view === 'forgot' || view === 'forgot-otp'

  const headerCopy = {
    login: {
      title: isAdminPortal ? 'Admin Sign In' : 'Welcome back',
      subtitle: isAdminPortal
        ? 'Sign in with your authorized administrator credentials.'
        : 'Sign in to access your diabetes risk assessments and SHAP reports.',
    },
    register: {
      title: isAdminPortal ? 'Create Admin Account' : 'Create Patient Account',
      subtitle: isAdminPortal
        ? 'Submit your details — an approval OTP will be sent to the owner email.'
        : 'Enter your details — we will verify your email with a 6-digit code.',
    },
    'register-otp': {
      title: isAdminPortal ? 'Admin Approval Verification' : 'Verify Your Email',
      subtitle: isAdminPortal
        ? `Enter the 6-digit approval OTP sent to ${otpMeta?.delivery_email_masked || authConfig.admin_approval_email_masked}.`
        : `Enter the 6-digit verification code sent to ${otpMeta?.delivery_email_masked || email}.`,
    },
    'google-otp': {
      title: 'Verify Your Google Email',
      subtitle: `New Google accounts require email verification. Enter the 6-digit code sent to ${otpMeta?.delivery_email_masked || email}.`,
    },
    forgot: {
      title: 'Reset your password',
      subtitle: `Enter your registered ${isAdminPortal ? 'admin' : 'patient'} email to receive a reset code.`,
    },
    'forgot-otp': {
      title: 'Set a new password',
      subtitle: `Enter the 6-digit code sent to ${otpMeta?.delivery_email_masked || email} and choose a new password.`,
    },
  }[view]

  return (
    <div className="max-w-5xl mx-auto py-3 sm:py-6">
      <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-[0_12px_40px_-12px_rgba(15,23,42,0.12)] dark:shadow-[0_16px_48px_-12px_rgba(0,0,0,0.6)] border border-slate-200/90 dark:border-slate-800 overflow-hidden grid grid-cols-1 lg:grid-cols-12 transition-colors">
        {/* Left Brand & Security Panel */}
        <div
          className={`lg:col-span-5 p-7 sm:p-9 text-white flex flex-col justify-between relative overflow-hidden ${
            isAdminPortal
              ? 'bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900'
              : 'bg-gradient-to-br from-slate-900 via-slate-900 to-teal-950'
          }`}
        >
          {/* Decorative glow */}
          <div
            className={`absolute -top-24 -right-24 w-64 h-64 rounded-full blur-3xl opacity-25 pointer-events-none ${
              isAdminPortal ? 'bg-indigo-500' : 'bg-teal-400'
            }`}
          />

          <div className="relative space-y-6">
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shadow-md ${
                  isAdminPortal
                    ? 'bg-gradient-to-br from-indigo-500 to-violet-600'
                    : 'bg-gradient-to-br from-teal-500 to-cyan-600'
                }`}
              >
                <Stethoscope className="w-5 h-5 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-display font-bold text-lg leading-none">GlucoSense</span>
                  <span className="text-[10px] font-semibold uppercase tracking-wider bg-white/10 text-teal-200 border border-white/15 px-1.5 py-0.5 rounded-md">
                    XAI
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">Explainable Diabetes Platform</p>
              </div>
            </div>

            <div className="space-y-2.5 pt-2">
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider px-3 py-1 rounded-full border ${
                  isAdminPortal
                    ? 'bg-indigo-500/15 text-indigo-200 border-indigo-400/30'
                    : 'bg-teal-500/15 text-teal-200 border-teal-400/30'
                }`}
              >
                {isAdminPortal ? <UserCog className="w-3.5 h-3.5" /> : <User className="w-3.5 h-3.5" />}
                {isAdminPortal ? 'Administrator Portal' : 'Patient Portal'}
              </span>

              <h2 className="text-2xl sm:text-3xl font-extrabold leading-tight">
                {isAdminPortal
                  ? 'Clinical Operations & Screening Oversight'
                  : 'Transparent Diabetes Risk Intelligence'}
              </h2>
              <p className="text-sm text-slate-300/90 leading-relaxed">
                {isAdminPortal
                  ? 'Run batch patient triage, audit clinical screening history, inspect 5-model benchmarks, and manage platform accounts.'
                  : 'Get calibrated multi-model diabetes risk scores, SHAP explanations, and interactive What-If lifestyle simulations.'}
              </p>
            </div>

            <div className="space-y-3 pt-1 text-xs">
              <div className="flex items-start gap-3 bg-white/5 border border-white/10 rounded-2xl p-3.5">
                <Mail className={`w-4 h-4 shrink-0 mt-0.5 ${isAdminPortal ? 'text-indigo-300' : 'text-teal-300'}`} />
                <div>
                  <p className="font-semibold text-white">
                    {isAdminPortal ? 'Owner-Approved Registration' : 'Verified Email Onboarding'}
                  </p>
                  <p className="text-slate-300/80 mt-0.5 leading-relaxed">
                    {isAdminPortal
                      ? `New Admin signups require a 6-digit approval code sent to ${authConfig.admin_approval_email_masked || 'the owner email'}.`
                      : 'Every new patient account is activated only after verifying a 6-digit email OTP.'}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 bg-white/5 border border-white/10 rounded-2xl p-3.5">
                {isAdminPortal ? (
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-indigo-300" />
                ) : (
                  <Sparkles className="w-4 h-4 shrink-0 mt-0.5 text-teal-300" />
                )}
                <div>
                  <p className="font-semibold text-white">
                    {isAdminPortal ? 'Role-Isolated Access' : 'Instant Google Sign-In'}
                  </p>
                  <p className="text-slate-300/80 mt-0.5 leading-relaxed">
                    {isAdminPortal
                      ? 'Strict separation between patient health records and clinical admin operations.'
                      : 'Patients can sign in with one click using their Google account via Firebase Auth.'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <p className="relative text-[11px] text-slate-400/80 pt-6 border-t border-white/10 mt-8">
            Educational &amp; awareness use only. Not a substitute for professional medical diagnosis.
          </p>
        </div>

        {/* Right Form Panel */}
        <div className="lg:col-span-7 p-6 sm:p-9 lg:p-10">
          {/* Role Switcher (hidden during OTP / Forgot sub-screens to keep focus sharp) */}
          {!isOtpView && !isForgotFlow && (
            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200/70 dark:border-slate-700 mb-6">
              <button
                type="button"
                onClick={() => switchRole('patient')}
                className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-all ${
                  role === 'patient'
                    ? 'bg-white text-teal-700 shadow-sm dark:bg-slate-900 dark:text-teal-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <User className="w-4 h-4" />
                Patient
              </button>
              <button
                type="button"
                onClick={() => switchRole('admin')}
                className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-all ${
                  role === 'admin'
                    ? 'bg-white text-indigo-700 shadow-sm dark:bg-slate-900 dark:text-indigo-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <UserCog className="w-4 h-4" />
                Admin
              </button>
            </div>
          )}

          {/* Clean 2-Tab Mode Switch for Sign In / Create Account */}
          {!isOtpView && !isForgotFlow && (
            <div className="flex items-center gap-6 border-b border-slate-200 dark:border-slate-800 mb-6">
              <button
                type="button"
                onClick={() => switchView('login')}
                className={`pb-3 text-sm font-semibold border-b-2 transition-colors -mb-px ${
                  view === 'login'
                    ? isAdminPortal
                      ? 'border-indigo-600 text-indigo-700 dark:border-indigo-400 dark:text-indigo-300'
                      : 'border-teal-600 text-teal-700 dark:border-teal-400 dark:text-teal-300'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchView('register')}
                className={`pb-3 text-sm font-semibold border-b-2 transition-colors -mb-px ${
                  view === 'register'
                    ? isAdminPortal
                      ? 'border-indigo-600 text-indigo-700 dark:border-indigo-400 dark:text-indigo-300'
                      : 'border-teal-600 text-teal-700 dark:border-teal-400 dark:text-teal-300'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {/* Back Link for Forgot Password / OTP views */}
          {(isOtpView || isForgotFlow) && (
            <button
              type="button"
              onClick={() =>
                switchView(
                  view === 'register-otp' ? 'register' : view === 'forgot-otp' ? 'forgot' : 'login'
                )
              }
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white mb-5 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {view === 'register-otp'
                ? 'Back to registration details'
                : view === 'forgot-otp'
                  ? 'Change email'
                  : 'Back to Sign In'}
            </button>
          )}

          {/* Page Header */}
          <div className="mb-5">
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
              {headerCopy.title}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              {headerCopy.subtitle}
            </p>
          </div>

          {/* Feedback Banners */}
          {error && (
            <div className="flex items-start gap-2.5 p-3.5 mb-4 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 rounded-xl text-xs sm:text-sm text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
          {info && (
            <div className="flex items-start gap-2.5 p-3.5 mb-4 bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 rounded-xl text-xs sm:text-sm text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{info}</span>
            </div>
          )}

          {/* Dev Fallback OTP Helper */}
          {isOtpView && otpMeta?.delivery_mode === 'dev_fallback' && otpMeta?.dev_otp && (
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 mb-4 bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 rounded-xl text-xs text-amber-900 dark:text-amber-200">
              <span>
                Dev OTP Fallback:{' '}
                <strong className="font-mono text-sm tracking-wider">{otpMeta.dev_otp}</strong>
              </span>
              <button
                type="button"
                onClick={() => setOtp(otpMeta.dev_otp)}
                className="px-2.5 py-1 rounded-lg bg-amber-200/80 hover:bg-amber-300 dark:bg-amber-500/30 dark:hover:bg-amber-500/50 font-semibold text-amber-950 dark:text-amber-100"
              >
                Auto-fill
              </button>
            </div>
          )}

          {/* ── VIEW 1: SIGN IN ── */}
          {view === 'login' && (
            <div className="space-y-4">
              <form onSubmit={handleLoginSubmit} noValidate className="space-y-4">
                <div>
                  <label htmlFor="loginEmail" className="label">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="loginEmail"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={isAdminPortal ? 'admin@clinic.org' : 'you@example.com'}
                      className="input-field pl-10"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="loginPassword" className="label mb-0">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => switchView('forgot')}
                      className={`text-xs font-semibold hover:underline ${
                        isAdminPortal ? 'text-indigo-700 dark:text-indigo-400' : 'text-teal-700 dark:text-teal-400'
                      }`}
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="loginPassword"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="input-field pl-10 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading || googleLoading}
                  className="btn-primary w-full flex items-center justify-center gap-2 text-sm"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Signing in...
                    </>
                  ) : (
                    <>
                      Sign In
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>

              {!isAdminPortal && (
                <>
                  <div className="relative flex items-center py-1">
                    <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                    <span className="shrink mx-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Or
                    </span>
                    <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                  </div>

                  <button
                    type="button"
                    onClick={handleGoogleLogin}
                    disabled={googleLoading || loading}
                    className="btn-secondary w-full py-2.5 flex items-center justify-center gap-2.5 text-sm font-semibold hover:border-slate-300 dark:hover:border-slate-600"
                  >
                    {googleLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin text-slate-600 dark:text-slate-300" />
                    ) : (
                      <GoogleIcon />
                    )}
                    Continue with Google
                  </button>
                </>
              )}

              <p className="text-center text-xs text-slate-500 dark:text-slate-400 pt-1">
                New to GlucoSense?{' '}
                <button
                  type="button"
                  onClick={() => switchView('register')}
                  className={`font-semibold hover:underline ${
                    isAdminPortal ? 'text-indigo-700 dark:text-indigo-400' : 'text-teal-700 dark:text-teal-400'
                  }`}
                >
                  Create a {isAdminPortal ? 'admin' : 'patient'} account
                </button>
              </p>
            </div>
          )}

          {/* ── VIEW 2: CREATE ACCOUNT (SUBMIT -> OPENS OTP PAGE) ── */}
          {view === 'register' && (
            <div className="space-y-4">
              {isAdminPortal && (
                <div className="p-3 rounded-xl bg-indigo-50/80 dark:bg-indigo-500/15 border border-indigo-200/80 dark:border-indigo-500/30 text-xs text-indigo-900 dark:text-indigo-200 leading-relaxed">
                  <strong>Approval Notice:</strong> Submitting sends a 6-digit approval OTP to{' '}
                  <span className="font-mono font-semibold">
                    {authConfig.admin_approval_email_masked || 'an**********2@gmail.com'}
                  </span>
                  . Account is created after OTP verification.
                </div>
              )}

              <form onSubmit={handleRegisterSubmit} noValidate className="space-y-3.5">
                <div>
                  <label htmlFor="regName" className="label">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="regName"
                      type="text"
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder={isAdminPortal ? 'Dr. Ankit Meena' : 'Aarav Sharma'}
                      className="input-field pl-10"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="regEmail" className="label">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="regEmail"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={isAdminPortal ? 'admin@clinic.org' : 'you@gmail.com'}
                      className="input-field pl-10"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="regPass" className="label">
                      Password
                    </label>
                    <input
                      id="regPass"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min 6 characters"
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label htmlFor="regConfirmPass" className="label">
                      Confirm Password
                    </label>
                    <input
                      id="regConfirmPass"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repeat password"
                      className="input-field"
                    />
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-slate-500 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showPassword}
                    onChange={(e) => setShowPassword(e.target.checked)}
                    className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  Show passwords
                </label>

                <button
                  type="submit"
                  disabled={loading || googleLoading}
                  className="btn-primary w-full flex items-center justify-center gap-2 text-sm"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Sending verification code...
                    </>
                  ) : (
                    <>
                      Continue &amp; Verify Email
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>

              {!isAdminPortal && (
                <>
                  <div className="relative flex items-center py-1">
                    <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                    <span className="shrink mx-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Or
                    </span>
                    <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                  </div>
                  <button
                    type="button"
                    onClick={handleGoogleLogin}
                    disabled={googleLoading || loading}
                    className="btn-secondary w-full py-2.5 flex items-center justify-center gap-2.5 text-sm font-semibold hover:border-slate-300 dark:hover:border-slate-600"
                  >
                    {googleLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <GoogleIcon />}
                    Continue with Google
                  </button>
                </>
              )}
            </div>
          )}

          {/* ── VIEW 3: DEDICATED REGISTRATION OTP PAGE ── */}
          {view === 'register-otp' && (
            <form onSubmit={handleVerifyRegisterOtp} className="space-y-5">
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span>Account Type</span>
                  <strong className="uppercase tracking-wider text-slate-900 dark:text-white">{role}</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span>Account Email</span>
                  <strong className="font-mono text-slate-900 dark:text-white">{email}</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span>OTP Sent To</span>
                  <strong className="font-mono text-teal-700 dark:text-teal-400">
                    {otpMeta?.delivery_email_masked || email}
                  </strong>
                </div>
              </div>

              <div>
                <label className="label mb-2">6-Digit Verification Code</label>
                <OtpDigitBoxes value={otp} onChange={setOtp} disabled={loading} />
              </div>

              <button
                type="submit"
                disabled={loading || otp.length !== 6}
                className="btn-primary w-full flex items-center justify-center gap-2 text-sm"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Verifying &amp; Creating Account...
                  </>
                ) : (
                  <>
                    Verify &amp; Create {isAdminPortal ? 'Admin' : 'Patient'} Account
                    <CheckCircle2 className="w-4 h-4" />
                  </>
                )}
              </button>

              <div className="flex items-center justify-between text-xs pt-1">
                <span className="text-slate-500">
                  Valid for {otpMeta?.expires_in_minutes || authConfig.otp_expiry_minutes} minutes
                </span>
                <button
                  type="button"
                  onClick={handleRegisterSubmit}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 text-teal-700 dark:text-teal-400 hover:underline font-semibold"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Resend code
                </button>
              </div>
            </form>
          )}

          {/* ── VIEW 3B: GOOGLE NEW-USER OTP VERIFICATION PAGE ── */}
          {view === 'google-otp' && (
            <form onSubmit={handleVerifyGoogleOtp} className="space-y-5">
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span>Sign-In Method</span>
                  <strong className="uppercase tracking-wider text-slate-900 dark:text-white">Google · Patient</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span>Google Email</span>
                  <strong className="font-mono text-slate-900 dark:text-white">{email}</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span>OTP Sent To</span>
                  <strong className="font-mono text-teal-700 dark:text-teal-400">
                    {otpMeta?.delivery_email_masked || email}
                  </strong>
                </div>
              </div>

              <div>
                <label className="label mb-2">6-Digit Verification Code</label>
                <OtpDigitBoxes value={otp} onChange={setOtp} disabled={loading} />
              </div>

              <button
                type="submit"
                disabled={loading || otp.length !== 6}
                className="btn-primary w-full flex items-center justify-center gap-2 text-sm"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Verifying &amp; Creating Account...
                  </>
                ) : (
                  <>
                    Verify &amp; Create Patient Account
                    <CheckCircle2 className="w-4 h-4" />
                  </>
                )}
              </button>

              <div className="flex items-center justify-between text-xs pt-1">
                <span className="text-slate-500">
                  Valid for {otpMeta?.expires_in_minutes || authConfig.otp_expiry_minutes} minutes
                </span>
                <button
                  type="button"
                  onClick={handleResendGoogleOtp}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 text-teal-700 dark:text-teal-400 hover:underline font-semibold"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Resend code
                </button>
              </div>
            </form>
          )}

          {/* ── VIEW 4: FORGOT PASSWORD (EMAIL) ── */}
          {view === 'forgot' && (
            <form onSubmit={handleForgotRequestOtp} noValidate className="space-y-4">
              <div>
                <label htmlFor="forgotEmail" className="label">
                  Registered {isAdminPortal ? 'Admin' : 'Patient'} Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="forgotEmail"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="input-field pl-10"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="btn-primary w-full flex items-center justify-center gap-2 text-sm"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Sending reset code...
                  </>
                ) : (
                  <>
                    Send Reset Code
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          )}

          {/* ── VIEW 5: FORGOT PASSWORD (OTP + NEW PASSWORD) ── */}
          {view === 'forgot-otp' && (
            <form onSubmit={handleForgotResetSubmit} noValidate className="space-y-4">
              <div>
                <label className="label mb-2">6-Digit Reset Code</label>
                <OtpDigitBoxes value={otp} onChange={setOtp} disabled={loading} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="newPass" className="label">
                    New Password
                  </label>
                  <input
                    id="newPass"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 6 characters"
                    className="input-field"
                  />
                </div>
                <div>
                  <label htmlFor="confirmNewPass" className="label">
                    Confirm Password
                  </label>
                  <input
                    id="confirmNewPass"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat password"
                    className="input-field"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-500 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showPassword}
                  onChange={(e) => setShowPassword(e.target.checked)}
                  className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                />
                Show passwords
              </label>

              <button
                type="submit"
                disabled={loading || otp.length !== 6}
                className="btn-primary w-full flex items-center justify-center gap-2 text-sm"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Updating Password...
                  </>
                ) : (
                  <>
                    Verify &amp; Update Password
                    <CheckCircle2 className="w-4 h-4" />
                  </>
                )}
              </button>

              <div className="flex justify-end text-xs">
                <button
                  type="button"
                  onClick={handleForgotRequestOtp}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 text-teal-700 dark:text-teal-400 hover:underline font-semibold"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Resend code
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
