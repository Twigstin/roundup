import { useState, useEffect } from 'react'
import posthog from 'posthog-js'
import { supabase } from '../api/supabase'
import Spinner from '../components/Spinner'
import { haptic } from '../lib/haptic'
import { friendlyAuthError } from '../lib/authError'
import { getRedirectUrl, RESET_REDIRECT_URL } from '../lib/authRedirect'
import { getInboxLink } from '../lib/inbox'
import { savePendingVerification } from '../lib/pendingVerification'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faEnvelope } from '@fortawesome/free-solid-svg-icons'

const RESEND_SECONDS = 60

const STEPS = {
  signup: [
    { title: 'Open the email from Roundup', hint: 'Not there? Check your Spam or Promotions folder.' },
    { title: 'Tap the confirmation link inside', hint: 'It only takes a second.' },
    { title: "You're in", hint: "You'll be signed in automatically." }
  ],
  reset: [
    { title: 'Open the email from Roundup', hint: 'Not there? Check your Spam or Promotions folder.' },
    { title: 'Tap the reset link inside', hint: '' },
    { title: 'Choose a new password', hint: '' }
  ]
}

// The dedicated "check your email" page shown after sign up, after a reset request,
// and when someone tries to log in before confirming their email.
//  - password is only in memory (never stored); it lets "I've confirmed" log them in directly
//  - notice is an optional heads-up shown at the top (e.g. "your email isn't confirmed yet")
function VerifyEmail({ kind, email, password, notice, initialCooldown = 0, onChangeEmail, onBackToLogin }) {
  const [cooldown, setCooldown] = useState(initialCooldown)
  const [resending, setResending] = useState(false)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const isSignup = kind === 'signup'
  const inbox = getInboxLink(email)

  useEffect(() => {
    posthog.capture('verify_email_shown', { kind, from_login: !!notice })
    // Only on first show
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = setTimeout(() => setCooldown(c => c - 1), 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  useEffect(() => {
    if (!error) return
    const timer = setTimeout(() => setError(''), 5000)
    return () => clearTimeout(timer)
  }, [error])

  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(''), 4000)
    return () => clearTimeout(timer)
  }, [message])

  const showError = (msg) => { setError(msg); haptic.error() }

  const handleResend = async () => {
    if (cooldown > 0 || resending) return
    setResending(true)
    setError('')

    const { error } = isSignup
      ? await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: getRedirectUrl() } })
      : await supabase.auth.resetPasswordForEmail(email, { redirectTo: RESET_REDIRECT_URL })

    setResending(false)

    if (error) {
      showError(friendlyAuthError(error))
      return
    }

    haptic.success()
    posthog.capture('verify_email_resent', { kind })
    if (isSignup) savePendingVerification(email) // restarts the cooldown across refreshes
    setMessage('Sent again. Check your inbox and spam folder.')
    setCooldown(RESEND_SECONDS)
  }

  // "I've confirmed my email": log them straight in with the password they just typed.
  // After a refresh we no longer have it, so this just takes them to the log in form.
  const handleConfirmed = async () => {
    if (!password) {
      onBackToLogin()
      return
    }

    setChecking(true)
    setError('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setChecking(false)

    if (!error) return // the session change takes them into the app

    if (error.message === 'Email not confirmed') {
      showError("We haven't seen your confirmation yet. Open the email we sent and tap the link, then try again.")
    } else {
      showError(friendlyAuthError(error))
    }
  }

  const steps = STEPS[kind] || STEPS.signup

  return (
    <div className="auth-page">
      <div className="auth-shell">
        <div className="auth-sent">
          <div className="auth-sent-icon">
            <FontAwesomeIcon icon={faEnvelope} />
          </div>

          <h1 className="auth-title bold" style={{ marginBottom: 0 }}>Check your email</h1>

          <p className="auth-sent-text">
            {isSignup
              ? <>We sent a confirmation link to<br /><strong>{email}</strong></>
              : <>If an account exists for<br /><strong>{email}</strong><br />we sent a link to reset your password.</>}
          </p>

          {notice && <p className="auth-alert auth-alert-info" role="status">{notice}</p>}
          {error && <p className="auth-alert auth-alert-error" role="alert">{error}</p>}
          {message && <p className="auth-alert auth-alert-success" role="status">{message}</p>}

          <ol className="auth-steps">
            {steps.map((step, i) => (
              <li key={step.title} className="auth-step">
                <span className="auth-step-num">{i + 1}</span>
                <span>
                  <span className="auth-step-title">{step.title}</span>
                  {step.hint && <span className="auth-step-hint">{step.hint}</span>}
                </span>
              </li>
            ))}
          </ol>

          {inbox && (
            <a
              className="auth-submit auth-submit-link"
              href={inbox.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {inbox.label}
            </a>
          )}

          {isSignup && (
            <button
              type="button"
              className={inbox ? 'auth-secondary-btn' : 'auth-submit'}
              onClick={handleConfirmed}
              disabled={checking}
            >
              {checking ? (
                <>
                  <Spinner size={14} /><span style={{ marginLeft: '10px' }}>Checking...</span>
                </>
              ) : password ? "I've confirmed my email" : "I've confirmed, log me in"}
            </button>
          )}

          <p className="auth-switch" style={{ marginTop: '4px' }}>
            Didn't get it?{' '}
            <button
              type="button"
              className="auth-link"
              onClick={handleResend}
              disabled={cooldown > 0 || resending}
            >
              {resending ? 'Sending...' : cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend email'}
            </button>
          </p>

          <p className="auth-switch" style={{ marginTop: '0' }}>
            {isSignup && (
              <>
                <button type="button" className="auth-link auth-link-muted" onClick={onChangeEmail}>
                  Wrong email? Use a different one
                </button>
                <br />
              </>
            )}
            <button type="button" className="auth-link auth-link-muted" onClick={onBackToLogin}>
              Back to log in
            </button>
          </p>
        </div>
      </div>
    </div>
  )
}

export default VerifyEmail
