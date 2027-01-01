import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ExercisePicker } from '../sheets.jsx'
import { t } from '../lib/i18n.js'
import { pickGuard } from '../lib/routine-side.js'
import { loadOfRoutine, rankOf, MUSCLE_NAME } from '../lib/muscles.js'
import BodyMap from './BodyMap.jsx'
import './RoutineSide.css'

// Same breakpoint as the desktop block in index.css.
const mq = typeof matchMedia === 'function' ? matchMedia('(min-width:1000px)') : null
const subscribe = fn => { mq?.addEventListener('change', fn); return () => mq?.removeEventListener('change', fn) }
export const useWide = () => useSyncExternalStore(subscribe, () => !!mq?.matches)

// Right-hand side of the routine editor on a wide screen: what the routine covers, and the
// exercise picker, both always in view. Choosing an exercise adds it straight away.
export default function RoutineSide({ routine, body, onAdd }) {
  const box = useRef(null)
  const [fresh] = useState(() => pickGuard())
  const [added, setAdded] = useState('')
  useEffect(() => {
    if (!added) return
    const tm = setTimeout(() => setAdded(''), 2200)
    return () => clearTimeout(tm)
  }, [added])

  const pick = ex => {
    if (!fresh(performance.now())) return   // a double click is one add
    onAdd(ex)
    setAdded(t('“{0}” added to {1}', ex.n, routine.name))
  }
  // A new search or filter starts at the top of the results.
  const toTop = () => { const l = box.current?.querySelector('.list'); if (l) l.scrollTop = 0 }

  const load = loadOfRoutine(routine)
  return <aside className="rside">
    {/* there, at the same height, for an empty routine too: nothing below may move when you add */}
    <div className="card rside-map">
      <BodyMap load={load} body={body} />
      <div className="grow">
        <h2>{t('What this session hits')}</h2>
        <div className="mchips">{rankOf(load).worked.slice(0, 6).map(m => <span key={m} className="mchip">{t(MUSCLE_NAME[m])}</span>)}</div>
      </div>
    </div>
    <div className="card rside-pick" ref={box} onInput={toTop} onClick={e => { if (e.target.closest('.chip')) toTop() }}>
      <ExercisePicker onPick={pick} rememberEq />
      <div className="rside-added" role="status">{added}</div>
    </div>
  </aside>
}
