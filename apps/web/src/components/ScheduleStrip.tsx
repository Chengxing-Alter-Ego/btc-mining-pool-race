import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useCopy } from '../copy/index.ts'
import { Icon, Modal } from './ui.tsx'

export type Filter = 'all' | 'live' | 'future' | 'past'
const filters = ['all', 'live', 'future', 'past'] as const
export type Card = {
  key: string
  event?: number
  bucket: Exclude<Filter, 'all'>
  name: string
  title?: ReactNode
  search: string
  label: string
  stage: string
  amount: string
  open?: boolean
}
export function ScheduleStrip({
  items, selected, filter, setFilter, pick, empty, children,
}: {
  items: Card[]
  selected?: string
  filter: Filter
  setFilter: (next: Filter) => void
  pick: (key: string) => void
  empty?: ReactNode
  children?: ReactNode
}) {
  const t = useCopy()
  const [search, setSearch] = useState(false)
  const [query, update] = useState('')
  const strip = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null)
  const visible = filter === 'all' ? items : items.filter((x) => x.bucket === filter)
  const choose = (item: Card) => {
    setSearch(false)
    update('')
    pick(item.key)
  }
  useEffect(() => {
    const list = strip.current
    if (!list) return
    const current = list.querySelector<HTMLElement>('[aria-pressed=true]')
    if (!current) {
      list.scrollLeft = 0
      return
    }
    const x = current.offsetLeft
    if (x < list.scrollLeft || x + current.offsetWidth > list.scrollLeft + list.clientWidth)
      list.scrollLeft = Math.max(0, x - (list.clientWidth - current.offsetWidth) / 2)
  }, [selected, filter])
  const move = (n: number) => {
    const list = strip.current!
    list.scrollBy({
      left:
        n *
        ((list.firstElementChild?.clientWidth ?? 190) + 12) *
        Math.max(1, Math.floor(list.clientWidth / 410)),
      behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    })
  }
  const term = query.trim().toLowerCase()
  const results = items.filter((x) =>
    /^#\d+$/.test(term) ? String(x.event) === term.slice(1)
      : [x.event ?? '', x.name, x.search].join(' ').toLowerCase().includes(term),
  )
  return (
    <section className="schedule" aria-label={t.events}>
      <div className="spaced flex">
        <div className="filters">
          {filters.map((f) => (
            <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {t[f]}
              {f === 'live' && <small>{items.filter((x) => x.bucket === 'live').length}</small>}
            </button>
          ))}
        </div>
        <div className="tools">
          <button className="square" title={t.search} aria-label={t.search} onClick={() => setSearch(true)}>
            <Icon name="search" size={16} />
          </button>
          <button className="square" aria-label={t.prev} disabled={!visible.length} onClick={() => move(-1)}>
            <Icon name="left" size={15} />
          </button>
          <button className="square" aria-label={t.next} disabled={!visible.length} onClick={() => move(1)}>
            <Icon name="right" size={15} />
          </button>
        </div>
      </div>
      <div
        className="strip"
        ref={strip}
        onPointerDown={(e) => {
          drag.current =
            e.pointerType === 'mouse' && e.button === 0
              ? { x: e.clientX, left: e.currentTarget.scrollLeft, moved: false }
              : null
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d || !(e.buttons & 1)) return
          if (!d.moved && Math.abs(e.clientX - d.x) < 5) return
          d.moved = true
          e.currentTarget.setPointerCapture(e.pointerId)
          e.currentTarget.scrollLeft = d.left + d.x - e.clientX
        }}
        onClickCapture={(e) => {
          if (drag.current?.moved && e.detail) e.stopPropagation()
          drag.current = null
        }}
      >
        {visible.map((x) => (
          <button
            key={x.key}
            className="room"
            data-id={x.key}
            data-open={x.open}
            aria-pressed={x.key === selected}
            onClick={() => choose(x)}
          >
            <span className="spaced flex">
              <span className={'status ' + x.stage}><i />{x.label}</span>
              {x.event !== undefined && <span className="mono">#{x.event}</span>}
            </span>
            <span className="spaced flex">
              <b>{x.title ?? x.name}</b>
              <small>{x.amount}</small>
            </span>
          </button>
        ))}
      </div>
      {!visible.length && <p className="pool-empty" role="status">{empty ?? t.empty}</p>}
      {children}
      {search && (
        <Modal title={t.events} close={() => setSearch(false)}>
          <input
            className="search"
            type="search"
            aria-label={t.search}
            placeholder={t.search}
            value={query}
            onChange={(e) => update(e.target.value)}
          />
          {!results.length && <p>{t.empty}</p>}
          {results.map((x) => (
            <button
              className="story"
              key={x.key}
              onClick={() => {
                setFilter('all')
                choose(x)
              }}
            >
              {x.event !== undefined && <b>#{x.event}</b>}
              {x.name}
              <span className={'status ' + x.stage}>{x.label}</span>
              <Icon name="right" />
            </button>
          ))}
        </Modal>
      )}
    </section>
  )
}
