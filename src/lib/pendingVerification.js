// Remembers that someone signed up but hasn't confirmed their email yet, so the
// "Check your email" page survives a refresh or a closed tab instead of dropping
// them back on the log in form. Only the email and send time are stored, never the password.

const KEY = 'roundup_pending_verification'
const TTL_MS = 24 * 60 * 60 * 1000 // forget after a day

export const savePendingVerification = (email, sentAt = Date.now()) => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ email, sentAt }))
  } catch {
    // storage unavailable (private mode); the page just won't survive a refresh
  }
}

export const getPendingVerification = () => {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const pending = JSON.parse(raw)
    if (!pending?.email || Date.now() - (pending.sentAt || 0) > TTL_MS) {
      localStorage.removeItem(KEY)
      return null
    }
    return pending
  } catch {
    return null
  }
}

export const clearPendingVerification = () => {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // nothing to clear
  }
}
