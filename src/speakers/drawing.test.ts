import { describe, expect, it } from 'vitest'
import realLibrary from '../../data/speakers.json'
import { drawingKind } from './drawing'

describe('speaker drawings', () => {
  it('gives each real model its own drawing', () => {
    const kinds = realLibrary.speakers.map((s) => drawingKind(s.id))
    expect(kinds).not.toContain('generic')
    expect(new Set(kinds).size).toBe(realLibrary.speakers.length)
  })

  it('gives an imported or unknown model the generic drawing', () => {
    expect(drawingKind('my-imported-box')).toBe('generic')
    expect(drawingKind('toString')).toBe('generic')
  })
})
