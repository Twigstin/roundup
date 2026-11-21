// Turns raw Supabase auth errors into something a student can act on.
export const friendlyAuthError = (err) => {
  const message = err?.message || ''
  if (/failed to fetch|network|load failed/i.test(message)) {
    return "Can't reach the server. Check your connection and try again."
  }
  return message || 'Something went wrong. Please try again.'
}
