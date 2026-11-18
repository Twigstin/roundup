import { useState, useEffect, useRef } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faChevronDown, faChevronUp } from '@fortawesome/free-solid-svg-icons'

const THRESHOLD = 10   // ignore scroll deltas smaller than this (px)
const EDGE = 80        // how close to top/bottom counts as "at" the edge (px)
const IDLE_MS = 2000   // fade out after this long without scrolling

function ScrollFab({ lifted }) {
  const [visible, setVisible] = useState(false)
  const [direction, setDirection] = useState('down')

  const lastY = useRef(0)
  const dirRef = useRef('down')
  const idleTimer = useRef(null)
  const ticking = useRef(false)

  useEffect(() => {
    lastY.current = window.scrollY

    const update = () => {
      ticking.current = false

      const y = window.scrollY
      const max = document.documentElement.scrollHeight - window.innerHeight

      // Page isn't scrollable
      if (max <= 0) {
        setVisible(false)
        return
      }

      // Direction, ignoring jitter. lastY only moves once the threshold is
      // passed, so many tiny deltas still add up to a real direction change.
      const delta = y - lastY.current
      if (Math.abs(delta) >= THRESHOLD) {
        dirRef.current = delta > 0 ? 'down' : 'up'
        lastY.current = y
      }

      const atTop = y < EDGE
      const atBottom = y > max - EDGE

      if (atTop) {
        setVisible(false)
        return
      }

      setDirection(atBottom ? 'up' : dirRef.current)
      setVisible(true)

      clearTimeout(idleTimer.current)
      idleTimer.current = setTimeout(() => setVisible(false), IDLE_MS)
    }

    const onScroll = () => {
      if (ticking.current) return
      ticking.current = true
      requestAnimationFrame(update)
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      clearTimeout(idleTimer.current)
    }
  }, [])

  const handleClick = () => {
    const top = direction === 'up'
      ? 0
      : document.documentElement.scrollHeight
    window.scrollTo({ top, behavior: 'smooth' })
  }

  return (
    <button
      type="button"
      className={`scroll-fab ${visible ? 'scroll-fab-visible' : ''} ${lifted ? 'scroll-fab-lifted' : ''}`}
      onClick={handleClick}
      aria-label={direction === 'up' ? 'Scroll to top' : 'Scroll to bottom'}
      tabIndex={visible ? 0 : -1}
    >
      <FontAwesomeIcon icon={direction === 'up' ? faChevronUp : faChevronDown} />
    </button>
  )
}

export default ScrollFab