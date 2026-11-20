import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faEllipsisVertical } from '@fortawesome/free-solid-svg-icons'

function RowMenu({ label, items }) {
  const [open, setOpen] = useState(false)
  const [flipUp, setFlipUp] = useState(false)
  const wrapperRef = useRef(null)
  const menuRef = useRef(null)

  // Listeners exist only while this menu is open. Opening another row's
  // menu is a pointerdown outside this wrapper, so this one closes itself.
  useEffect(() => {
    if (!open) return

    const onPointerDown = (e) => {
      if (!wrapperRef.current?.contains(e.target)) setOpen(false)
    }
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }

    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  // Flip upward when there isn't room below (last rows on screen)
  useLayoutEffect(() => {
    if (!open) {
      setFlipUp(false)
      return
    }
    const menu = menuRef.current
    const wrapper = wrapperRef.current
    if (!menu || !wrapper) return

    const menuH = menu.offsetHeight
    const rect = wrapper.getBoundingClientRect()
    const spaceBelow = window.innerHeight - rect.bottom
    setFlipUp(spaceBelow < menuH + 12 && rect.top > menuH + 12)
  }, [open])

  return (
    <div className="kebab-wrapper row-menu" ref={wrapperRef}>
      <button
        type="button"
        className="kebab-btn"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(prev => !prev)}
      >
        <FontAwesomeIcon icon={faEllipsisVertical} />
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          className={`kebab-menu ${flipUp ? 'kebab-menu-up' : ''}`}
        >
          {items.map(item => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              className={`kebab-menu-item ${item.danger ? 'kebab-menu-item-danger' : ''}`}
              onClick={() => {
                setOpen(false)
                item.onClick()
              }}
            >
              <FontAwesomeIcon icon={item.icon} /> {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default RowMenu