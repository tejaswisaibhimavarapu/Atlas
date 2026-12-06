import { type FormEvent, useState } from 'react'


export interface UseAuthOptions {
  onLoginSuccess: (username: string) => Promise<void>
}

export function useAuth({ onLoginSuccess }: UseAuthOptions) {
  const [username, setUsername] = useState('')
  const [loginName, setLoginName] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [authError, setAuthError] = useState('')

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!loginName.trim() || !loginPassword.trim()) return setAuthError('Enter a username and password.')
    try {
      const credentials = { username: loginName.trim(), password: loginPassword }
      const register = await fetch('/api/auth/register', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(credentials) })
      const result = register.ok || register.status !== 409
        ? register
        : await fetch('/api/auth/login', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(credentials) })
      const payload = await result.json() as { user?: { username: string }; error?: string }
      if (!result.ok || !payload.user) return setAuthError(payload.error ?? 'Could not sign in.')
      setAuthError('')
      setUsername(payload.user.username)
      await onLoginSuccess(payload.user.username)
    } catch {
      setAuthError('The Atlas API is not running. Start npm run dev:api and try again.')
    }
  }

  const handleLogout = async (onLogout: () => void) => {
    try { await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }) } catch { /* Local state must still be cleared if the API is unavailable. */ }
    setUsername('')
    onLogout()
  }

  const initUser = async (
    loadActivity: () => Promise<void>,
    restoreLatestDataset: () => Promise<void>,
    loadDatasets: () => Promise<void>,
  ) => {
    try {
      const result = await fetch('/api/auth/me', { credentials: 'include' })
      if (!result.ok) return
      const payload = await result.json() as { user: { username: string } }
      setUsername(payload.user.username)
      await loadActivity()
      await restoreLatestDataset()
      await loadDatasets()
    } catch {
      setAuthError('Atlas could not restore your workspace. Refresh and try again.')
    }
  }

  return {
    username,
    setUsername,
    loginName,
    setLoginName,
    loginPassword,
    setLoginPassword,
    authError,
    setAuthError,
    handleLogin,
    handleLogout,
    initUser,
  }
}
