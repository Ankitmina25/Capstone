// context/AuthContext.jsx
// Manages JWT session state, current user profile, and role helpers (patient / admin).

import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { getCurrentUser, TOKEN_STORAGE_KEY } from '../services/api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_STORAGE_KEY) || '')
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem(TOKEN_STORAGE_KEY)))

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY)
    setToken('')
    setUser(null)
  }, [])

  const loginSession = useCallback((newToken, newUser) => {
    localStorage.setItem(TOKEN_STORAGE_KEY, newToken)
    setToken(newToken)
    setUser(newUser)
  }, [])

  useEffect(() => {
    const savedToken = localStorage.getItem(TOKEN_STORAGE_KEY)
    if (!savedToken) {
      setLoading(false)
      return
    }

    let active = true
    getCurrentUser()
      .then((res) => {
        if (active) setUser(res.user)
      })
      .catch(() => {
        if (active) logout()
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [logout])

  useEffect(() => {
    const handleUnauthorized = () => logout()
    window.addEventListener('glucosense:unauthorized', handleUnauthorized)
    return () => window.removeEventListener('glucosense:unauthorized', handleUnauthorized)
  }, [logout])

  const value = {
    user,
    token,
    loading,
    isAuthenticated: Boolean(user && token),
    isAdmin: user?.role === 'admin',
    isPatient: user?.role === 'patient',
    loginSession,
    logout,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider')
  }
  return ctx
}
