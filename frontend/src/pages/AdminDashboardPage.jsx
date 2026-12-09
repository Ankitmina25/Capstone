// pages/AdminDashboardPage.jsx
// Full Admin Control Center:
//   1. Users & Access (search, role/status filters, promote/demote, enable/disable, delete, view patient history)
//   2. Clinical Triage & Trends (14-day screening trend chart, high-risk queue, clear history)
//   3. Custom ML Trainer (upload CSV, train custom pipeline, live custom prediction test)
//   4. Security & OTP Audit (system health, security posture, OTP audit logs)

import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  AlertCircle,
  ArrowUpDown,
  CheckCircle2,
  Cpu,
  Database,
  Eye,
  FileSpreadsheet,
  History,
  KeyRound,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  UploadCloud,
  UserCheck,
  UserCog,
  Users,
  UserX,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  clearAllHistory,
  deleteAdminUser,
  getAdminHighRisk,
  getAdminOtpLogs,
  getAdminOverview,
  getAdminSystemHealth,
  getAdminTrends,
  getAdminUsers,
  getCustomModelInfo,
  predictWithCustomModel,
  toggleAdminUserStatus,
  trainCustomModelCsv,
  updateAdminUserRole,
} from '../services/api'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'

const TABS = [
  { key: 'users', label: 'Users & Access', icon: Users },
  { key: 'triage', label: 'Clinical Triage', icon: TrendingUp },
  { key: 'models', label: 'Custom ML Trainer', icon: Cpu },
  { key: 'security', label: 'Security & OTP Logs', icon: ShieldCheck },
]

export default function AdminDashboardPage() {
  const { user: currentUser } = useAuth()
  const { isDark } = useTheme()

  const [activeTab, setActiveTab] = useState('users')
  const [overview, setOverview] = useState(null)
  const [error, setError] = useState('')
  const [banner, setBanner] = useState('')

  // Users state
  const [users, setUsers] = useState([])
  const [roleFilter, setRoleFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [search, setSearch] = useState('')
  const [usersLoading, setUsersLoading] = useState(true)
  const [busyUserId, setBusyUserId] = useState(null)

  // Triage state
  const [highRisk, setHighRisk] = useState([])
  const [trends, setTrends] = useState([])
  const [triageLoading, setTriageLoading] = useState(false)

  // Custom ML state
  const [customModel, setCustomModel] = useState(null)
  const [csvFile, setCsvFile] = useState(null)
  const [targetCol, setTargetCol] = useState('Outcome')
  const [testSize, setTestSize] = useState('0.2')
  const [training, setTraining] = useState(false)
  const [testInputs, setTestInputs] = useState({})
  const [testResult, setTestResult] = useState(null)
  const [testingCustom, setTestingCustom] = useState(false)

  // Security & OTP state
  const [otpLogs, setOtpLogs] = useState([])
  const [sysHealth, setSysHealth] = useState(null)
  const [secLoading, setSecLoading] = useState(false)

  const loadOverview = useCallback(() => {
    getAdminOverview()
      .then(setOverview)
      .catch((err) => setError(err.message))
  }, [])

  const loadUsers = useCallback(async () => {
    setUsersLoading(true)
    try {
      const res = await getAdminUsers({
        role: roleFilter,
        status: statusFilter,
        search: search.trim(),
      })
      setUsers(res.users || [])
    } catch (err) {
      setError(err.message)
    } finally {
      setUsersLoading(false)
    }
  }, [roleFilter, statusFilter, search])

  const loadTriage = useCallback(async () => {
    setTriageLoading(true)
    try {
      const [hr, tr] = await Promise.all([getAdminHighRisk(25), getAdminTrends(14)])
      setHighRisk(hr.records || [])
      setTrends(tr.series || [])
    } catch (err) {
      setError(err.message)
    } finally {
      setTriageLoading(false)
    }
  }, [])

  const loadCustomModel = useCallback(() => {
    getCustomModelInfo()
      .then((meta) => {
        setCustomModel(meta)
        if (meta?.feature_names) {
          setTestInputs((prev) => {
            const next = { ...prev }
            meta.feature_names.forEach((f) => {
              if (next[f] === undefined) next[f] = ''
            })
            return next
          })
        }
      })
      .catch(() => setCustomModel(null))
  }, [])

  const loadSecurity = useCallback(async () => {
    setSecLoading(true)
    try {
      const [logs, health] = await Promise.all([getAdminOtpLogs(50), getAdminSystemHealth()])
      setOtpLogs(logs.logs || [])
      setSysHealth(health)
    } catch (err) {
      setError(err.message)
    } finally {
      setSecLoading(false)
    }
  }, [])

  useEffect(() => {
    loadOverview()
  }, [loadOverview])

  useEffect(() => {
    if (activeTab === 'users') loadUsers()
    if (activeTab === 'triage') loadTriage()
    if (activeTab === 'models') loadCustomModel()
    if (activeTab === 'security') loadSecurity()
  }, [activeTab, loadUsers, loadTriage, loadCustomModel, loadSecurity])

  async function handleToggleStatus(targetUser) {
    setBusyUserId(targetUser.id)
    setError('')
    setBanner('')
    try {
      const res = await toggleAdminUserStatus(targetUser.id, !targetUser.is_active)
      setUsers((prev) => prev.map((u) => (u.id === targetUser.id ? { ...u, ...res.user } : u)))
      setBanner(res.message)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyUserId(null)
    }
  }

  async function handleRoleSwitch(targetUser) {
    const nextRole = targetUser.role === 'admin' ? 'patient' : 'admin'
    if (!window.confirm(`Change ${targetUser.email}'s role to ${nextRole.toUpperCase()}?`)) return
    setBusyUserId(targetUser.id)
    setError('')
    setBanner('')
    try {
      const res = await updateAdminUserRole(targetUser.id, nextRole)
      setUsers((prev) => prev.map((u) => (u.id === targetUser.id ? { ...u, ...res.user } : u)))
      setBanner(res.message)
      loadOverview()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyUserId(null)
    }
  }

  async function handleDeleteUser(targetUser) {
    if (
      !window.confirm(
        `Permanently delete user '${targetUser.email}' and all of their predictions? This cannot be undone.`
      )
    ) {
      return
    }
    setBusyUserId(targetUser.id)
    setError('')
    setBanner('')
    try {
      const res = await deleteAdminUser(targetUser.id)
      setUsers((prev) => prev.filter((u) => u.id !== targetUser.id))
      setBanner(res.message)
      loadOverview()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyUserId(null)
    }
  }

  async function handleClearAllHistory() {
    if (
      !window.confirm(
        'Permanently delete ALL patient prediction records from the database? This cannot be undone.'
      )
    ) {
      return
    }
    setError('')
    setBanner('')
    try {
      const res = await clearAllHistory()
      setBanner(res.message)
      loadOverview()
      loadTriage()
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleTrainCustom(e) {
    e.preventDefault()
    if (!csvFile) {
      setError('Please choose a CSV dataset file first.')
      return
    }
    setTraining(true)
    setError('')
    setBanner('')
    try {
      const res = await trainCustomModelCsv(csvFile, targetCol.trim(), Number(testSize))
      setCustomModel(res.metadata)
      setTestResult(null)
      const init = {}
      ;(res.metadata?.feature_names || []).forEach((f) => {
        init[f] = ''
      })
      setTestInputs(init)
      setBanner(res.message)
    } catch (err) {
      setError(err.message)
    } finally {
      setTraining(false)
    }
  }

  async function handleTestCustomPredict(e) {
    e.preventDefault()
    setTestingCustom(true)
    setError('')
    try {
      const numericSet = new Set(customModel?.numeric_features || [])
      const formatted = {}
      Object.entries(testInputs).forEach(([k, v]) => {
        formatted[k] = numericSet.has(k) ? Number(v) : v
      })
      const res = await predictWithCustomModel(formatted)
      setTestResult(res)
    } catch (err) {
      setError(err.message)
    } finally {
      setTestingCustom(false)
    }
  }

  const customMetrics = customModel?.evaluation_metrics || customModel?.metrics || {}
  const customFeatures = customModel?.feature_names || customModel?.feature_columns || []

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200 dark:border-indigo-500/30 text-indigo-700 dark:text-indigo-300 text-xs font-semibold mb-2">
            <UserCog className="w-3.5 h-3.5" />
            Admin Control Center
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            Platform Administration
          </h1>
          <p className="text-slate-600 dark:text-slate-400 text-sm mt-1">
            Manage accounts, clinical high-risk triage, custom ML pipelines, and security OTP logs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link to="/batch" className="btn-secondary text-xs sm:text-sm inline-flex items-center gap-1.5">
            <FileSpreadsheet className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            Batch CSV Screening
          </Link>
          <Link to="/history" className="btn-secondary text-xs sm:text-sm inline-flex items-center gap-1.5">
            <History className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            All Patient History
          </Link>
        </div>
      </div>

      {/* Overview Metric Cards */}
      {overview && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <MetricCard icon={Users} label="Total Users" value={overview.total_users} tone="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300" />
          <MetricCard icon={UserCheck} label="Patients" value={overview.total_patients} tone="bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300" />
          <MetricCard icon={ShieldCheck} label="Admins" value={overview.total_admins} tone="bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300" />
          <MetricCard icon={Activity} label="Screenings" value={overview.total_predictions} tone="bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300" />
          <MetricCard icon={ShieldAlert} label="High Risk" value={overview.high_risk_count} tone="bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300" />
          <MetricCard icon={KeyRound} label="Pending OTPs" value={overview.pending_otps ?? 0} tone="bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300" />
        </div>
      )}

      {/* Alerts */}
      {error && (
        <div className="flex items-start gap-2.5 p-3.5 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 rounded-xl text-xs sm:text-sm text-rose-700 dark:text-rose-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {banner && (
        <div className="flex items-start gap-2.5 p-3.5 bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 rounded-xl text-xs sm:text-sm text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{banner}</span>
        </div>
      )}

      {/* Tab Switcher */}
      <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 dark:bg-slate-900/90 p-1.5 rounded-2xl border border-slate-200/80 dark:border-slate-800">
        {TABS.map(({ key, label, icon: Icon }) => {
          const active = activeTab === key
          return (
            <button
              key={key}
              type="button"
              onClick={() => {
                setActiveTab(key)
                setError('')
                setBanner('')
              }}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
                active
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <Icon className={`w-4 h-4 ${active ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400'}`} />
              {label}
            </button>
          )
        })}
      </div>

      {/* ── TAB 1: USERS & ACCESS ── */}
      {activeTab === 'users' && (
        <div className="card space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
              Registered Accounts ({users.length})
            </h2>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name or email..."
                  className="input-field pl-8 py-1.5 text-xs w-52"
                />
              </div>

              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                aria-label="Filter by role"
                className="input-field py-1.5 text-xs w-32"
              >
                <option value="">All Roles</option>
                <option value="patient">Patients</option>
                <option value="admin">Admins</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by status"
                className="input-field py-1.5 text-xs w-32"
              >
                <option value="">All Status</option>
                <option value="active">Active</option>
                <option value="disabled">Disabled</option>
              </select>
            </div>
          </div>

          {usersLoading ? (
            <div className="py-12 flex items-center justify-center text-slate-500 text-sm gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
              Loading accounts...
            </div>
          ) : users.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
              No accounts match your filter.
            </p>
          ) : (
            <div className="overflow-x-auto -mx-6 px-6">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-3 pr-3 font-semibold">User</th>
                    <th className="py-3 pr-3 font-semibold">Role</th>
                    <th className="py-3 pr-3 font-semibold">Provider</th>
                    <th className="py-3 pr-3 font-semibold">Screenings</th>
                    <th className="py-3 pr-3 font-semibold">Last Login</th>
                    <th className="py-3 pr-3 font-semibold">Status</th>
                    <th className="py-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {users.map((u) => {
                    const isSelf = u.id === currentUser?.id
                    const busy = busyUserId === u.id
                    return (
                      <tr key={u.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50">
                        <td className="py-3 pr-3">
                          <div className="font-semibold text-slate-900 dark:text-white">{u.name}</div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">{u.email}</div>
                        </td>
                        <td className="py-3 pr-3">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                              u.role === 'admin'
                                ? 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30'
                                : 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-500/30'
                            }`}
                          >
                            {u.role}
                          </span>
                        </td>
                        <td className="py-3 pr-3 text-xs font-medium text-slate-600 dark:text-slate-300">
                          {u.auth_provider === 'google' ? 'Google (Firebase)' : 'Email OTP'}
                        </td>
                        <td className="py-3 pr-3">
                          <Link
                            to={`/history?user_id=${u.id}`}
                            className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-teal-700 dark:text-teal-300 hover:underline"
                          >
                            {u.prediction_count ?? 0}
                            <Eye className="w-3 h-3" />
                          </Link>
                        </td>
                        <td className="py-3 pr-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {u.last_login_at ? new Date(u.last_login_at).toLocaleString() : '—'}
                        </td>
                        <td className="py-3 pr-3">
                          <span className={u.is_active ? 'badge-low' : 'badge-high'}>
                            {u.is_active ? 'Active' : 'Disabled'}
                          </span>
                        </td>
                        <td className="py-3 text-right whitespace-nowrap space-x-1">
                          {isSelf ? (
                            <span className="text-xs text-slate-400 italic">You</span>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleRoleSwitch(u)}
                                title={u.role === 'admin' ? 'Demote to Patient' : 'Promote to Admin'}
                                className="inline-flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 transition-colors"
                              >
                                <ArrowUpDown className="w-3 h-3" />
                                {u.role === 'admin' ? 'Make Patient' : 'Make Admin'}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleToggleStatus(u)}
                                className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg border transition-colors ${
                                  u.is_active
                                    ? 'text-amber-700 bg-amber-50 border-amber-200 hover:bg-amber-100 dark:text-amber-300 dark:bg-amber-500/15 dark:border-amber-500/30'
                                    : 'text-emerald-700 bg-emerald-50 border-emerald-200 hover:bg-emerald-100 dark:text-emerald-300 dark:bg-emerald-500/15 dark:border-emerald-500/30'
                                }`}
                              >
                                {u.is_active ? <UserX className="w-3 h-3" /> : <UserCheck className="w-3 h-3" />}
                                {u.is_active ? 'Disable' : 'Enable'}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDeleteUser(u)}
                                title="Delete user account"
                                className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded-lg text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 dark:text-rose-300 dark:bg-rose-500/15 dark:border-rose-500/30 transition-colors"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── TAB 2: CLINICAL TRIAGE & TRENDS ── */}
      {activeTab === 'triage' && (
        <div className="space-y-5">
          <div className="card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  14-Day Screening Activity &amp; Risk Breakdown
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Daily patient screening volume segmented by risk tier.
                </p>
              </div>
              <button
                type="button"
                onClick={handleClearAllHistory}
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 dark:text-rose-300 dark:border-rose-500/30"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear All History
              </button>
            </div>

            {triageLoading ? (
              <div className="h-60 flex items-center justify-center text-slate-500 text-sm gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
                Loading screening trends...
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={trends} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isDark ? '#334155' : '#e2e8f0'} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }}
                    tickFormatter={(d) => d.slice(5)}
                  />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="low" name="Low Risk" stackId="a" fill="#10b981" />
                  <Bar dataKey="moderate" name="Moderate Risk" stackId="a" fill="#f59e0b" />
                  <Bar dataKey="high" name="High Risk" stackId="a" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="card space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  High-Risk Triage Queue ({highRisk.length})
                </h2>
              </div>
              <Link to="/history" className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline">
                Open Full History →
              </Link>
            </div>

            {highRisk.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
                No high-risk screenings recorded yet.
              </p>
            ) : (
              <div className="overflow-x-auto -mx-6 px-6">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-3 pr-3 font-semibold">Record</th>
                      <th className="py-3 pr-3 font-semibold">Patient</th>
                      <th className="py-3 pr-3 font-semibold">Glucose</th>
                      <th className="py-3 pr-3 font-semibold">BMI</th>
                      <th className="py-3 pr-3 font-semibold">Age</th>
                      <th className="py-3 pr-3 font-semibold">Probability</th>
                      <th className="py-3 pr-3 font-semibold">Timestamp</th>
                      <th className="py-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {highRisk.map((rec) => (
                      <tr key={rec.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50">
                        <td className="py-3 pr-3 font-mono text-xs text-slate-400">#{rec.id}</td>
                        <td className="py-3 pr-3 text-xs">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {rec.patient_name || 'Guest / Legacy'}
                          </div>
                          <div className="text-slate-500 dark:text-slate-400 font-mono">
                            {rec.patient_email || '—'}
                          </div>
                        </td>
                        <td className="py-3 pr-3 font-mono text-slate-800 dark:text-slate-200">{rec.inputs.glucose}</td>
                        <td className="py-3 pr-3 font-mono text-slate-800 dark:text-slate-200">{rec.inputs.bmi}</td>
                        <td className="py-3 pr-3 font-mono text-slate-800 dark:text-slate-200">{rec.inputs.age}</td>
                        <td className="py-3 pr-3">
                          <span className="badge-high font-mono">{rec.probability}%</span>
                        </td>
                        <td className="py-3 pr-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {new Date(rec.timestamp).toLocaleString()}
                        </td>
                        <td className="py-3 text-right">
                          <Link
                            to={`/result/${rec.id}`}
                            className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-300 px-2.5 py-1 rounded-lg bg-teal-50 dark:bg-teal-500/15 hover:bg-teal-100 dark:hover:bg-teal-500/25"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            SHAP Report
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── TAB 3: CUSTOM ML TRAINER ── */}
      {activeTab === 'models' && (
        <div className="space-y-5">
          <div className="card space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-500/15 border border-teal-200 dark:border-teal-500/30 text-teal-700 dark:text-teal-300 flex items-center justify-center">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                    Train Custom Diabetes Pipeline (CSV Upload)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Upload any labeled CSV dataset to train and activate a custom scikit-learn LogisticRegression pipeline.
                  </p>
                </div>
              </div>
              <span className={customModel ? 'badge-low' : 'badge-moderate'}>
                {customModel ? 'Custom Model Active' : 'Not Trained Yet'}
              </span>
            </div>

            <form onSubmit={handleTrainCustom} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              <div className="md:col-span-6">
                <label className="label">Training CSV Dataset (Max 1 MB)</label>
                <label className="flex items-center gap-3 w-full bg-slate-50 hover:bg-white dark:bg-slate-800/80 dark:hover:bg-slate-800 border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-teal-500 rounded-xl px-4 py-3 cursor-pointer transition-colors">
                  <UploadCloud className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0" />
                  <span className="text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 truncate">
                    {csvFile ? csvFile.name : 'Select CSV file (e.g. diabetes.csv)'}
                  </span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="sr-only"
                    onChange={(e) => setCsvFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>

              <div className="md:col-span-3">
                <label htmlFor="targetCol" className="label">Target Column</label>
                <input
                  id="targetCol"
                  type="text"
                  required
                  value={targetCol}
                  onChange={(e) => setTargetCol(e.target.value)}
                  placeholder="Outcome"
                  className="input-field font-mono"
                />
              </div>

              <div className="md:col-span-3">
                <label htmlFor="testSplit" className="label">Test Split</label>
                <select
                  id="testSplit"
                  value={testSize}
                  onChange={(e) => setTestSize(e.target.value)}
                  className="input-field font-mono"
                >
                  <option value="0.15">15% Test</option>
                  <option value="0.2">20% Test</option>
                  <option value="0.25">25% Test</option>
                  <option value="0.3">30% Test</option>
                </select>
              </div>

              <div className="md:col-span-12">
                <button
                  type="submit"
                  disabled={training || !csvFile}
                  className="btn-primary text-xs sm:text-sm inline-flex items-center gap-2"
                >
                  {training ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Training Custom Pipeline...
                    </>
                  ) : (
                    <>
                      <Cpu className="w-4 h-4" />
                      Train &amp; Activate Custom Model
                    </>
                  )}
                </button>
              </div>
            </form>

            {customModel && (
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Active Custom Pipeline Metrics ({customModel.target_column})
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
                  <MiniMetric label="Accuracy" value={`${((customMetrics.accuracy || 0) * 100).toFixed(1)}%`} />
                  <MiniMetric label="Precision" value={`${((customMetrics.precision || 0) * 100).toFixed(1)}%`} />
                  <MiniMetric label="Recall" value={`${((customMetrics.recall || 0) * 100).toFixed(1)}%`} />
                  <MiniMetric label="F1-Score" value={`${((customMetrics.f1_score || 0) * 100).toFixed(1)}%`} />
                  <MiniMetric label="ROC-AUC" value={customMetrics.roc_auc != null ? `${(customMetrics.roc_auc * 100).toFixed(1)}%` : '—'} />
                  <MiniMetric label="Features" value={customFeatures.length} />
                </div>
              </div>
            )}
          </div>

          {customModel && customFeatures.length > 0 && (
            <div className="card space-y-4">
              <h3 className="text-sm font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                Test Custom Model Inference
              </h3>
              <form onSubmit={handleTestCustomPredict} className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {customFeatures.map((feat) => {
                    const isNum = (customModel.numeric_features || []).includes(feat)
                    return (
                      <div key={feat}>
                        <label className="label truncate">{feat}</label>
                        <input
                          type={isNum ? 'number' : 'text'}
                          step="any"
                          required
                          value={testInputs[feat] ?? ''}
                          onChange={(e) => setTestInputs((prev) => ({ ...prev, [feat]: e.target.value }))}
                          className="input-field font-mono text-xs"
                        />
                      </div>
                    )
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <button type="submit" disabled={testingCustom} className="btn-secondary text-xs sm:text-sm inline-flex items-center gap-2">
                    {testingCustom && <Loader2 className="w-4 h-4 animate-spin" />}
                    Run Custom Prediction
                  </button>
                  {testResult && (
                    <div className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100">
                      Prediction: <span className="font-mono text-teal-700 dark:text-teal-400">{String(testResult.prediction)}</span>
                      {testResult.probability != null && (
                        <> · Positive Probability: <span className="font-mono">{testResult.probability}%</span></>
                      )}
                    </div>
                  )}
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* ── TAB 4: SECURITY & OTP AUDIT ── */}
      {activeTab === 'security' && (
        <div className="space-y-5">
          {sysHealth && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <PostureCard
                icon={Database}
                title="MySQL Database"
                ok={sysHealth.database_connected}
                detail={sysHealth.database_connected ? 'Connected & healthy' : 'Connection error'}
              />
              <PostureCard
                icon={Cpu}
                title="ML Inference Engine"
                ok={sysHealth.ml_models_ready === sysHealth.ml_models_total}
                detail={`${sysHealth.ml_models_ready}/${sysHealth.ml_models_total} classifiers ready`}
              />
              <PostureCard
                icon={Mail}
                title="SMTP & Firebase Auth"
                ok={sysHealth.smtp_configured && Boolean(sysHealth.firebase_project_id)}
                detail={`SMTP ${sysHealth.smtp_configured ? 'OK' : 'Fallback'} · ${sysHealth.firebase_project_id || 'No Firebase'}`}
              />
              <PostureCard
                icon={Server}
                title="API Protection"
                ok={sysHealth.rate_limiting_enabled}
                detail={`bcrypt · JWT · ${sysHealth.max_payload_mb} MB cap · Rate Limit`}
              />
            </div>
          )}

          <div className="card space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  OTP &amp; Authentication Audit Log ({otpLogs.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Recent account verification, Google signup, password reset, and deletion OTP events.
                </p>
              </div>
              <button
                type="button"
                onClick={loadSecurity}
                disabled={secLoading}
                className="btn-secondary text-xs inline-flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${secLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            {otpLogs.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
                No OTP activity recorded yet.
              </p>
            ) : (
              <div className="overflow-x-auto -mx-6 px-6">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-3 pr-3 font-semibold">Email</th>
                      <th className="py-3 pr-3 font-semibold">Role</th>
                      <th className="py-3 pr-3 font-semibold">Purpose</th>
                      <th className="py-3 pr-3 font-semibold">Delivered To</th>
                      <th className="py-3 pr-3 font-semibold">Attempts</th>
                      <th className="py-3 pr-3 font-semibold">Status</th>
                      <th className="py-3 font-semibold">Created</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {otpLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50">
                        <td className="py-3 pr-3 font-mono text-xs text-slate-800 dark:text-slate-200">{log.email}</td>
                        <td className="py-3 pr-3 text-xs capitalize text-slate-600 dark:text-slate-300">{log.role}</td>
                        <td className="py-3 pr-3 font-mono text-xs text-slate-700 dark:text-slate-300">{log.purpose}</td>
                        <td className="py-3 pr-3 font-mono text-xs text-slate-500 dark:text-slate-400">{log.delivery_email_masked}</td>
                        <td className="py-3 pr-3 font-mono text-xs text-slate-700 dark:text-slate-300">{log.attempts}/5</td>
                        <td className="py-3 pr-3">
                          <span
                            className={
                              log.status === 'used'
                                ? 'badge-low'
                                : log.status === 'pending'
                                  ? 'badge-moderate'
                                  : 'badge-high'
                            }
                          >
                            {log.status}
                          </span>
                        </td>
                        <td className="py-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {log.created_at ? new Date(log.created_at).toLocaleString() : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function MetricCard({ icon: Icon, label, value, tone }) {
  return (
    <div className="card p-4">
      <div className={`w-8 h-8 rounded-lg flex items-center justify-center mb-2 ${tone}`}>
        <Icon className="w-4 h-4" />
      </div>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</p>
      <p className="text-xl font-extrabold font-mono text-slate-900 dark:text-white mt-0.5">{value}</p>
    </div>
  )
}

function MiniMetric({ label, value }) {
  return (
    <div className="bg-slate-50 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700 rounded-xl p-3">
      <p className="text-[11px] text-slate-500 dark:text-slate-400">{label}</p>
      <p className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">{value}</p>
    </div>
  )
}

function PostureCard({ icon: Icon, title, ok, detail }) {
  return (
    <div className="card p-4 space-y-1.5">
      <div className="flex items-center justify-between">
        <Icon className="w-4 h-4 text-slate-500 dark:text-slate-400" />
        <span className={ok ? 'badge-low' : 'badge-moderate'}>{ok ? 'Healthy' : 'Check'}</span>
      </div>
      <p className="text-sm font-bold text-slate-900 dark:text-white">{title}</p>
      <p className="text-xs text-slate-500 dark:text-slate-400">{detail}</p>
    </div>
  )
}
