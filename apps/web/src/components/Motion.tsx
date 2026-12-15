import { useEffect, useRef, useState } from 'react'
import { useCopy } from '../copy/index.ts'
import { drawRace, pulse, type Tips } from '../lib/gallop.ts'
import { left } from '../lib/market.ts'

export function RaceWind({ ckb, btc }: Tips) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const tips = useRef<Tips>({ ckb, btc })
  const position = useRef({ t: 0, stride: 0 })
  const [paused, pause] = useState(false)
  const zh = useCopy().zh
  useEffect(() => {
    tips.current = { ckb, btc }
  }, [ckb, btc])
  useEffect(() => {
    const el = canvas.current
    if (!el || !window.matchMedia || !window.IntersectionObserver || !window.Path2D) return
    const ctx = el.getContext('2d')
    if (!ctx) return
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let { t, stride } = position.current
    let visible = false,
      frame = 0,
      prev = 0,
      light = 0,
      level = 0,
      speed = 1
    let last = tips.current
    function draw(now: number) {
      frame = requestAnimationFrame(draw)
      if (now - prev < 1000 / 45) return
      const dt = prev ? Math.min(0.055, (now - prev) / 1000) : 0
      prev = now
      const w = el!.clientWidth,
        h = el!.clientHeight
      if (!w || !h) return
      const ratio = Math.min(devicePixelRatio || 1, 2)
      const width = Math.round(w * ratio),
        height = Math.round(h * ratio)
      if (el!.width !== width || el!.height !== height) {
        el!.width = width
        el!.height = height
      }
      const next = tips.current
      const change = pulse(last, next)
      if (change && (change >= level || !light)) {
        level = change
        light = 1
      }
      last = next
      light = Math.max(0, light - dt / (level === 2 ? 2.8 : 1.45))
      const target =
        1 + (((next.ckb ?? 0) % 7) - 3) * 0.027 + 0.065 * Math.sin(t * 0.57) + light * level * 0.18
      speed += (target - speed) * Math.min(1, dt * 2.2)
      t += dt * speed
      stride += dt * speed * 1.54
      drawRace(ctx!, width, height, t, stride, light ? level - 1 + light : 0, next)
      if (!el!.dataset.painted) el!.dataset.painted = 'true'
    }
    function update() {
      cancelAnimationFrame(frame)
      prev = 0
      if (motion.matches) delete el!.dataset.painted
      if (!paused && visible && !document.hidden && !motion.matches) frame = requestAnimationFrame(draw)
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      update()
    })
    observer.observe(el)
    motion.addEventListener('change', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      position.current = { t, stride }
      observer.disconnect()
      motion.removeEventListener('change', update)
      document.removeEventListener('visibilitychange', update)
      cancelAnimationFrame(frame)
    }
  }, [paused])
  const label = paused ? (zh ? '继续赛马动画' : 'Resume animation') : zh ? '暂停赛马动画' : 'Pause animation'
  return (
    <>
      <canvas className="wind" ref={canvas} data-ckb={ckb} data-btc={btc} aria-hidden="true" />
      <button
        type="button"
        aria-label={label}
        title={label}
        className="wind-toggle"
        onClick={() => pause(!paused)}
      >
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
          <path fill="currentColor" d={paused ? 'M4 2 L14 8 L4 14 Z' : 'M3 2H6V14H3Z M10 2H13V14H10Z'} />
        </svg>
      </button>
    </>
  )
}

export function ClockDigits({ seconds }: { seconds: number }) {
  const value = left(Math.max(0, seconds))
  return (
    <b role="timer" aria-label={value}>
      {Array.from(value, (digit, i) => (
        <i key={i + '-' + digit} aria-hidden="true">
          {digit}
        </i>
      ))}
    </b>
  )
}

export function Confirmations({ depth }: { depth: number }) {
  return (
    <div className="confirmations" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((block) => (
        <i key={block} data-confirmed={block <= depth} style={{ animationDelay: block * 55 + 'ms' }} />
      ))}
    </div>
  )
}
