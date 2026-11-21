// Haptic feedback via the Web Vibration API.
// Works on Android Chrome/Firefox. iOS Safari/PWAs ignore it, so every call is a safe no-op there.

const STORAGE_KEY = 'roundup_haptics'

const isSupported = () =>
  typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'

const isEnabled = () => {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off'
  } catch {
    return true
  }
}

const buzz = (pattern) => {
  if (!isSupported() || !isEnabled()) return
  try {
    navigator.vibrate(pattern)
  } catch {
    // vibrate can throw in some embedded browsers; feedback is optional, so ignore
  }
}

export const haptic = {
  // Light tick: toggles, chips, row selection
  tap: () => buzz(10),
  // Short pulse: a save, create or delete finished
  success: () => buzz(15),
  // Double pulse: something failed or was rolled back
  error: () => buzz([20, 50, 20]),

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
