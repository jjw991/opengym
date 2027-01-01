// Helpers for the add panel beside the routine editor on a wide screen (see RoutineSide.jsx).
import { defaultConfig, modeOf } from './history.js'
import { policyFor } from './progression.js'

// The last equipment filter belongs to this device (a desk and a phone want different ones), so
// it has its own localStorage key and never goes near the synced state.
const EQ_KEY = 'gym_picker_eq'
export function loadEq() {
  try { return localStorage.getItem(EQ_KEY) || '' } catch (e) { return '' }
}
export function saveEq(v) {
  try { if (v) localStorage.setItem(EQ_KEY, v); else localStorage.removeItem(EQ_KEY) } catch (e) { /* not remembered */ }
}

// One add per burst of clicks. Anything sooner than `ms` after the last click is ignored, whichever row it lands on,
// and an ignored click restarts the wait, so a run of quick clicks is still one add.
export function pickGuard(ms = 600) {
  let last = -Infinity
  return now => { const ok = now - last >= ms; last = now; return ok }
}

// Lets a clickable row be reached with Tab and chosen with Enter or Space.
// Not while a sheet is open: sheets don't take the focus, so the rows behind one can still get the key.
export const rowKeys = {
  role: 'button', tabIndex: 0,
  onKeyDown: e => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    if (!e.repeat && !e.currentTarget.ownerDocument.querySelector('.mback')) e.currentTarget.click()
  }
}

// The entry you get by opening the config sheet for a new exercise and saving it untouched.
// Keep in step with ExConfig's save() in sheets.jsx.
export function quickEntry(id, routine) {
  const cfg = defaultConfig(id)
  if (modeOf({ ...cfg, id }) === 'reps' && policyFor({ ...cfg, id }, routine, 'reps') === 'double') cfg.repsMin = Math.max(1, cfg.reps - 2)
  return { id, ...cfg }
}
