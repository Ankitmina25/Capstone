import { BrowserRouter as Router, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { AuthProvider, useAuth } from './context/AuthContext'
import { ThemeProvider } from './context/ThemeContext'
import Navbar from './components/Navbar'
import Home from './pages/Home'
import ResultPage from './pages/ResultPage'
import HistoryPage from './pages/HistoryPage'
import ModelsPage from './pages/ModelsPage'
import BatchPage from './pages/BatchPage'
import AuthPage from './pages/AuthPage'
import AdminDashboardPage from './pages/AdminDashboardPage'
import AccountPage from './pages/AccountPage'

function AuthGate({ children, requireAdmin = false }) {
  const { isAuthenticated, isAdmin, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="card max-w-sm mx-auto text-center py-14 space-y-3">
        <Loader2 className="w-6 h-6 animate-spin text-teal-600 dark:text-teal-400 mx-auto" />
        <p className="text-sm text-slate-600 dark:text-slate-300 font-medium">Restoring your session...</p>
      </div>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />
  }

  if (requireAdmin && !isAdmin) {
    return <Navigate to="/" replace />
  }

  return children
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <Router>
          <div className="min-h-screen flex flex-col">
            <Navbar />
          <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8">
            <Routes>
              {/* Auth Routes */}
              <Route path="/login" element={<AuthPage defaultRole="patient" defaultMode="login" />} />
              <Route path="/register" element={<AuthPage defaultRole="patient" defaultMode="register" />} />
              <Route path="/forgot-password" element={<AuthPage defaultRole="patient" defaultMode="forgot" />} />
              <Route path="/patient/login" element={<AuthPage defaultRole="patient" defaultMode="login" />} />
              <Route path="/admin/login" element={<AuthPage defaultRole="admin" defaultMode="login" />} />

              {/* Public Model Benchmarks */}
              <Route path="/models" element={<ModelsPage />} />

              {/* Authenticated Patient & Admin Routes */}
              <Route
                path="/"
                element={
                  <AuthGate>
                    <Home />
                  </AuthGate>
                }
              />
              <Route
                path="/result"
                element={
                  <AuthGate>
                    <ResultPage />
                  </AuthGate>
                }
              />
              <Route
                path="/result/:id"
                element={
                  <AuthGate>
                    <ResultPage />
                  </AuthGate>
                }
              />
              <Route
                path="/history"
                element={
                  <AuthGate>
                    <HistoryPage />
                  </AuthGate>
                }
              />
              <Route
                path="/account"
                element={
                  <AuthGate>
                    <AccountPage />
                  </AuthGate>
                }
              />

              {/* Admin-Only Routes */}
              <Route
                path="/batch"
                element={
                  <AuthGate requireAdmin>
                    <BatchPage />
                  </AuthGate>
                }
              />
              <Route
                path="/admin"
                element={
                  <AuthGate requireAdmin>
                    <AdminDashboardPage />
                  </AuthGate>
                }
              />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
          <footer className="border-t border-slate-200/70 dark:border-slate-800 bg-white/60 dark:bg-slate-900/60 py-5 mt-12 transition-colors">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <p>GlucoSense XAI — Explainable Machine Learning Capstone</p>
              <p>Educational &amp; awareness use only. Not a substitute for professional medical diagnosis.</p>
            </div>
          </footer>
        </div>
      </Router>
    </AuthProvider>
  </ThemeProvider>
  )
}
