import { createPortal } from 'react-dom'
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
  betSlot: HTMLDivElement | null
  profile?: SourceConfig
  sent: (hash: string) => void
}

export function FieldBar({ r, form, view, mine, profile, betSlot, sent }: Props) {
  const { zh } = useCopy()
  const id = useId()
  const [expanded, expand] = useState(false)
  const [choice, pick] = useState<number>()
  const [busy, wait] = useState(false)
  const strip = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLElement>(null)
  const action = zh ? '选马下注' : 'Pick a horse'
  const all = zh ? '全部 ' + r.groups.length + ' 匹' : 'All ' + r.groups.length
  const close = zh ? '收起' : 'Close'
  useEffect(() => {
    if (expanded || choice !== undefined) panel.current?.scrollIntoView?.({ block: 'nearest' })
  }, [expanded, choice])
  const n = form.blocks.length
  const hits = zh ? (n ? '近 ' + n + ' 块命中率' : '近期命中率') : n ? 'Hits · last ' + n : 'Recent hits'
  const share = zh ? '下注占比' : 'Stake share'
  const focus = typeof view === 'number' ? view : view === 'auto' ? mine[0] : undefined
  const visible = focus ?? choice
  const order = r.groups.map((_, i) => i)
  if (order.length > 6)
    order.sort((a, b) => (r.stakes[b] === r.stakes[a] ? a - b : r.stakes[b] > r.stakes[a] ? 1 : -1))
  const position = visible === undefined ? -1 : order.indexOf(visible)
  useEffect(() => {
    const list = strip.current
    if (!list) return
    const target =
      list.querySelector<HTMLElement>('[data-focus=true]') ??
      list.querySelector<HTMLElement>('[aria-pressed=true]')
    list.scrollLeft = target ? target.offsetLeft - (list.clientWidth - target.offsetWidth) / 2 : 0
  }, [visible, position])
  const name = (i: number) => '#' + (i + 1) + ' ' + silk(i, zh)
  const rate = (i: number) => (n ? formatShare(BigInt(form.counts[i]), BigInt(n)) : '–')
  const ratio = (i: number) => formatShare(r.stakes[i], r.fresh)
  function choose(i: number) {
    if (busy) return
    pick(i)
    expand(false)
  }
  return (
    <section ref={panel} className="field-bar" aria-label={zh ? '赛马对比' : 'Compare horses'}>
      {profile &&
        betSlot &&
        createPortal(
          <button
            type="button"
            disabled={busy}
            aria-controls={id}
            aria-expanded={expanded}
            onClick={() => {
              if (expanded) panel.current?.scrollIntoView({ block: 'nearest' })
              else expand(true)
            }}
          >
            {action}
          </button>,
          betSlot,
        )}
      <div className="field-summary" data-small={zh && order.length <= 4}>
        <div className="field-labels">
          <button
            type="button"
            className="open-field"
            data-bet={!!profile}
            disabled={busy}
            aria-expanded={expanded}
            aria-controls={id}
            onClick={() => expand(!expanded)}
          >
            <span className="field-desktop">{expanded ? close : profile ? action : all}</span>
            <span className="field-mobile">{expanded ? close : all}</span>
            <span aria-hidden="true">{expanded ? '⌃' : '›'}</span>
          </button>
          <span>{hits}</span>
          <span>{share}</span>
        </div>
        <div className="field-scroll" ref={strip}>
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
              aria-label={[name(i), hits + ' ' + rate(i), share + ' ' + ratio(i)].join(', ')}
              onClick={() => choose(i)}
            >
              <b>
                {name(i)}
                {mine.includes(i) && ' •'}
              </b>
              <span>{rate(i)}</span>
              <strong>{ratio(i)}</strong>
            </button>
          ))}
        </div>
      </div>
      <div id={id} hidden={!expanded}>
        {expanded && (
          <>
            <div className="field-note">
              {zh
                ? '命中率只反映近期 BTC 区块，下注占比按本期入围金额计算。'
                : 'Hits reflect recent BTC blocks. Shares use admitted stakes this period.'}
            </div>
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
              <b>{name(choice)}</b> · {formatCkb(r.stakes[choice])} · {zh ? '矿池脚本' : 'Pool scripts'}
            </summary>
            <span>{r.groups[choice].name}</span>
            {r.groups[choice].scripts.map((s) => (
              <code key={s}>{s}</code>
            ))}
          </details>
          <button type="button" disabled={busy} onClick={() => pick(undefined)}>
            {zh ? '收起' : 'Close'}
          </button>
        </div>
      )}
      {profile && choice !== undefined && (
        <div hidden={expanded}>
          <RaceWallet
            key={choice}
            profile={profile}
            round={r}
            choice={choice}
            onBusy={wait}
            sent={(hash) => {
              sent(hash)
              pick(undefined)
            }}
          />
        </div>
      )}
    </section>
  )
}
