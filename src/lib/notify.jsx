import { toast } from 'sonner'
import { haptic } from './haptic'

const SUCCESS_MS = 3000
const ERROR_MS = 6000
const UNDO_MS = 5000
const LOADING_DELAY_MS = 400

const DEFAULT_ERROR = 'Something went wrong. Please try again.'

const withOffline = (message) =>
  typeof navigator !== 'undefined' && navigator.onLine === false
    ? `${message} You're offline.`
    : message

const resolve = (value, arg) => (typeof value === 'function' ? value(arg) : value)

function ProgressBar({ done, total }) {
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0
  return (
    <div
      className="toast-progress"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
    >
      <div className="toast-progress-fill" style={{ width: `${pct}%` }} />
    </div>
  )
}

export const notify = {
  // opts: any sonner option, plus { haptic: false } to skip the pulse.
  // For Undo: notify.success('Task archived', { action: { label: 'Undo', onClick } })
  success(message, { haptic: buzz = true, ...opts } = {}) {
    const hasAction = !!opts.action
    toast.success(message, { duration: hasAction ? UNDO_MS : SUCCESS_MS, ...opts })
    if (buzz) haptic.success()
  },

  error(message = DEFAULT_ERROR, { haptic: buzz = true, ...opts } = {}) {
    toast.error(withOffline(message), { duration: ERROR_MS, ...opts })
    if (buzz) haptic.error()
  },

  info(message, opts = {}) {
    toast(message, { duration: SUCCESS_MS, ...opts })
  },

  dismiss: (id) => toast.dismiss(id),

  // Runs an async task with feedback. Never throws: resolves to { ok, data } or { ok, error }.
  //  - loading: shown only if the task is still running after `delay` ms
  //  - success: string or (data) => string. A falsy result shows no success toast.
  //  - error:   string or (err) => string
  async run(task, { loading, success, error, delay = LOADING_DELAY_MS, haptic: buzz = true } = {}) {
    const id = `run-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    let settled = false
    let timer = null

    if (loading) {
      timer = setTimeout(() => {
        if (!settled) toast.loading(loading, { id })
      }, delay)
    }

    try {
      const data = await (typeof task === 'function' ? task() : task)
      settled = true
      clearTimeout(timer)

      const message = resolve(success, data)
      if (message) {
        toast.success(message, { id, duration: SUCCESS_MS })
        if (buzz) haptic.success()
      } else {
        toast.dismiss(id)
      }
      return { ok: true, data }
    } catch (err) {
      settled = true
      clearTimeout(timer)
      console.error(err)

      toast.error(withOffline(resolve(error, err) || DEFAULT_ERROR), { id, duration: ERROR_MS })
      if (buzz) haptic.error()
      return { ok: false, error: err }
    }
  },

  // Determinate progress toast for chunked work (import, bulk delete).
  // const p = notify.progress('Deleting students…', 500)
  // p.update(200); p.success('500 students deleted'); p.error("Couldn't finish deleting.")
  progress(label, total) {
    const id = toast.loading(label, { description: <ProgressBar done={0} total={total} /> })

    return {
      update(done, text) {
        toast.loading(text ?? label, { id, description: <ProgressBar done={done} total={total} /> })
      },
      success(message) {
        toast.success(message, { id, description: undefined, duration: SUCCESS_MS })
        haptic.success()
      },
      error(message = DEFAULT_ERROR) {
        toast.error(withOffline(message), { id, description: undefined, duration: ERROR_MS })
        haptic.error()
      },
      dismiss() {
        toast.dismiss(id)
      }
    }
  }
}
