import { useEffect, useId, useRef, useState } from 'react'
import { useCopy } from '../copy/index.ts'
import type { RoundSummary } from '../data/feed.ts'
import type { SourceConfig } from '../data/networks.ts'
import type { Form } from '../lib/form.ts'
import { formatShare, formatCkb } from '../lib/format.ts'
import { kit, silk, type View } from '../lib/runners.ts'
import { RaceWallet } from './RaceWallet.tsx'
import './FieldBar.css'

type Props = {
  r: RoundSummary
  form: Form
  view: View
  mine: number[]
  follow: (view: View) => void
  profile?: SourceConfig
  sent: (hash: string) => void
}

const phoneQuery = '(max-width: 840px)'

export function FieldBar({ r, form, view, mine, profile, follow, sent }: Props) {
  const { zh } = useCopy()
  const id = useId()
  const [expanded, expand] = useState(false)
  const [mobile, setMobile] = useState(() => globalThis.matchMedia?.(phoneQuery).matches ?? false)
  const [byStake, setByStake] = useState(r.groups.length > 6)
  const [pages, setPages] = useState({ back: false, next: false })
  const [choice, pick] = useState<number>()
  const [busy, wait] = useState(false)
  const strip = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLElement>(null)
  const action = zh ? '点选赛马下注' : 'Pick to bet'
  const all = zh ? '全部 ' + r.groups.length + ' 匹' : 'All ' + r.groups.length
  const close = zh ? '收起' : 'Close'
  useEffect(() => {
    const media = globalThis.matchMedia?.(phoneQuery)
    if (!media) return
    const update = () => {
      setMobile(media.matches)
      if (media.matches) expand(false)
    }
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  useEffect(() => {
    const list = strip.current
    if (!list || mobile || r.groups.length <= 4) return
    const lane = list.parentElement!
    const gap = parseFloat(getComputedStyle(list).columnGap) || 0
    const capacity = (width: number) => Math.max(1, Math.floor((width + gap) / (158 + gap)))
    const edges = () => {
      // The arrows take space inside the lane. Check the full width to avoid a resize loop.
      const overflow = r.groups.length > capacity(lane.clientWidth)
      const back = overflow && list.scrollLeft > 1
      const next = overflow && list.scrollLeft + list.clientWidth < list.scrollWidth - 1
      setPages(prev => prev.back === back && prev.next === next ? prev : { back, next })
    }
    const measure = () => {
      const count = Math.min(r.groups.length, capacity(list.clientWidth))
      list.style.setProperty('--card-width', ((list.clientWidth + gap) / count - gap) + 'px')
      edges()
    }
    measure()
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : undefined
    observer?.observe(list)
    list.addEventListener('scroll', edges)
    window.addEventListener('resize', measure)
    return () => {
      observer?.disconnect()
      list.removeEventListener('scroll', edges)
      list.style.removeProperty('--card-width')
      window.removeEventListener('resize', measure)
    }
  }, [mobile, r.groups.length])
  const paged = !mobile && (pages.back || pages.next)
  function move(direction: number) {
    const list = strip.current
    if (!list) return
    const gap = parseFloat(getComputedStyle(list).columnGap) || 0
    list.scrollBy({
      left: direction * (list.clientWidth + gap),
      behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    })
  }
  useEffect(() => {
    const bar = panel.current
    if (!bar) return
    if (expanded) bar.scrollIntoView?.({ block: 'nearest' })
    else if (choice !== undefined) {
      // Keep the follow shot in view on phones. The wallet action can sit below the fold.
      const track = bar.previousElementSibling
      const input = bar.querySelector('.ticket-field')
      if (track?.matches('.hero') && input) {
        const top = track.getBoundingClientRect().top
        const bottom = input.getBoundingClientRect().bottom
        if (top < 0 || bottom > window.innerHeight)
          window.scrollBy?.({ top: Math.max(top, bottom - window.innerHeight + 8) })
      } else bar.scrollIntoView?.({ block: 'nearest' })
    }
  }, [expanded, choice])
  const n = form.blocks.length
  const hits = zh ? (n ? '近 ' + n + ' 块命中率' : '近期命中率') : n ? 'Hits · last ' + n : 'Hits · recent'
  const share = zh ? '本场下注占比' : 'Stake share'
  const windowLabel = zh
    ? n ? '最新 ' + n + ' 个 BTC 区块，单块奖励占比达到 90% 算命中' : '暂无近期 BTC 区块数据'
    : n ? 'Latest ' + n + ' BTC blocks · A hit requires at least 90% of the block reward' : 'Recent BTC blocks unavailable'
  const focus = typeof view === 'number' ? view : view === 'auto' ? mine[0] : undefined
  const visible = focus ?? choice
  const order = r.groups.map((_, i) => i)
  const ranked = mobile ? byStake : order.length > 6
  if (ranked)
    order.sort((a, b) => (r.stakes[b] === r.stakes[a] ? a - b : r.stakes[b] > r.stakes[a] ? 1 : -1))
  const position = visible === undefined ? -1 : order.indexOf(visible)
  useEffect(() => {
    const list = strip.current
    if (!list) return
    const target =
      list.querySelector<HTMLElement>('[data-focus=true]') ??
      list.querySelector<HTMLElement>('[aria-pressed=true]')
    list.scrollLeft = target ? target.offsetLeft - (list.clientWidth - target.offsetWidth) / 2 : 0
    list.scrollTop = target ? target.offsetTop - (list.clientHeight - target.offsetHeight) / 2 : 0
  }, [visible, position, ranked, mobile, paged])
  const name = (i: number) => '#' + (i + 1) + ' ' + silk(i, zh)
  const rate = (i: number) => (n ? formatShare(BigInt(form.counts[i]), BigInt(n)) : '–')
  const ratio = (i: number) => formatShare(r.stakes[i], r.fresh)
  function choose(i: number) {
    if (busy) return
    const next = choice === i && !expanded ? undefined : i
    pick(next)
    follow(next ?? 'auto')
    expand(false)
  }
  return (
    <section ref={panel} className="field-bar" aria-label={zh ? '赛马对比' : 'Compare horses'}>
      <div className="field-summary" data-small={order.length <= 4} data-picking={choice === undefined}>
        {mobile && order.length > 4 && (
          <div className="field-sort" role="group" aria-label={zh ? '赛马排序' : 'Sort horses'}>
            <b>{zh ? '共 ' + order.length + ' 匹' : order.length + ' horses'}</b>
            <button type="button" aria-pressed={byStake} onClick={() => setByStake(true)}>
              {zh ? '按下注占比' : 'By stake share'}
            </button>
            <button type="button" aria-pressed={!byStake} onClick={() => setByStake(false)}>
              {zh ? '按马号' : 'By number'}
            </button>
          </div>
        )}
        <div className="field-labels">
          {!mobile && order.length > 4 ? (
            <button
              type="button"
              className="open-field"
              disabled={busy}
              aria-expanded={expanded}
              aria-controls={id}
              onClick={() => expand(!expanded)}
            >
              {expanded ? close : all}
              <span aria-hidden="true">{expanded ? '⌃' : '›'}</span>
            </button>
          ) : <b>{profile ? action : zh ? '赛马对比' : 'Compare'}</b>}
          <span>{hits}</span>
          <span>{share}</span>
        </div>
        <div className="field-lane">
          {paged && (
            <button type="button" className="field-step" disabled={!pages.back}
              aria-label={zh ? '上一组赛马' : 'Previous horses'} aria-controls={id + '-strip'} onClick={() => move(-1)}>
              <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                <path d="M12.5 4 6.5 10l6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          )}
          <div className="field-scroll" ref={strip} id={id + '-strip'}>
            {order.map((i) => (
              <button
                type="button"
                key={i}
                className="form-runner"
                style={kit(i)}
                data-focus={i === focus}
                data-mine={mine.includes(i)}
                aria-pressed={choice === i}
                title={r.groups[i].name || name(i)}
                disabled={busy}
                aria-label={[name(i), profile ? action : '', hits + ' ' + rate(i), share + ' ' + ratio(i)].filter(Boolean).join(', ')}
                onClick={() => choose(i)}
              >
                <b>
                  {name(i)}
                  {mine.includes(i) && ' •'}
                  {choice === i ? (
                    <em>{zh ? '已选' : 'Selected'}</em>
                  ) : profile && (
                    <svg className="pick-arrow" aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">
                      <path d="M8 2v12m-5-5 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </b>
                <span>{rate(i)}</span>
                <strong>{ratio(i)}</strong>
              </button>
            ))}
          </div>
          {paged && (
            <button type="button" className="field-step" disabled={!pages.next}
              aria-label={zh ? '下一组赛马' : 'Next horses'} aria-controls={id + '-strip'} onClick={() => move(1)}>
              <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                <path d="M7.5 4l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          )}
        </div>
      </div>
      <div className="field-context">
        {windowLabel} · {zh ? '下注占比按本场入围金额计算' : 'Share is based on admitted stakes this round'}
      </div>
      <div id={id} hidden={!expanded}>
        {expanded && (
          <>
            <div className="runner-options">
              <div className="option-head">
                <span>{zh ? '赛马 / 矿池' : 'Horse / pool'}</span>
                <span>{hits}</span>
                <span>{share}</span>
              </div>
              {r.groups.map((g, i) => (
                <button
                  type="button"
                  key={i}
                  aria-pressed={choice === i}
                  disabled={busy}
                  style={kit(i)}
                  onClick={() => choose(i)}
                >
                  <span>
                    <b>{name(i)}</b>
                    {mine.includes(i) && (zh ? ' · 我的' : ' · Mine')}
                    <small>{g.name}</small>
                  </span>
                  <span>{rate(i)}</span>
                  <strong>{ratio(i)}</strong>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      {!expanded && choice !== undefined && (
        <div className="field-choice" style={kit(choice)}>
          <details>
            <summary>
              <b>{name(choice)}</b> · {zh ? '矿池脚本' : 'Pool scripts'}
            </summary>
            <span>{r.groups[choice].name} · {zh ? '已入围' : 'Admitted'} {formatCkb(r.stakes[choice])}</span>
            {r.groups[choice].scripts.map((s) => (
              <code key={s}>{s}</code>
            ))}
          </details>
          <button type="button" disabled={busy} onClick={() => choose(choice)}>
            {zh ? '收起' : 'Close'}
          </button>
        </div>
      )}
      {profile && choice !== undefined && (
        <div hidden={expanded} style={kit(choice)}>
          <RaceWallet
            key={choice}
            profile={profile}
            round={r}
            choice={choice}
            onBusy={wait}
            sent={(hash) => {
              sent(hash)
              pick(undefined)
              follow('auto')
            }}
          />
        </div>
      )}
    </section>
  )
}
