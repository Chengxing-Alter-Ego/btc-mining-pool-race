import { useEffect, useRef, useState } from 'react'
import { useCopy } from '../copy/index.ts'
import { advance, paintRace, raceState, type Tips } from '../lib/gallop.ts'
import { left } from '../lib/market.ts'

export function RaceWind({ ckb, btc, art, field, finish, resultLabel, onPause, replayHeight }: Tips & { resultLabel?:string; onPause?: (value:boolean)=>void; replayHeight?:number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const tips = useRef<Tips>({ ckb, btc, art, field, finish })
  const [race] = useState(() => raceState({ ckb, btc, art, field, finish }))
  const stage = useRef<HTMLDivElement>(null)
  const [expanded, expand] = useState(false)
  const [canExpand, enable] = useState(() => typeof document !== 'undefined' && !!document.fullscreenEnabled)
  useEffect(() => {
    const sync = () => expand(document.fullscreenElement === stage.current)
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])
  async function toggle() {
    try {
      if (document.fullscreenElement === stage.current) await document.exitFullscreen()
      else await stage.current?.requestFullscreen()
    } catch {
      enable(false)
    }
  }
  const [paused, pause] = useState(false)
  const zh = useCopy().zh
  useEffect(() => {
    tips.current = { ckb, btc, art, field, finish }
  }, [ckb, btc, art, field, finish])
  useEffect(() => {
    const el = canvas.current
    if (!el || !window.matchMedia || !window.IntersectionObserver || !window.Path2D) return
    const ctx = el.getContext('2d')
    if (!ctx) return
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let visible = false,
      frame = 0,
      prev = 0
    const region=Intl.DateTimeFormat().resolvedOptions().timeZone.split('/')[0]
    const scenery=region==='Asia' ? 1 : region==='America' ? 2 : 0
    let minute=-1,hour=0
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
      const bucket=Math.floor(Date.now()/60000)
      if(minute!==bucket){
        const wall=new Date()
        hour=wall.getHours()+wall.getMinutes()/60
        minute=bucket
      }
      advance(race,{...tips.current,scenery,hour},dt)
      paintRace(ctx!, width, height, race)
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
      observer.disconnect()
      motion.removeEventListener('change', update)
      document.removeEventListener('visibilitychange', update)
      cancelAnimationFrame(frame)
    }
  }, [paused, race])
  const label = paused ? (zh ? '继续赛马动画' : 'Resume animation') : zh ? '暂停赛马动画' : 'Pause animation'
  const screenLabel = expanded ? (zh ? '退出全屏' : 'Exit fullscreen') : (zh ? '全屏观赛' : 'View fullscreen')
  const hint = zh ? '最新 BTC 区块驱动的动画，与开奖结果无关' : 'Art driven by the latest BTC block, independent of payouts'
  const shown = paused ? race.tips : { btc, art }
  return (
    <div className="wind-world" ref={stage} data-scene={finish===undefined?'live':finish==='pasture'?'rest':'victory'}>
      <canvas className="wind" ref={canvas} data-ckb={ckb} data-btc={btc} aria-hidden="true" />
      <button
        type="button"
        aria-label={label}
        title={label}
        className="wind-toggle"
        onClick={() => { pause(!paused); onPause?.(!paused) }}
      >
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
          <path fill="currentColor" d={paused ? 'M4 2 L14 8 L4 14 Z' : 'M3 2H6V14H3Z M10 2H13V14H10Z'} />
        </svg>
      </button>
      <div className="wind-controls">
        {shown.btc != null && shown.art && (
          <span className="wind-source" title={hint} aria-label={hint}>
            <i>₿</i> #{shown.btc.toLocaleString('en-US')}
            <span> · {shown.art.hash.slice(-6)}</span>
          </span>
        )}
        {canExpand && (
          <button className="wind-screen" type="button" title={screenLabel} aria-label={screenLabel} onClick={toggle}>
            <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7">
              <path d={expanded ? 'M1 5H5V1 M11 1V5H15 M1 11H5V15 M11 15V11H15' : 'M6 2H2V6 M10 2H14V6 M2 10V14H6 M10 14H14V10'} />
            </svg>
          </button>
        )}
      </div>
      {expanded && <div className="wind-caption">
        {!paused && replayHeight && <b>{zh ? '回看区块' : 'Replay block'} #{replayHeight.toLocaleString('en-US')} · {field?.hit == null ? (zh?'无命中':'No match') : '#' + (field.hit+1) + (zh?' 加速':' surges')}</b>}
        {shown.art && <b>Coinbase · BTC #{shown.btc?.toLocaleString('en-US')} · {shown.art.total.toLocaleString('en-US')} sat · {shown.art.outputs} {zh ? '个输出' : 'outputs'}</b>}
        {resultLabel ?? (shown.art ? hint : zh ? '赛道动画 · 未使用实时区块数据' : 'Illustration · no live block data')}
      </div>}
    </div>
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
