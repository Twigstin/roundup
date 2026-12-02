// Haptic feedback via the Web Vibration API.
// Works on Android Chrome/Firefox. iOS Safari/PWAs ignore it, so every call is a safe no-op there.
//
// Durations matter: many Android motors (especially budget phones) ignore pulses shorter
// than ~20-25ms, so these are deliberately longer than you'd use on an iPhone.

const STORAGE_KEY = 'roundup_haptics'

let warned = false

const isSupported = () =>
  typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'

const isEnabled = () => {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off'
  } catch {
    return true
  }
}

// Returns true when the browser accepted the request (it can still stay silent if the
// phone is in silent / Do Not Disturb / battery saver mode)
const buzz = (pattern) => {
  if (!isSupported() || !isEnabled()) return false
  try {
    const accepted = navigator.vibrate(pattern)
    if (!accepted && !warned) {
      warned = true
      console.warn('[haptic] navigator.vibrate returned false: blocked or unsupported here')
    }
    return accepted
  } catch {
    // vibrate can throw in some embedded browsers; feedback is optional, so ignore
    return false
  }
}

export const haptic = {
  // Light tick: toggles, chips, row selection
  tap: () => buzz(25),
  // Short pulse: a save, create or delete finished
  success: () => buzz(40),
  // Double pulse: something failed or was rolled back
  error: () => buzz([60, 50, 60]),

  // Used by the "Test vibration" button in Menu. Must be called straight from a tap.
  // Ignores the on/off switch so the device itself can be checked.
  test: () => {
    if (!isSupported()) return false
    try {
      return navigator.vibrate(250)
    } catch {
      return false
    }
  },

  isSupported,
  isEnabled,
  setEnabled: (on) => {
    try {
      localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off')
    } catch {
      // storage unavailable (private mode); nothing to persist
    }
  }
}
