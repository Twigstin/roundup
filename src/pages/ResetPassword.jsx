import { useState, useEffect } from 'react'
import { supabase } from '../api/supabase'
import Spinner from '../components/Spinner'
import Field from '../components/AuthField'
import { haptic } from '../lib/haptic'
import { friendlyAuthError } from '../lib/authError'
import { setAuthNotice } from '../lib/authNotice'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faLock, faEye, faEyeSlash, faCheck } from '@fortawesome/free-solid-svg-icons'

const MIN_PASSWORD_LENGTH = 6
const AUTO_CONTINUE_MS = 2500

// The page people land on after tapping the link in the "reset your password" email.
// main.jsx shows it when Supabase raises the PASSWORD_RECOVERY event.
function ResetPassword({ onDone }) {
  const [accountEmail, setAccountEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [linkExpired, setLinkExpired] = useState(false)
  const [success, setSuccess] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setAccountEmail(session?.user?.email || '')
    })
  }, [])

  useEffect(() => {
    if (!error) return
    const timer = setTimeout(() => setError(''), 5000)
    return () => clearTimeout(timer)
  }, [error])

  // After success, carry on into the app by themselves (or sooner via the button)
  useEffect(() => {
    if (!success) return
    const timer = setTimeout(() => onDone(), AUTO_CONTINUE_MS)
    return () => clearTimeout(timer)
  }, [success])

  const showError = (msg) => {
    haptic.error()
    setError(msg)
  }

  const handleReset = async (e) => {
    e.preventDefault()
    setError('')

    if (password.length < MIN_PASSWORD_LENGTH) {
      return showError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
    }

    if (password !== confirmPassword) {
      return showError('Passwords do not match')
    }

    setLoading(true)
    const { error } = await supabase.auth.updateUser({ password })
    setLoading(false)

    if (error) {
      // The reset session lasts a limited time. If it ran out, the only way forward is a new link.
      if (/session/i.test(error.message)) {
        haptic.error()
        setLinkExpired(true)
      } else {
        showError(friendlyAuthError(error))
      }
    } else {
      haptic.success()
      setSuccess(true)
    }
  }

  const handleRequestNewLink = async () => {
    setAuthNotice({
      mode: 'forgot',
      message: 'Your reset link has expired. Enter your email and we\'ll send you a new one.'
    })
    await supabase.auth.signOut() // Root switches to the auth screen, which shows the notice
  }

  const lengthOk = password.length >= MIN_PASSWORD_LENGTH
  const showMatch = confirmPassword.length > 0
  const matches = password === confirmPassword

  return (
    <div className="auth-page">
      <div className="auth-shell">
        <div className="about-logo-circle auth-logo">
          <img
            src="https://aqndgxltxpgovpedspzf.supabase.co/storage/v1/object/public/roundup-images/roundup-icon.png"
            style={{ width: '100%', height: '100%', borderRadius: '13px' }}
            alt="Roundup logo"
          />
        </div>

        {linkExpired ? (
          <>
            <h1 className="auth-title bold">Link expired</h1>
            <p className="auth-subtitle">
              For your security, reset links only work for a short time.
            </p>
            <button type="button" className="auth-submit" onClick={handleRequestNewLink}>
              Get a new reset link
            </button>
          </>
        ) : success ? (
          <div className="auth-sent">
            <div className="auth-sent-icon">
              <FontAwesomeIcon icon={faCheck} />
            </div>
            <h1 className="auth-title bold" style={{ marginBottom: 0 }}>Password updated</h1>
            <p className="auth-sent-text">
              You're all set. Use your new password next time you log in.
            </p>
            <button type="button" className="auth-submit" onClick={onDone}>
              Continue to Roundup
            </button>
          </div>
        ) : (
          <>
            <h1 className="auth-title bold">Create a new password</h1>
            <p className="auth-subtitle">
              {accountEmail
                ? <>For <strong style={{ color: '#111', wordBreak: 'break-all' }}>{accountEmail}</strong></>
                : "Choose a password you'll remember"}
            </p>

            {error && <p className="auth-alert auth-alert-error" role="alert">{error}</p>}

            <form className="auth-form" onSubmit={handleReset}>
              <Field
                id="reset-password"
                label="New password"
                icon={faLock}
                hint={
                  <span className={lengthOk ? 'auth-hint-ok' : ''}>
                    {lengthOk ? '✓ ' : ''}At least {MIN_PASSWORD_LENGTH} characters
                  </span>
                }
              >
                <input
                  id="reset-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoFocus
                  autoComplete="new-password"
                  placeholder="New password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="auth-field-input auth-field-input-eye"
                />
                <button
                  type="button"
                  className="auth-eye"
                  onClick={() => setShowPassword(s => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  <FontAwesomeIcon icon={showPassword ? faEyeSlash : faEye} />
                </button>
              </Field>

              <Field
                id="reset-confirm"
                label="Confirm new password"
                icon={faLock}
                hint={showMatch
                  ? <span className={matches ? 'auth-hint-ok' : 'auth-hint-bad'}>
                      {matches ? '✓ Passwords match' : "Passwords don't match yet"}
                    </span>
                  : undefined}
              >
                <input
                  id="reset-confirm"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  placeholder="Confirm new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="auth-field-input"
                />
              </Field>

              <button className="auth-submit" type="submit" disabled={loading}>
                {loading ? (
                  <>
                    <Spinner size={14} /><span>Updating...</span>
                  </>
                ) : 'Update password'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  )
}

export default ResetPassword
