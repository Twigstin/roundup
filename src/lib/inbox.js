// Gives people a one-tap way to reach their inbox from the "Check your email" page.
// Returns null for providers we don't know, and the page simply hides the button.

const PROVIDERS = [
  { domains: ['gmail.com', 'googlemail.com'], label: 'Open Gmail', url: 'https://mail.google.com/mail/u/0/#inbox' },
  { domains: ['outlook.com', 'hotmail.com', 'live.com', 'msn.com'], label: 'Open Outlook', url: 'https://outlook.live.com/mail/0/inbox' },
  { domains: ['yahoo.com', 'ymail.com'], label: 'Open Yahoo Mail', url: 'https://mail.yahoo.com' },
  { domains: ['icloud.com', 'me.com'], label: 'Open iCloud Mail', url: 'https://www.icloud.com/mail' }
]

export const getInboxLink = (email) => {
  const domain = (email || '').split('@')[1]?.trim().toLowerCase()
  if (!domain) return null
  const provider = PROVIDERS.find(p => p.domains.includes(domain))
  return provider ? { label: provider.label, url: provider.url } : null
}
