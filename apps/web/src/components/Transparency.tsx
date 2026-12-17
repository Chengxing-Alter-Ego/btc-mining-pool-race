import { refundRecords } from '../../../../deployments/testnet3-v4/assistance.json'
import { useEffect, useState } from 'react'
import { useCopy } from '../copy/index.ts'
import { type RoundSummary, type Snapshot } from '../data/feed.ts'
import { confirmedRefunds, readObserver, ratio } from '../data/observer.ts'
import { formatCkb } from '../lib/format.ts'
import { time } from '../lib/names.ts'
import './transparency.css'

const base = '/observer/testnet3/'
const code =
  'https://github.com/Chengxing-Alter-Ego/btc-mining-pool-race/tree/feat/race-live-panel/tools/omission-report'
export function Transparency({ r, data, stale }: { r: RoundSummary; data: Snapshot; stale: boolean }) {
  const t = useCopy(),
    c = t.observer
  const [response, set] = useState<{ raw?: unknown; failed?: boolean }>({})
  const enabled = data.network === 'Testnet3' && !!r.observer && r.observer.genesis === data.genesis
  useEffect(() => {
    if (!enabled) return
    const ctrl = new AbortController()
    async function load() {
      try {
        const res = await fetch(base + 'summary.json', {
          signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(10000)]),
          cache: 'no-store',
          credentials: 'omit',
          redirect: 'error',
        })
        if (!res.ok) throw Error()
        const raw: unknown = await res.json()
        if (!ctrl.signal.aborted) set({ raw })
      } catch {
        if (!ctrl.signal.aborted) set({ failed: true })
      }
    }
    void load()
    const id = setInterval(load, 60000)
    return () => {
      clearInterval(id)
      ctrl.abort()
    }
  }, [enabled])
  if (!enabled || !r.observer) return null
  let report
  if (!stale && response.raw) {
    try {
      report = readObserver(response.raw, {
        network: data.network,
        genesis: data.genesis,
        operator: r.observer.operator,
        pools: data.pools,
        now: data.now,
      })
    } catch {
      report = undefined
    }
  }
  const row = report?.periods.find(
    (x) => x.pool === r.pool && x.period === r.period && x.open === r.openingRef?.split(':')[0],
  )
  const costs =
    row &&
    row.settlement === r.settlement &&
    row.share === String(r.fee ?? 0n) &&
    r.outcome !== 'waiting' &&
    (r.outcome !== 'cancelled' || row.status === 'unsealed')
      ? row
      : null
  return (
    <section className="panel feed-panel transparency">
      <h2>{c.title}</h2>
      {report ? (
        <>
          <dl>
            {(
              [
                [c.all, report],
                [c.early, report.early],
              ] as const
            ).map(([label, v]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  <small>
                    {v.missed} / {v.expected}
                  </small>{' '}
                  {ratio(v.missed, v.expected)}
                </dd>
              </div>
            ))}
            <div>
              <dt>{c.unsealed}</dt>
              <dd>{report.unsealed}</dd>
            </div>
          </dl>
          {confirmedRefunds(report.periods, refundRecords).map(({ event, count, refund }) => (
            <small key={refund}>
              {t.zh
                ? `第 ${event} 场未能完成封盘，${count} 笔下注均已全额退回。`
                : `Race ${event} ended without sealing. All ${count} bets were refunded in full.`}{' '}
              <a
                href={'https://pudge.explorer.nervos.org/transaction/' + refund}
                target="_blank"
                rel="noreferrer"
              >
                {t.zh ? '查看退款记录' : 'View refund transaction'} ↗
              </a>
            </small>
          ))}
          <small>{c.basis}</small>
          <small>
            {c.pools} {report.pools.length} · {c.sealed} {report.sealed} · {c.pending} {report.pending}
          </small>
          <small>
            CKB #{report.height} · {time(report.timestamp, t.zh)}
          </small>
        </>
      ) : (
        <small role="status">{response.failed || response.raw || stale ? c.unavailable : c.loading}</small>
      )}
      <nav>
        <a href={base} target="_blank" rel="noreferrer">
          {c.report} ↗
        </a>
        <a href={code} target="_blank" rel="noreferrer">
          {c.verify} ↗
        </a>
      </nav>
      {r.outcome !== 'waiting' && (
        <div className="observed-cost">
          <h3>{c.cost}</h3>
          <dl>
            <div>
              <dt>{c.share}</dt>
              <dd>{formatCkb(r.fee ?? 0n)}</dd>
            </div>
            <div>
              <dt>{c.ckb}</dt>
              <dd>{costs ? formatCkb(costs.ckb.reduce((n, x) => n + BigInt(x.fee), 0n)) : c.unknown}</dd>
            </div>
            <div>
              <dt>{c.btc}</dt>
              <dd>
                {costs?.btc ? (
                  <a href={'https://blockstream.info/testnet/tx/' + costs.btc.tx} target="_blank" rel="noreferrer">
                    {costs.btc.fee} sats ↗
                  </a>
                ) : (
                  c.unknown
                )}
              </dd>
            </div>
          </dl>
          {costs && (
            <details>
              <summary>
                {c.transactions} · {costs.ckb.length}
              </summary>
              {costs.ckb.map((x) => (
                <a
                  href={'https://pudge.explorer.nervos.org/transaction/' + x.tx}
                  key={x.tx}
                  target="_blank"
                  rel="noreferrer"
                >
                  {x.tx.slice(0, 10)}…{x.tx.slice(-6)} · {formatCkb(BigInt(x.fee))} ↗
                </a>
              ))}
            </details>
          )}
          <small>{c.note}</small>
        </div>
      )}
    </section>
  )
}
