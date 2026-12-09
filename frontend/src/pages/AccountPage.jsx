// pages/AccountPage.jsx
// User profile overview and Patient self-service account deletion with Email OTP verification.

import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Loader2,
  Mail,
  RefreshCw,
  ShieldCheck,
  Trash2,
  User,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { confirmDeleteAccount, requestDeleteAccountOtp } from '../services/api'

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
    if (clean.length > 1) {
      const pasted = clean.slice(0, 6)
      onChange(pasted)
      inputsRef.current[Math.min(pasted.length, 5)]?.focus()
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
    <div className="grid grid-cols-6 gap-2 sm:gap-2.5 max-w-sm">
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
          aria-label={`Delete account OTP digit ${idx + 1}`}
          className="h-12 text-center font-mono text-lg font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-500 transition-all"
        />
      ))}
    </div>
  )
}

export default function AccountPage() {
  const { user, isPatient, logout } = useAuth()
  const navigate = useNavigate()

  const [step, setStep] = useState('idle') // 'idle' | 'otp'
  const [otp, setOtp] = useState('')
  const [otpMeta, setOtpMeta] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')

  async function handleRequestOtp() {
    setError('')
    setInfo('')
    setLoading(true)
    try {
      const res = await requestDeleteAccountOtp()
      setOtpMeta(res)
      setOtp('')
      setInfo(res.message)
      setStep('otp')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function handleConfirmDelete(e) {
    e.preventDefault()
    setError('')
    if (otp.trim().length !== 6) {
      setError('Please enter the 6-digit verification code.')
      return
    }
    setLoading(true)
    try {
      const res = await confirmDeleteAccount(otp.trim())
      logout()
      navigate('/login', { replace: true, state: { notice: res.message } })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
          Account &amp; Privacy
        </h1>
        <p className="text-slate-600 dark:text-slate-400 text-sm mt-1">
          View your profile details and manage account access.
        </p>
      </div>

      {/* Profile Card */}
      <div className="card space-y-5">
        <div className="flex flex-wrap items-center gap-4">
          {user?.avatar_url ? (
            <img
              src={user.avatar_url}
              alt={user.name}
              className="w-14 h-14 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
            />
          ) : (
            <div className="w-14 h-14 rounded-2xl bg-teal-50 dark:bg-teal-500/15 border border-teal-200 dark:border-teal-500/30 text-teal-700 dark:text-teal-300 flex items-center justify-center">
              <User className="w-6 h-6" />
            </div>
          )}

          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">{user?.name}</h2>
              <span
                className={`text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                  user?.role === 'admin'
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30'
                    : 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-500/30'
                }`}
              >
                {user?.role}
              </span>
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400 font-mono flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5" />
              {user?.email}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div className="bg-slate-50 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700 rounded-xl p-3.5 flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
            <div>
              <p className="text-slate-500 dark:text-slate-400">Authentication Method</p>
              <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                {user?.auth_provider === 'google' ? 'Google (Firebase) + Email OTP' : 'Email & Password (OTP Verified)'}
              </p>
            </div>
          </div>

          <div className="bg-slate-50 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700 rounded-xl p-3.5 flex items-center gap-2.5">
            <Calendar className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
            <div>
              <p className="text-slate-500 dark:text-slate-400">Member Since</p>
              <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                {user?.created_at ? new Date(user.created_at).toLocaleDateString() : '—'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Patient Self-Delete Account Section */}
      {isPatient && (
        <div className="card border-rose-200/90 dark:border-rose-500/30 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Delete Patient Account
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                Permanently remove your account and all saved diabetes risk prediction records from our database.
                We will send a 6-digit verification OTP to <strong className="font-mono">{user?.email}</strong> before deleting.
              </p>
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 p-3.5 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 rounded-xl text-xs sm:text-sm text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {info && (
            <div className="flex items-start gap-2.5 p-3.5 bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 rounded-xl text-xs sm:text-sm text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{info}</span>
            </div>
          )}

          {step === 'otp' && otpMeta?.delivery_mode === 'dev_fallback' && otpMeta?.dev_otp && (
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 rounded-xl text-xs text-amber-900 dark:text-amber-200">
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

          {step === 'idle' ? (
            <button
              type="button"
              onClick={handleRequestOtp}
              disabled={loading}
              className="inline-flex items-center gap-2 bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs sm:text-sm px-4 py-2.5 rounded-xl shadow-sm transition-colors disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Sending Deletion OTP...
                </>
              ) : (
                <>
                  <Trash2 className="w-4 h-4" />
                  Delete My Account
                </>
              )}
            </button>
          ) : (
            <form onSubmit={handleConfirmDelete} className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div>
                <label className="label mb-2">
                  Enter 6-Digit Deletion OTP ({otpMeta?.delivery_email_masked || user?.email})
                </label>
                <OtpDigitBoxes value={otp} onChange={setOtp} disabled={loading} />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={loading || otp.length !== 6}
                  className="inline-flex items-center gap-2 bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs sm:text-sm px-4 py-2.5 rounded-xl shadow-sm transition-colors disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Deleting Account...
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-4 h-4" />
                      Verify OTP &amp; Permanently Delete
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleRequestOtp}
                  disabled={loading}
                  className="btn-secondary text-xs inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Resend OTP
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setStep('idle')
                    setOtp('')
                    setError('')
                    setInfo('')
                  }}
                  disabled={loading}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white px-2 py-1"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  )
}
