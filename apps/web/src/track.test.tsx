import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { RaceWind } from './components/Motion.tsx'
import { drawRace, hoof, pulse } from './lib/gallop.ts'

describe('6.3: the track illustrates chain activity and never predicts payouts', () => {
  it('plants each foot during stance, lifts it on recovery and loops without a jump', () => {
    for (const fore of [true, false]) {
      expect(hoof(0, fore)).toEqual(hoof(1, fore))
      expect(hoof(0.04, fore).x).toBeGreaterThan(hoof(0.14, fore).x)
      expect(hoof(0.04, fore).y).toBe(0)
      expect(hoof(0.14, fore).y).toBe(0)
      expect(hoof(0.5, fore).y).toBeLessThan(-15)
      for (let i = 0; i < 100; i++) {
        const a = hoof(i / 100, fore),
          b = hoof((i + 1) / 100, fore)
        expect(a.y).toBeLessThanOrEqual(0)
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(8)
      }
    }
  })
  it('only pulses for new heights, including simultaneous Bitcoin and CKB updates', () => {
    const before = { ckb: 10, btc: 20 }
    expect(pulse(before, before)).toBe(0)
    expect(pulse(before, { ckb: 9, btc: 19 })).toBe(0)
    expect(pulse(before, { ckb: 11, btc: 20 })).toBe(1)
    expect(pulse(before, { ckb: 11, btc: 21 })).toBe(2)
    expect(pulse({}, before)).toBe(0)
  })
  it('restores each camera and limb transform between frames', () => {
    let depth = 0
    const gradient = { addColorStop: () => {} }
    const pen = new Proxy(
      {
        save: () => {
          depth++
        },
        restore: () => {
          expect(--depth).toBeGreaterThanOrEqual(0)
        },
        createLinearGradient: () => gradient,
        createRadialGradient: () => gradient,
      },
      { get: (obj, k) => Reflect.get(obj, k) ?? (() => {}) },
    )
    vi.stubGlobal('Path2D', class {})
    try {
      for (const width of [375, 930]) {
        drawRace(pen as unknown as CanvasRenderingContext2D, width, 240, 1, 0.5, 0, {})
        expect(depth).toBe(0)
      }
    } finally {
      vi.unstubAllGlobals()
    }
  })
  it('retains the underlying artwork until the canvas has actually painted', () => {
    const html = renderToStaticMarkup(<RaceWind ckb={33} btc={19} />)
    expect(html).toContain('<canvas')
    expect(html).toContain('data-ckb="33"')
    expect(html).toContain('data-btc="19"')
    expect(html).toContain('Pause')
    expect(html).not.toContain('data-painted')
  })
})
