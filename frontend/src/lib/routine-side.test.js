import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { loadEq, saveEq, quickEntry, pickGuard, rowKeys } from './routine-side.js'
import { EXDB } from './exercises.js'

const lift = EXDB.find(e => e.bp === 'chest').id
const cardio = EXDB.find(e => e.bp === 'cardio').id

describe('quickEntry', () => {
  it('matches an untouched config sheet for a lift', () => {
    expect(quickEntry(lift, { ex: [] })).toEqual({ id: lift, sets: 3, reps: 10, weight: 0, mode: 'reps' })
  })
  it('fills the rep range when the routine uses double progression', () => {
    expect(quickEntry(lift, { prog: 'double', ex: [] }).repsMin).toBe(8)
    expect(quickEntry(lift, { prog: 'linear', ex: [] })).not.toHaveProperty('repsMin')
  })
  it('gives cardio time and speed only, whatever the routine rule is', () => {
    expect(quickEntry(cardio, { prog: 'double', ex: [] })).toEqual({ id: cardio, sets: 1, min: 20, speed: 8 })
  })
})

describe('pickGuard', () => {
  const run = times => { const ok = pickGuard(); return times.map(ok) }
  it('takes the first click, and a later separate one', () => { expect(run([5, 605, 2000])).toEqual([true, true, true]) })
  it('makes a double click one add, whichever row the second click hits', () => { expect(run([1000, 1120])).toEqual([true, false]) })
  it('counts ignored clicks, so three clicks 350 ms apart add once', () => { expect(run([0, 350, 700, 1300])).toEqual([true, false, false, true]) })
  it('is separate for each panel', () => { expect(pickGuard()(0)).toBe(true); expect(pickGuard()(1)).toBe(true) })
})

describe('rowKeys', () => {
  const press = (key, repeat = false, sheet = null) => {
    let clicks = 0, stopped = 0
    rowKeys.onKeyDown({ key, repeat, preventDefault: () => stopped++, currentTarget: { click: () => clicks++, ownerDocument: { querySelector: () => sheet } } })
    return [clicks, stopped]
  }
  it('chooses on Enter and Space, once while held, and leaves other keys alone', () => {
    expect(press('Enter')).toEqual([1, 1]); expect(press(' ')).toEqual([1, 1])
    expect(press('Enter', true)).toEqual([0, 1]); expect(press('Tab')).toEqual([0, 0])
  })
  it('does nothing behind an open sheet', () => {
    expect(press('Enter', false, {})).toEqual([0, 1])
  })
})

describe('remembered equipment', () => {
  let data
  beforeEach(() => {
    data = {}
    globalThis.localStorage = {
      getItem: k => (k in data ? data[k] : null),
      setItem: (k, v) => { data[k] = String(v) },
      removeItem: k => { delete data[k] }
    }
  })
  afterEach(() => { delete globalThis.localStorage })

  it('is empty until something is chosen', () => { expect(loadEq()).toBe('') })
  it('comes back, and is forgotten when cleared', () => {
    saveEq('dumbbell'); expect(loadEq()).toBe('dumbbell')
    saveEq(''); expect(loadEq()).toBe('')
  })
  it('never touches the saved training data', () => {
    data.gym_state_v1 = '{"_ts":1}'
    saveEq('cable')
    expect(data).toEqual({ gym_state_v1: '{"_ts":1}', gym_picker_eq: 'cable' })
  })
  it('survives storage being blocked', () => {
    globalThis.localStorage = { getItem() { throw new Error('no') }, setItem() { throw new Error('no') } }
    expect(loadEq()).toBe('')
    expect(() => saveEq('cable')).not.toThrow()
  })
})
