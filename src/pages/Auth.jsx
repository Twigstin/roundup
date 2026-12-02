import { useState, useEffect } from "react";
import { supabase } from "../api/supabase";
import Spinner from "../components/Spinner";
import Field from "../components/AuthField";
import VerifyEmail from "./VerifyEmail";
import { haptic } from "../lib/haptic";
import { friendlyAuthError } from "../lib/authError";
import { LEVELS, validateFullName, profileMetadata, cleanFullName } from "../lib/profile";
import { getRedirectUrl, RESET_REDIRECT_URL } from "../lib/authRedirect";
import { savePendingVerification, getPendingVerification, clearPendingVerification } from "../lib/pendingVerification";
import { readAuthNotice, clearAuthNotice } from "../lib/authNotice";

import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faLock, faEnvelope, faEye, faEyeSlash, faUser, faGraduationCap, faChevronDown } from '@fortawesome/free-solid-svg-icons'

const MIN_PASSWORD_LENGTH = 6
const RESEND_SECONDS = 60

// Seconds left before they can ask for another email (survives a page refresh)
const remainingCooldown = (sentAt) =>
  Math.max(0, RESEND_SECONDS - Math.floor((Date.now() - (sentAt || 0)) / 1000))

const COPY = {
  login: { title: 'Welcome back!', subtitle: 'Log in to continue to Roundup' },
  signup: { title: 'Create an account', subtitle: 'Set up Roundup for your class in minutes' },
  forgot: { title: 'Reset your password', subtitle: "Enter your email and we'll send you a reset link" }
}

export const Auth = () => {
  // Invited users (a referral link was opened) land on sign up instead of log in
  // Someone who signed up but hasn't confirmed yet comes back to the "Check your email" page
  const [initialPending] = useState(getPendingVerification)

  // A one-time heads-up from elsewhere (e.g. an expired link), shown above the form
  const [linkNotice] = useState(readAuthNotice)
  const [notice, setNotice] = useState(linkNotice?.message || '')
  useEffect(() => { clearAuthNotice() }, [])

  const [mode, setMode] = useState(() => linkNotice?.mode || (localStorage.getItem('roundup_ref') ? 'signup' : 'login'))
  const [fullName, setFullName] = useState("");
  const [level, setLevel] = useState("");
  const [email, setEmail] = useState(initialPending?.email || "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // The separate "Check your email" page: { kind: 'signup' | 'reset', email, password, notice, cooldown }
  const [verify, setVerify] = useState(() =>
    initialPending
      ? { kind: 'signup', email: initialPending.email, password: '', notice: linkNotice?.verifyMessage || '', cooldown: remainingCooldown(initialPending.sentAt) }
      : null
  )

  useEffect(() => {
    if (!error) return
    const timer = setTimeout(() => setError(''), 4000)
    return () => clearTimeout(timer)
  }, [error])

  const showError = (msg) => { setError(msg); haptic.error() }

  // Keeps the typed email, clears everything else
  const switchMode = (next) => {
    setMode(next)
    setError('')
    setNotice('')
    setPassword('')
    setShowPassword(false)
  }

  const handleSignUp = async () => {
    const nameError = validateFullName(fullName)
    if (nameError) return showError(nameError)
    if (!level) return showError('Please select your level')
    if (password.length < MIN_PASSWORD_LENGTH) {
      return showError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
    }

    setLoading(true)
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: getRedirectUrl(),
        // Saved straight into user_metadata, so there is no separate profile step later
        data: profileMetadata({ fullName, level })
      }
    })
    setLoading(false)

    if (error) {
      showError(friendlyAuthError(error))
    } else if (data?.user?.identities?.length === 0) {
      // The email already exists, but enumeration protection returned a fake success
      showError('An account with this email already exists. Please log in instead.')
    } else {
      haptic.success()
      savePendingVerification(email)
      setVerify({ kind: 'signup', email, password, notice: '', cooldown: RESEND_SECONDS })
    }
  }

  const handleLogin = async () => {
    setLoading(true)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setLoading(false)

    if (!error) return // the session change takes the user into the app

    if (error.message === 'Email not confirmed') {
      // Send them to the "Check your email" page instead of leaving them retrying log in.
      // sentAt = 0 so they can resend straight away.
      savePendingVerification(email, 0)
      setVerify({
        kind: 'signup',
        email,
        password,
        notice: "Your email isn't confirmed yet. Open the email we sent you and tap the confirmation link.",
        cooldown: 0
      })
    } else if (error.message === 'Invalid login credentials') {
      showError('Incorrect email or password. Please check your details and try again.')
    } else {
      showError(friendlyAuthError(error))
    }
  }

  const handleForgot = async () => {
    setLoading(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: RESET_REDIRECT_URL
    })
    setLoading(false)

    if (error) {
      showError(friendlyAuthError(error))
    } else {
      haptic.success()
      setVerify({ kind: 'reset', email, password: '', notice: '', cooldown: RESEND_SECONDS })
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setNotice('')

    if (mode === 'signup') await handleSignUp()
    else if (mode === 'forgot') await handleForgot()
    else await handleLogin()
  }

  // Wrong email on the "Check your email" page: back to sign up with their details still filled in
  const handleChangeEmail = () => {
    clearPendingVerification()
    setVerify(null)
    setMode('signup')
    setPassword('')
  }

  const handleBackToLogin = () => {
    clearPendingVerification()
    setVerify(null)
    setMode('login')
    setPassword('')
  }

  const isSignUp = mode === 'signup'
  const isForgot = mode === 'forgot'
  const { title, subtitle } = COPY[mode]

  const submitLabel = isSignUp ? 'Create account' : isForgot ? 'Send reset link' : 'Log in'
  const loadingLabel = isForgot ? 'Sending...' : 'Please wait...'

  if (verify) {
    return (
      <VerifyEmail
        kind={verify.kind}
        email={verify.email}
        password={verify.password}
        notice={verify.notice}
        initialCooldown={verify.cooldown}
        onChangeEmail={handleChangeEmail}
        onBackToLogin={handleBackToLogin}
      />
    )
  }

  return (
    <div className="auth-page">
      <div className="auth-shell">
        <div className="about-logo-circle auth-logo">
          <img
            src="https://aqndgxltxpgovpedspzf.supabase.co/storage/v1/object/public/roundup-images/roundup-icon.png"
            style={{ width: "100%", height: "100%", borderRadius: "13px" }}
            alt="Roundup logo"
          />
        </div>

        <h1 className="auth-title bold">{title}</h1>
        {subtitle && <p className="auth-subtitle">{subtitle}</p>}

        {notice && <p className="auth-alert auth-alert-notice" role="status">{notice}</p>}
        {error && <p className="auth-alert auth-alert-error" role="alert">{error}</p>}

        <>
            <form className="auth-form" onSubmit={handleSubmit}>
              {isSignUp && (
                <div className="auth-fade-in">
                  <Field id="auth-name" label="Full name" icon={faUser}>
                    <input
                      id="auth-name"
                      type="text"
                      required
                      autoComplete="name"
                      autoCapitalize="words"
                      placeholder="e.g. Austin Aniobi"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      onBlur={() => setFullName(cleanFullName(fullName))}
                      className="auth-field-input"
                    />
                  </Field>
                </div>
              )}

              <Field id="auth-email" label="Email" icon={faEnvelope}>
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  inputMode="email"
                  autoCapitalize="none"
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="auth-field-input"
                />
              </Field>

              {!isForgot && (
                <Field
                  id="auth-password"
                  label="Password"
                  icon={faLock}
                  hint={isSignUp ? `At least ${MIN_PASSWORD_LENGTH} characters` : undefined}
                >
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete={isSignUp ? 'new-password' : 'current-password'}
                    placeholder="Enter your password"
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
              )}

              {isSignUp && (
                <div className="auth-fade-in">
                  <Field id="auth-level" label="Level" icon={faGraduationCap}>
                    <select
                      id="auth-level"
                      required
                      value={level}
                      onChange={(e) => setLevel(e.target.value)}
                      className={`auth-field-input auth-field-select ${level ? '' : 'auth-select-empty'}`}
                    >
                      <option value="">Select your level</option>
                      {LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
                    </select>
                    <FontAwesomeIcon icon={faChevronDown} className="auth-control-chevron" />
                  </Field>
                </div>
              )}

              {mode === 'login' && (
                <div className="auth-forgot-row">
                  <button
                    type="button"
                    className="auth-link auth-link-muted"
                    onClick={() => switchMode('forgot')}
                  >
                    Forgot password?
                  </button>
                </div>
              )}

              <button className="auth-submit" type="submit" disabled={loading}>
                {loading ? (
                  <>
                    <Spinner size={14} /><span>{loadingLabel}</span>
                  </>
                ) : submitLabel}
              </button>
            </form>

            <p className="auth-switch">
              {isForgot ? (
                <>
                  Remembered it?{' '}
                  <button type="button" className="auth-link" onClick={() => switchMode('login')}>
                    Back to log in
                  </button>
                </>
              ) : (
                <>
                  {isSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
                  <button
                    type="button"
                    className="auth-link"
                    onClick={() => switchMode(isSignUp ? 'login' : 'signup')}
                  >
                    {isSignUp ? 'Log in' : 'Sign up'}
                  </button>
                </>
              )}
            </p>
        </>
      </div>
    </div>
  );
};
