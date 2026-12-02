import { useState, useEffect } from 'react'
import { supabase } from '../api/supabase'
import Spinner from '../components/Spinner'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faChevronLeft } from '@fortawesome/free-solid-svg-icons'
import { Link, useLocation } from 'react-router-dom'
import { notify } from '../lib/notify'
import { haptic } from '../lib/haptic'
import { friendlyAuthError } from '../lib/authError'
import { LEVELS, getFullName, cleanFullName, validateFullName, profileMetadata } from '../lib/profile'

function EditProfile() {
  const { state } = useLocation()
  const backPath = state?.from || '/account'
  const backLabel = state?.from === '/menu' ? 'Menu'
    : state?.from === '/' ? 'Tasks'
    : 'Manage account'
  const [email, setEmail] = useState('')
  const [fullName, setFullName] = useState('')
  const [level, setLevel] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const fetchProfile = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      const meta = session?.user?.user_metadata || {}
      setEmail(session?.user?.email || '')
      // Accounts made before the single name field only have first_name / last_name
      setFullName(getFullName(meta))
      setLevel(meta.level || '')
      setLoading(false)
    }
    fetchProfile()
  }, [])

  useEffect(() => {
    if (!error) return
    const timer = setTimeout(() => setError(''), 4000)
    return () => clearTimeout(timer)
  }, [error])

  const handleSave = async () => {
    const nameError = validateFullName(fullName)
    if (nameError) {
      setError(nameError)
      return
    }
    if (!level) {
      setError('Please select your level')
      return
    }

    setSaving(true)
    const { error: updateError } = await supabase.auth.updateUser({
      data: profileMetadata({ fullName, level })
    })
    setSaving(false)

    if (updateError) {
      haptic.error()
      setError(friendlyAuthError(updateError))
    } else {
      setFullName(cleanFullName(fullName))
      notify.success('Profile updated')
    }
  }

  if (loading) {
    return (
      <div className="loading-container">
        <Spinner size={36} />
      </div>
    )
  }

  return (
    <div>
      <div className="page-header">
        <Link to={backPath} className="back-link">
          <FontAwesomeIcon icon={faChevronLeft} /> {backLabel}
        </Link>
      </div>

      <div className="form-card">
        <h1 className="page-title bold" style={{ marginBottom: '24px' }}>Edit profile</h1>

        {error && <p className="form-error">{error}</p>}

        <div className="form-field">
          <label className="form-label" htmlFor="profile-email">Email</label>
          <input
            id="profile-email"
            className="form-input form-input-readonly"
            type="email"
            value={email}
            readOnly
            disabled
          />
          <span className="form-hint">This is the email you log in with</span>
        </div>

        <div className="form-field">
          <label className="form-label" htmlFor="profile-name">Full name</label>
          <input
            id="profile-name"
            className="form-input"
            type="text"
            autoComplete="name"
            autoCapitalize="words"
            placeholder="e.g. Chioma Okafor"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
          />
        </div>

        <div className="form-field">
          <label className="form-label" htmlFor="profile-level">Level</label>
          <select
            id="profile-level"
            className="form-input"
            value={level}
            onChange={(e) => setLevel(e.target.value)}
          >
            <option value="">Select your level</option>
            {LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
          </select>
          <span className="form-hint">This appears on your profile in the menu</span>
        </div>

        <button
          className="btn-primary"
          style={{ width: '100%', padding: '12px' }}
          onClick={handleSave}
          disabled={saving}
        >
          {saving ? (
            <>
              <Spinner size={14} />
              <span style={{ marginLeft: '10px' }}>Saving...</span>
            </>
          ) : 'Save changes'}
        </button>
      </div>
    </div>
  )
}

export default EditProfile
