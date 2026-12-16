import { entryFits } from '../wallet.ts'
import { SubmittedBets } from './SubmittedBets.tsx'
import { RaceWallet } from './RaceWallet.tsx'
import { canWrite } from '../wallet.ts'
import { useEffect, useEffectEvent, useState } from 'react'
import { useCopy } from '../copy/index.ts'
import {
  isHash,
  readBets,
  readRoster,
  readRounds,
  readTarget,
  roundId,
  roundQuery,
  type BetScope,
  type Plan,
  type RoundSummary,
  type Snapshot,
} from '../data/feed.ts'
import type { TestnetSource } from '../data/testnet.ts'
import {
  ckbValue,
  formatBps,
  formatBtc,
  formatCkb,
  formatInt,
  formatShare,
  timeFormats,
} from '../lib/format.ts'
import { poolCode, splitPeriods } from '../lib/poolLabels.ts'
import { short } from '../lib/market.ts'
import { eventName, time } from '../lib/names.ts'
import { ClockDigits, RaceWind } from './Motion.tsx'
import { ScheduleStrip, type Card, type Filter } from './ScheduleStrip.tsx'
import { Icon, Modal } from './ui.tsx'

type Props = { source: TestnetSource; data: Snapshot }
type Selected = Props & { r: RoundSummary }

// Keep the last result on an outage, but never show it for a different
// period, lock or page. Cancel pending reads on selection changes and exit.
function useRead<T>(key: string | null, snapshot: Snapshot, load: (signal: AbortSignal) => Promise<T>) {
  const [last, setLast] = useState<{ key: string; value?: T; failed: boolean }>()
  const read = useEffectEvent(load)
  useEffect(() => {
    if (!key) return
    const controller = new AbortController()
    read(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setLast({ key, value, failed: false })
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setLast((prev) => ({ key, failed: true, value: prev?.key === key ? prev.value : undefined }))
      })
    return () => controller.abort()
  }, [key, snapshot])
  return last?.key === key ? last : undefined
}

function Pager({
  cursor,
  next,
  restarted,
  go,
}: {
  cursor: string | null
  next: string | null
  restarted?: boolean
  go: (cursor: string | null) => void
}) {
  const t = useCopy()
  if (!cursor && !next) return null
  return (
    <div className="feed-pager">
      {restarted && <small role="status">{t.feed.expired}</small>}
      {cursor && (
        <button className="feed-action" onClick={() => go(null)}>
          {t.feed.first}
        </button>
      )}
      {next && (
        <button className="feed-action" onClick={() => go(next)}>
          {t.next}
          <Icon name="right" size={15} />
        </button>
      )}
    </div>
  )
}

function label(r: RoundSummary, data: Snapshot, f: ReturnType<typeof useCopy>['feed'], enabled: boolean, now: number) {
  if (r.phase === 'sealed') return f.frozen
  if (r.phase === 'refundPending') return f.pending
  if (r.phase !== 'open') return f.outcome[r.outcome]
  if (now >= r.terms.sealDeadline) return f.eligible
  if (now >= r.terms.betDeadline) return f.checking
  if (!r.openingConfirmed) return f.awaiting
  if (r.count >= r.terms.maxBets) return f.full
  if (now + 60 >= r.terms.betDeadline) return f.closing
  if (!enabled || !r.terms.currentSpv || !r.openingRef || !r.mappingBytes || !r.termsHash)
    return f.unavailable
  if (!entryFits(r.height, data.bitcoin.height, r.terms.leadBlocks, now, r.terms.sealDeadline))
    return f.noWindow
  return f.active
}

export function Races({ source, data, stale }: Props & { stale: boolean }) {
  const t = useCopy(),
    f = t.feed
  const [selected, select] = useState('')
  const [sent, record] = useState<Record<string, string[]>>({})
  const params = new URLSearchParams(globalThis.location?.search)
  const requested = params.get('pool')
  const enabled = canWrite(
    source.profile,
    stale || data.status !== 'ready' || data.bitcoin.status !== 'ready',
  )
  const [cursor, go] = useState<string | null>(null)
  const older = useRead(cursor, data, async (signal) => {
    const result = await source.page('rounds', cursor, signal)
    return { ...readRounds(result.value), restarted: result.restarted }
  })
  const page = cursor ? older?.value : data.rounds
  const rounds = new Map<string, RoundSummary>()
  for (const r of data.lobby ?? []) rounds.set(roundId(r), r)
  for (const r of page?.items ?? []) rounds.set(roundId(r), r)
  const delayed = older?.failed || older?.value?.status === 'stale'
  const [filter, setFilter] = useState<Filter>('all')
  const [clock, tick] = useState({ at: data.now, elapsed: 0 })
  useEffect(() => {
    const start = performance.now()
    const timer = setInterval(() => {
      tick({ at: data.now, elapsed: Math.floor((performance.now() - start) / 1000) })
    }, 1000)
    return () => clearInterval(timer)
  }, [data.now])
  const now = data.now + (clock.at === data.now ? clock.elapsed : 0)
  const status = (item: RoundSummary) => label(item, data, f, enabled && !delayed, now)
  const { current, past } = splitPeriods([...rounds.values()])
  current.sort((a, b) => Number(status(b) === f.active) - Number(status(a) === f.active))
  const items: (RoundSummary | Plan)[] = [...current, ...data.plans, ...past]
  const cards: Card[] = items.map((item) => {
    const planned = 'opens' in item
    const pool = poolCode(item.pool, data.pools)
    const name = eventName({ pool, period: item.period }, t.zh)
    const bucket = planned ? 'future' : item.outcome === 'waiting' ? 'live' : 'past'
    const open = !planned && status(item) === f.active
    return {
      key: roundId(item),
      event: item.event,
      bucket, name, open,
      stage: planned ? 'planned' : open ? 'betting_open' : bucket === 'past' ? 'settled' : 'watch',
      label: planned ? t.stage.planned : status(item),
      title: (
        <span className="pool-title">
          <span className="pool-letter">{pool}</span>
          {t.zh ? `池 · 第 ${item.period} 期` : `· Period ${item.period}`}
        </span>
      ),
      search: pool + item.period + ' ' + roundId(item),
      amount: planned ? time(item.opens, t.zh, false) : formatCkb(item.carry + item.fresh),
    }
  })
  const visible = items.filter((_,i) => filter === 'all' || cards[i].bucket === filter)
  const chosen = visible.find((item) => roundId(item) === selected)
    ?? visible.find((item) => item.pool === requested && (!params.get('period') || params.get('period') === item.period))
    ?? visible[0]
  const r = chosen && 'phase' in chosen ? chosen : undefined
  const pick = (key: string) => {
    const item = items.find((x) => roundId(x) === key)
    if (!item) return
    select(key)
    const url = new URL(window.location.href)
    url.searchParams.set('pool', item.pool)
    url.searchParams.set('period', item.period)
    window.history.replaceState(null, '', url)
  }
  const empty = filter === 'future' ? (t.zh ? '暂无已登记的开局计划' : 'No scheduled openings')
    : filter === 'live' ? f.noCurrent : f.noResults
  return (
    <>
      <ScheduleStrip
        items={cards}
        selected={chosen && roundId(chosen)}
        filter={filter}
        setFilter={(next) => {
          setFilter(next)
          if (next !== 'all' && chosen && cards.find((x) => x.key === roundId(chosen))?.bucket !== next) {
            const first = cards.find((x) => x.bucket === next)
            if (first) pick(first.key)
          }
        }}
        pick={pick}
        empty={empty}
      >
        {(filter === 'past' || filter === 'all') && (
          <Pager
            cursor={cursor}
            next={page?.nextCursor ?? null}
            restarted={older?.value?.restarted}
            go={go}
          />
        )}
        {delayed && <p className="warning" role="status">{f.failed}</p>}
        {cursor && !older && <p role="status">{f.loadingPage}</p>}
        {cursor && page && <small>{f.snapshot} #{formatInt(page.at.height)}</small>}
      </ScheduleStrip>
      {chosen && (
        <Track
          item={chosen} data={data} stale={stale || !!delayed} now={now}
          state={r ? status(r) : t.stage.planned}
          nearby={items.filter((x) => x.pool === chosen.pool)}
          jump={(key) => { setFilter('all'); pick(key) }}
        />
      )}
      {r && (
        <Round
          key={roundId(r)}
          {...{ r, source, data }}
          state={status(r)}
          stale={stale || !!delayed}
          hashes={sent[roundId(r)] ?? []}
          onSent={(id) => record((prev) => ({ ...prev, [roundId(r)]: [id, ...(prev[roundId(r)] ?? [])] }))}
        />
      )}
    </>
  )
}

function Track({ item, data, stale, state, now, nearby, jump }: {
  item: RoundSummary | Plan
  data: Snapshot
  stale: boolean
  state: string
  now: number
  nearby: (RoundSummary | Plan)[]
  jump: (key: string) => void
}) {
  const t = useCopy(), f = t.feed
  const [details, show] = useState(false)
  const pool = poolCode(item.pool, data.pools)
  const name = eventName({ pool, period: item.period }, t.zh)
  const title = (item.event ? '#' + item.event + ' / ' : '') + name
  const link = (delta: number) => {
    const target = nearby.find((x) => BigInt(x.period) === BigInt(item.period) + BigInt(delta))
    if (!target) return null
    return (
      <button className="feed-action" onClick={() => { show(false); jump(roundId(target)) }}>
        {delta < 0 ? (t.zh ? '上一期' : 'Previous') : (t.zh ? '下一期' : 'Next')}
        {target.event && ' #' + target.event} · {eventName({pool,period:target.period},t.zh)}
      </button>
    )
  }
  const r = 'phase' in item ? item : undefined
  const active = state === f.active
  return (
    <>
      <section
        className="hero"
        data-round={roundId(item)}
        data-open={active}
        data-stale={stale}
        aria-label={t.total}
      >
        <div className="art" />
        <RaceWind
          ckb={!stale && data.status === 'ready' ? data.ckb.height : undefined}
          btc={!stale && data.bitcoin.status === 'ready' ? data.bitcoin.height : undefined}
          art={!stale && data.bitcoin.status === 'ready' ? data.bitcoin.art : undefined}
        />
        <div className="speed" />
        <div className="hero-content">
          <div className="eyebrow">
            <span className="status"><i />{state}</span>
            <button onClick={() => show(true)}>{title} <Icon name="right" size={14} /></button>
          </div>
          <h1>{!r ? t.starts : r.outcome !== 'waiting' ? f.pastPot : t.total}</h1>
          {'opens' in item ? (
            <>
              <div className="jackpot date"><span>{time(item.opens, t.zh)}</span></div>
              <div className="split">{t.zh ? '仅为预告，等待开局交易确认' : 'Planned start. Entry requires a confirmed opening.'}</div>
            </>
          ) : (
            <>
              <div className="jackpot">
                <span>{ckbValue(item.fresh + item.carry)}</span><em>CKB</em>
              </div>
              <div className="split">
                {t.carried} <b>{formatCkb(item.carry)}</b><i>+</i>
                {t.fresh} <b>{formatCkb(item.fresh)}</b>
              </div>
            </>
          )}
          <div className="meta">
            {active && r && (
              <span className="countdown">
                <Icon name="clock" size={16} />{t.zh ? '可提交时间' : 'Submit within'}
                <ClockDigits seconds={r.terms.betDeadline - now - 60} />
              </span>
            )}
            <span><Icon name="block" size={16} />{t.target} <b>#{formatInt(item.height)}</b></span>
            {r && (
              <span>{active ? (t.zh ? '剩余名额' : 'Seats left') : t.roster}{' '}
                <b>{active ? Math.max(0, r.terms.maxBets - r.count) : r.count} / {r.terms.maxBets}</b>
              </span>
            )}
          </div>
        </div>
      </section>
      {details && (
        <Modal title={title} close={() => show(false)}>
          <div className="event-info">
            <p>{state} · {t.target} #{formatInt(item.height)}</p>
            <b>{t.zh ? '链上奖池 ID' : 'On-chain pool ID'}</b><code>{item.pool}</code>
            {r && (
              <>
                <p>{t.carried} {formatCkb(r.carry)} · {t.fresh} {formatCkb(r.fresh)}</p>
                <p>{t.roster} {r.count} / {r.terms.maxBets}</p>
                <p>{t.deadline} <time dateTime={new Date(r.terms.betDeadline * 1000).toISOString()} title={new Date(r.terms.betDeadline * 1000).toUTCString()}>{time(r.terms.betDeadline, t.zh)}</time></p>
                {active && <p>{t.zh ? '页面提前 60 秒停止提交，给交易确认留出时间。' : 'Submission closes 60 seconds early to allow for confirmation.'}</p>}
                {r.openingRef && <><b>{t.zh ? '开局输出' : 'Opening output'}</b><code>{r.openingRef}</code></>}
                <b>{f.opening}</b><code>{r.roundRef}</code>
              </>
            )}
            {link(-1)}{link(1)}
          </div>
        </Modal>
      )}
    </>
  )
}


function Round({
  r,
  data,
  source,
  stale,
  hashes,
  state,
  onSent,
}: Selected & {
  stale: boolean
  hashes: string[]
  state: string
  onSent: (id: string) => void
}) {
  const t = useCopy(),
    f = t.feed
  const [expanded, expand] = useState(false)
  const [tickets, showTickets] = useState(false)
  const roster = useRead(expanded || hashes.length ? r.roundRef : null, data, async (signal) =>
    readRoster(await source.get('round?' + roundQuery(r), signal), r),
  )
  const finished = r.outcome !== 'waiting'
  return (
    <>
      <div className="round-trace" role="status">
        <b>{state}</b>
        <span>
          {eventName({ pool: poolCode(r.pool, data.pools), period: r.period }, t.zh)} · {formatCkb(r.fresh + r.carry)} ·{' '}
          {t.roster} {r.count}/{r.terms.maxBets}
        </span>
        <a
          href={
            'https://' +
            (source.profile?.mainnet ? '' : 'pudge.') +
            'explorer.nervos.org/transaction/' +
            r.roundRef.split(':')[0]
          }
          target="_blank"
          rel="noopener noreferrer"
        >
          {f.opening} · {short(r.roundRef.split(':')[0], 7)} ↗
        </a>
      </div>
      <div className="arena-grid">
        <div className="live-stack">
          <section className="panel feed-panel">
            <h2>{f.scripts}</h2>
            {r.groups.map((group, i) => (
              <div key={i} className="feed-group" data-index={i % 4}>
                <div className="feed-pair">
                  <b>
                    {f.option} {i + 1}
                  </b>
                  <strong>{formatCkb(r.stakes[i])}</strong>
                </div>
                {group.scripts.map((s) => (
                  <code key={s}>{s}</code>
                ))}
                <small>{group.name}</small>
              </div>
            ))}
          </section>
          <details className="panel feed-panel" onToggle={(e) => expand(e.currentTarget.open)}>
            <summary>
              {t.roster} · {r.count} <Icon name="down" size={16} />
            </summary>
            {roster?.failed && <p role="status">{f.rosterFailed}</p>}
            {!roster && expanded && <p role="status">{f.loadingPage}</p>}
            {roster?.value?.map((point, i) => (
              <code key={point}>
                {i + 1}.{' '}
                <a
                  href={
                    'https://' +
                    (source.profile?.mainnet ? '' : 'pudge.') +
                    'explorer.nervos.org/transaction/' +
                    point.split(':')[0]
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {point}
                </a>
              </code>
            ))}
          </details>
          <details className="panel feed-panel" onToggle={(e) => showTickets(e.currentTarget.open)}>
            <summary>
              {f.list} <Icon name="down" size={16} />
            </summary>
            {tickets && <BetList stale={stale} key={r.roundRef} source={source} data={data} scope={r} />}
          </details>
        </div>
        <aside className="live-stack">
          <SubmittedBets
            hashes={hashes}
            roster={stale || roster?.failed ? undefined : roster?.value}
            closed={r.phase !== 'open'}
          />
          {canWrite(source.profile, stale || data.status !== 'ready' || data.bitcoin.status !== 'ready') &&
            state === f.active && (
              <RaceWallet key={roundId(r)} profile={source.profile} round={r} sent={onSent} />
            )}
          <section className="panel feed-panel">
            <h2>{t.funds}</h2>
            <strong>{finished ? f.outcome[r.outcome] : state}</strong>
            {!finished && r.phase === 'open' && (
              <p>
                {t.roster} · {r.count} / {r.terms.maxBets} · {t.deadline} <time dateTime={new Date(r.terms.betDeadline * 1000).toISOString()} title={new Date(r.terms.betDeadline * 1000).toUTCString()}>{time(r.terms.betDeadline, t.zh)}</time>
              </p>
            )}
            {r.fee !== null && (
              <p>
                {t.commission} · {formatCkb(r.fee)}
              </p>
            )}
            {finished && (
              <p>
                {f.retained} · {formatCkb(r.remainingCarry)}
              </p>
            )}
            {r.outcome === 'cancelled' && <p>{f.cancelNote}</p>}
            {r.outcome === 'refund' && <p>{f.refundNote}</p>}
            {r.settlement && <code>{r.settlement}</code>}
            {!canWrite(source.profile, false) && <small>{t.readOnly}</small>}
          </section>
          <Target {...{ r, data, source }} stale={stale} />
          <section className="panel feed-panel">
            <h2>{t.status}</h2>
            <p>
              {f.confirms} · {r.openingConfirmations} / {data.confirmations}
            </p>
            <p>
              {t.deadline} · <time dateTime={new Date(r.terms.betDeadline * 1000).toISOString()} title={new Date(r.terms.betDeadline * 1000).toUTCString()}>{time(r.terms.betDeadline, t.zh)}</time>
            </p>
            <p>
              {f.seal} · {time(r.terms.sealDeadline, t.zh)}
            </p>
            <p>
              {t.resultAt} · {time(r.terms.resultDeadline, t.zh)}
            </p>
            {r.sealedAt !== null && (
              <p>
                {t.sealTx} · {time(r.sealedAt, t.zh)}
              </p>
            )}
            {r.requestAt !== null && (
              <>
                <p>
                  {t.confirmedAt} · {time(r.requestAt, t.zh)}
                </p>
                <p>
                  {f.wait} · {timeFormats(t.zh ? 'zh-CN' : 'en').duration(r.terms.refundWait)}
                </p>
              </>
            )}
            <p>
              {f.minimum} · {formatCkb(r.terms.minStake)}
            </p>
            <p>
              {t.operatorFee} · {formatBps(r.terms.rakeBps)}
            </p>
            {!r.terms.currentSpv && <p className="status">{f.oldSpv}</p>}
            <small>{f.poolId} · {poolCode(r.pool, data.pools)}</small>
            <code>{r.pool}</code>
            <small>{f.opening}</small>
            <code>{r.roundRef}</code>
          </section>
        </aside>
      </div>
    </>
  )
}

function Target({ r, data, source, stale }: Selected & { stale: boolean }) {
  const t = useCopy(),
    f = t.feed
  const waiting = data.bitcoin.height !== null && data.bitcoin.height < r.height
  const available = !stale && data.bitcoin.status === 'ready'
  const result = useRead(available && !waiting ? r.roundRef : null, data, async (signal) =>
    readTarget(await source.get('target?' + roundQuery(r), signal), r),
  )
  const block = result?.value
  return (
    <section className="panel feed-panel">
      <h2>
        {t.target} · #{formatInt(r.height)}
      </h2>
      {!available || result?.failed ? (
        <p role="status">{f.noTarget}</p>
      ) : waiting || block === null ? (
        <p>
          {t.waitingBlock}
          {waiting && data.bitcoin.height !== null && (
            <strong>
              {' '}
              ·{' '}
              {t.zh
                ? '还差 ' + (r.height - data.bitcoin.height) + ' 块'
                : r.height - data.bitcoin.height + ' blocks to go'}
            </strong>
          )}
        </p>
      ) : !block ? (
        <p>{f.checkingBlock}</p>
      ) : (
        <>
          <strong>
            {t.provisional} · {block.hit === null ? t.noResult : f.option + ' ' + (block.hit + 1)}
          </strong>
          <p>
            {t.depth} · {block.depth} / {r.terms.resultDepth}
          </p>
          {block.groupSats.map((sats, i) => (
            <p key={i}>
              {f.option} {i + 1} · {formatBtc(sats)} · {formatShare(sats, block.total)}
            </p>
          ))}
          <code>{block.hash}</code>
          <small>{f.proof}</small>
        </>
      )}
    </section>
  )
}

export function Lookup({ data, source, stale = false }: Props & { stale?: boolean }) {
  const t = useCopy(),
    f = t.feed
  const [input, setInput] = useState(''),
    [lockHash, search] = useState(''),
    [invalid, showError] = useState(false)
  return (
    <section className="panel feed-panel">
      <h2>{f.lookup}</h2>
      <p>{f.lookupHint}</p>
      {canWrite(source.profile, stale || data.status !== 'ready') && (
        <RaceWallet
          profile={source.profile}
          lookup={(hash) => {
            setInput(hash)
            search(hash)
            showError(false)
          }}
        />
      )}
      <form
        className="feed-lookup"
        onSubmit={(e) => {
          e.preventDefault()
          const hash = input.trim().toLowerCase()
          showError(!isHash(hash))
          search(isHash(hash) ? hash : '')
        }}
      >
        <input
          aria-label={f.hash}
          aria-invalid={invalid}
          autoComplete="off"
          spellCheck={false}
          placeholder="0x…"
          value={input}
          onChange={(e) => {
            setInput(e.target.value)
            search('')
            showError(false)
          }}
        />
        <button className="feed-action" type="submit">
          <Icon name="search" />
          {f.submit}
        </button>
        {input && (
          <button
            className="feed-action"
            type="button"
            onClick={() => {
              search('')
              setInput('')
              showError(false)
            }}
          >
            {f.clear}
          </button>
        )}
      </form>
      {invalid && <p role="alert">{f.invalid}</p>}
      {lockHash && <BetList stale={stale} key={lockHash} {...{ source, data }} scope={{ lockHash }} />}
    </section>
  )
}

function BetList({ data, source, scope, stale }: Props & { scope: BetScope; stale: boolean }) {
  const t = useCopy(),
    f = t.feed
  const [cursor, go] = useState<string | null>(null)
  const path = 'bets?' + ('lockHash' in scope ? 'lockHash=' + scope.lockHash : roundQuery(scope))
  const result = useRead(path + '|' + cursor, data, async (signal) => {
    const reply = await source.page(path, cursor, signal)
    return { ...readBets(reply.value, scope), restarted: reply.restarted }
  })
  const page = result?.value
  return (
    <>
      {!result && <p role="status">{f.loadingPage}</p>}
      {(result?.failed || page?.status === 'stale') && (
        <p className="warning" role="status">
          {f.failed}
        </p>
      )}
      {page && (
        <small>
          {f.snapshot} #{formatInt(page.at.height)}
        </small>
      )}
      {page?.items.length === 0 && <p>{f.noBets}</p>}
      {page?.items.map((b) => (
        <article key={b.outpoint} className="feed-group">
          <div className="feed-pair">
            <strong>{t.state[b.state]}</strong>
            <b>{formatCkb(b.stake)}</b>
          </div>
          <p>
            {eventName({ pool: poolCode(b.pool, data.pools), period: b.period }, t.zh)} · {f.option} {b.choice + 1}
          </p>
          <code>{b.outpoint}</code>
          {b.state === 'returnable' &&
            canWrite(source.profile, stale || page?.status !== 'ready' || data.status !== 'ready') && (
              <RaceWallet profile={source.profile} point={b.outpoint} />
            )}
          {b.paid !== null && (
            <>
              <p>
                {f.paid} · {formatCkb(b.paid)}
              </p>
              <code>
                {b.transaction}:{b.outputIndex}
              </code>
            </>
          )}
          {['locked', 'queued', 'excluded', 'returnable'].includes(b.state) && (
            <small>
              {f.refundAfter} · {time(b.refundAfter, t.zh)}
            </small>
          )}
        </article>
      ))}
      <Pager cursor={cursor} next={page?.nextCursor ?? null} restarted={page?.restarted} go={go} />
    </>
  )
}
