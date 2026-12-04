// components/Navbar.jsx
import { Link, useLocation } from 'react-router-dom'
import { Activity, BarChart3, FileSpreadsheet, History, Stethoscope } from 'lucide-react'

const links = [
  { to: '/',        label: 'Risk Assessment', icon: Activity },
  { to: '/batch',   label: 'Batch CSV',       icon: FileSpreadsheet },
  { to: '/history', label: 'History',         icon: History },
  { to: '/models',  label: 'Model Metrics',   icon: BarChart3 },
]

export default function Navbar() {
  const { pathname } = useLocation()

  return (
    <header className="sticky top-0 z-30 bg-white/85 backdrop-blur-md border-b border-slate-200/80">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        {/* Brand */}
        <Link to="/" className="flex items-center gap-3 group">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-teal-600 to-cyan-700 text-white flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
            <Stethoscope className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display font-bold text-slate-900 text-base leading-none">
                GlucoSense
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-wider bg-teal-50 text-teal-700 border border-teal-200 px-1.5 py-0.5 rounded-md">
                XAI
              </span>
            </div>
            <p className="text-[11px] text-slate-500 leading-none mt-1">
              Explainable Diabetes Risk Platform
            </p>
          </div>
        </Link>

        {/* Navigation Links */}
        <nav aria-label="Primary">
          <ul className="flex items-center gap-1 bg-slate-100/80 p-1 rounded-xl border border-slate-200/60">
            {links.map(({ to, label, icon: Icon }) => {
              const active = pathname === to
              return (
                <li key={to}>
                  <Link
                    to={to}
                    className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-all ${
                      active
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${active ? 'text-teal-600' : 'text-slate-400'}`} />
                    <span className="hidden sm:inline">{label}</span>
                    <span className="sm:hidden">{label.split(' ')[0]}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>
      </div>
    </header>
  )
}
