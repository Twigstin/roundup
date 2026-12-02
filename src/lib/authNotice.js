// One-time heads-ups for the auth screens, e.g. "that link has expired".
// Stored in sessionStorage so they survive the redirect but never come back on a later visit.

const KEY = 'roundup_auth_notice'
const TTL_MS = 10 * 60 * 1000

// notice: { mode: 'login' | 'signup' | 'forgot', message, verifyMessage? }
export const setAuthNotice = (notice) => {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...notice, at: Date.now() }))
  } catch {
    // storage unavailable; the notice just won't show
  }
}

// Read without removing (React may call state initializers twice in dev)
export const readAuthNotice = () => {
  try {
    const raw = sessionStorage.getItem(KEY)
    if (!raw) return null
    const notice = JSON.parse(raw)
    if (!notice?.message || Date.now() - (notice.at || 0) > TTL_MS) return null
    return notice
  } catch {
    return null
  }
}

export const clearAuthNotice = () => {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // nothing to clear
  }
}

// When an email link is expired or already used, Supabase sends the person back to the app with
// #error=access_denied&error_code=otp_expired&... in the URL. Returns null for a normal visit.
export const readLinkError = () => {
  if (typeof window === 'undefined') return null
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const query = new URLSearchParams(window.location.search)
  const code = hash.get('error_code') || query.get('error_code')
  const error = hash.get('error') || query.get('error')
  if (!code && error !== 'access_denied') return null
  return { code, error }
}
