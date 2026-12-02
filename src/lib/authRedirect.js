// Where Supabase sends people after they tap the link in a confirmation email.
// Invited users keep their referral code through the redirect.
export const getRedirectUrl = () => {
  const pendingRef = localStorage.getItem('roundup_ref')
  return pendingRef ? `https://getroundup.app?ref=${pendingRef}` : 'https://getroundup.app'
}

export const RESET_REDIRECT_URL = 'https://getroundup.app'
