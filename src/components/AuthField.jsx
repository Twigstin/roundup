import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'

// One labeled field with a leading icon, shared by the auth screens
function AuthField({ id, label, icon, children, hint }) {
  return (
    <div className="auth-field">
      <label htmlFor={id} className="auth-label">{label}</label>
      <div className="auth-control">
        <FontAwesomeIcon icon={icon} className="auth-control-icon" />
        {children}
      </div>
      {hint && <p className="auth-hint">{hint}</p>}
    </div>
  )
}

export default AuthField
