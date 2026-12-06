import type { FormEvent } from 'react'

type AuthScreenProps = {
  username: string
  password: string
  error: string
  onUsernameChange: (value: string) => void
  onPasswordChange: (value: string) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}

export function AuthScreen({ username, password, error, onUsernameChange, onPasswordChange, onSubmit }: AuthScreenProps) {
  return <main className="login-screen"><form className="login-card" onSubmit={onSubmit}><div className="brand login-brand"><span className="brand-mark">A</span><span>Atlas</span></div><p className="eyebrow">YOUR DATA WORKSPACE</p><h1>Make sense of your data.</h1><p className="login-copy">Sign in to upload files, ask questions, and keep a private analysis timeline.</p><label>Username<input value={username} onChange={(event) => onUsernameChange(event.target.value)} placeholder="Choose a username" autoComplete="username" /></label><label>Password<input type="password" value={password} onChange={(event) => onPasswordChange(event.target.value)} placeholder="At least 8 characters" autoComplete="current-password" /></label>{error && <p className="auth-error">{error}</p>}<button className="login-button" type="submit">Enter workspace <span>↗</span></button><small className="login-note">New usernames are created automatically. Use a unique password with at least 8 characters.</small></form></main>
}
