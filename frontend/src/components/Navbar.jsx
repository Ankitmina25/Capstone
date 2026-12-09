// components/Navbar.jsx
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity,
  BarChart3,
  FileSpreadsheet,
  History,
  LogIn,
  LogOut,
  Moon,
  ShieldCheck,
  Stethoscope,
  Sun,
  UserCog,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'

export default function Navbar() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { isAuthenticated, isAdmin, user, logout } = useAuth()
  const { isDark, toggleTheme } = useTheme()

  const links = isAuthenticated
    ? [
        { to: '/', label: 'Assessment', shortLabel: 'Assess', icon: Activity },
        ...(isAdmin ? [{ to: '/batch', label: 'Batch CSV', shortLabel: 'Batch', icon: FileSpreadsheet }] : []),
        { to: '/history', label: 'History', shortLabel: 'History', icon: History },
        { to: '/models', label: 'Models', shortLabel: 'Models', icon: BarChart3 },
        ...(isAdmin ? [{ to: '/admin', label: 'Admin', shortLabel: 'Admin', icon: UserCog }] : []),
      ]
    : [{ to: '/models', label: 'Model Metrics', shortLabel: 'Models', icon: BarChart3 }]

  function handleLogout() {
    logout()
    navigate('/login', { replace: true })
  }

  const onAuthRoute = ['/login', '/register', '/forgot-password', '/patient/login', '/admin/login'].includes(pathname)

  return (
    <header className="sticky top-0 z-30 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        {/* Brand */}
        <Link to={isAuthenticated ? '/' : '/login'} className="flex items-center gap-2.5 group shrink-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-teal-600 to-cyan-700 text-white flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
            <Stethoscope className="w-5 h-5" />
          </div>
          <div className="hidden sm:block">
            <div className="flex items-center gap-1.5">
              <span className="font-display font-bold text-slate-900 dark:text-white text-base leading-none">
                GlucoSense
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-wider bg-teal-50 text-teal-700 border border-teal-200 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-500/30 px-1.5 py-0.5 rounded-md">
                XAI
              </span>
            </div>
            <p className="hidden xl:block text-[11px] text-slate-500 dark:text-slate-400 leading-none mt-1">
              Explainable Diabetes Risk Platform
            </p>
          </div>
        </Link>

        {/* Navigation Links */}
        <nav aria-label="Primary" className="min-w-0">
          <ul className="flex items-center gap-1 bg-slate-100/80 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-200/60 dark:border-slate-700/70">
            {links.map(({ to, label, shortLabel, icon: Icon }) => {
              const active = pathname === to
              return (
                <li key={to} className="shrink-0">
                  <Link
                    to={to}
                    className={`flex items-center gap-1.5 px-2.5 lg:px-3 py-1.5 rounded-lg text-xs lg:text-[13px] font-medium transition-all whitespace-nowrap ${
                      active
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/50 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-700/60'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-teal-600 dark:text-teal-400' : 'text-slate-400 dark:text-slate-400'}`} />
                    <span className="hidden md:inline">{label}</span>
                    <span className="hidden sm:inline md:hidden">{shortLabel}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>

        {/* Theme Toggle + Account Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-amber-300 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center justify-center shadow-sm transition-colors"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {isAuthenticated ? (
            <>
              <Link
                to="/account"
                title="Account & Privacy"
                className="flex items-center gap-2 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/80 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 transition-colors"
              >
                {user?.avatar_url ? (
                  <img
                    src={user.avatar_url}
                    alt={user.name}
                    className="w-5 h-5 rounded-full object-cover shrink-0"
                  />
                ) : (
                  <ShieldCheck className={`w-4 h-4 shrink-0 ${isAdmin ? 'text-indigo-600 dark:text-indigo-400' : 'text-teal-600 dark:text-teal-400'}`} />
                )}
                <div className="hidden lg:block leading-none">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 max-w-[100px] truncate">
                    {user?.name}
                  </p>
                  <p className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 mt-0.5">
                    {user?.role}
                  </p>
                </div>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                className="btn-secondary text-xs inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5"
              >
                <LogOut className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </>
          ) : !onAuthRoute ? (
            <Link
              to="/login"
              className="btn-primary text-xs py-2 px-3.5 inline-flex items-center gap-1.5"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign In
            </Link>
          ) : null}
        </div>
      </div>
    </header>
  )
}
