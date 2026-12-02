// Shared profile helpers (signup and Edit profile use the same rules).
//
// The name is collected as ONE "Full name" field and stored as `full_name`.
// first_name / last_name are still written (derived from it) because the avatar letter,
// the dashboard greeting and the menu all read them. Only `full_name` is the source of truth.

export const LEVELS = ['100L', '200L', '300L', '400L', '500L', '600L']

// Letters from any alphabet (so ọ, ṣ, ẹ, é are fine), combining marks, spaces, . ' ’ -
const NAME_PATTERN = /^[\p{L}\p{M}][\p{L}\p{M}\s.'’-]*$/u

export const cleanFullName = (value) => (value || '').trim().replace(/\s+/g, ' ')

// Returns an error message, or '' when the name is fine
export const validateFullName = (value) => {
  const name = cleanFullName(value)
  if (!name) return 'Please enter your name'
  if (name.length < 2) return 'That name looks too short'
  if (name.length > 80) return 'That name is too long'
  if (!NAME_PATTERN.test(name)) {
    return 'Names can only contain letters, spaces, hyphens and apostrophes'
  }
  return ''
}

// "Chioma Ada Okafor" -> { first_name: 'Chioma', last_name: 'Ada Okafor' }
export const splitFullName = (value) => {
  const [first = '', ...rest] = cleanFullName(value).split(' ')
  return { first_name: first, last_name: rest.join(' ') }
}

// What gets written to Supabase user_metadata
export const profileMetadata = ({ fullName, level }) => ({
  full_name: cleanFullName(fullName),
  ...splitFullName(fullName),
  level
})

// Reads the full name back, including accounts created before full_name existed
export const getFullName = (meta = {}) =>
  cleanFullName(meta.full_name || [meta.first_name, meta.last_name].filter(Boolean).join(' '))
