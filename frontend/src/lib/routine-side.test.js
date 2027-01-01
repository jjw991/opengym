import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { loadEq, saveEq, quickEntry } from './routine-side.js'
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
