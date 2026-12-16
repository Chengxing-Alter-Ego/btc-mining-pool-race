import { kit, silk } from '../lib/runners.ts'
import { useWallet } from '../walletContext.ts'
import { useId, useState } from 'react'
import { useCopy } from '../copy/index.ts'
import { formatCkb, ckbValue } from '../lib/format.ts'
import { stakeAmount } from '../wallet.ts'
import type { SourceConfig } from '../data/networks.ts'
import type { RoundSummary } from '../data/feed.ts'

type Action = { round: RoundSummary; follow?: (choice: number) => void; sent: (hash: string) => void } | { point: string } | { lookup: (hash: string) => void }
export function RaceWallet(props: Action & { profile: SourceConfig }) {
  const { current, connect } = useWallet()
  const zh = useCopy().zh
  const [busy, wait] = useState(false),
    [status, set] = useState('')
  const [choice, pick] = useState(0),
    [amount, edit] = useState('')
  const round = 'round' in props ? props.round : undefined
  const id = useId()
  let valid = !round
  if (round && amount) {
    try {
      valid = stakeAmount(amount) >= round.terms.minStake
    } catch {
      valid = false
    }
  }
  async function handle() {
    if (!current) return connect()
    if (busy || !valid) return
    wait(true)
    set('')
    try {
      const wallet = await import('../transactions.ts')
      if ('lookup' in props) props.lookup(await wallet.account(props.profile, current))
      else if ('point' in props) set(await wallet.refund(props.profile, current, props.point))
      else {
        const id = await wallet.place(props.profile, current, props.round, choice, stakeAmount(amount))
        props.sent(id)
        edit('')
      }
    } catch (err) {
      set(err instanceof Error ? err.message : zh ? '钱包连接失败' : 'Wallet unavailable')
    } finally {
      wait(false)
    }
  }
  return (
    <div className={round ? 'panel feed-panel live-ticket' : 'panel feed-panel'}>
      {round && (
        <>
          <h2>{zh ? '选赛马' : 'Pick your horse'}</h2>
          <div className="pick-list" data-large={round.groups.length > 6} role="group" aria-label={zh ? '赛马' : 'Horses'}>
            {round.groups.map((g, i) => (
              <button
                key={i}
                type="button"
                disabled={busy}
                aria-pressed={choice === i}
                style={kit(i)}
                title={'#'+(i+1)+' '+silk(i,zh)+' · '+formatCkb(round.stakes[i])}
                onClick={() => {
                  pick(i)
                  if ('round' in props) props.follow?.(i)
                  set('')
                }}
              >
                <b>{i + 1}</b>
                <span>
                  {silk(i,zh)}
                  <code>
                    {g.name || (zh ? '赛马 ' + (i+1) + ' 号' : 'Horse ' + (i+1))}
                  </code>
                </span>
                <em>{formatCkb(round.stakes[i])}</em>
              </button>
            ))}
          </div>
          {round.groups.length > 6 && <div className="chosen-runner" style={kit(choice)}>
            <b>#{choice+1} {silk(choice,zh)}</b>
            <span>{round.groups[choice]?.name || (zh ? '已入围' : 'Admitted')} · {formatCkb(round.stakes[choice])}</span>
          </div>}
          <label htmlFor={id}>{zh ? '下注金额' : 'Stake'}</label>
          <div className="ticket-field">
            <input
              id={id}
              disabled={busy}
              inputMode="decimal"
              autoComplete="off"
              placeholder={ckbValue(round.terms.minStake)}
              aria-invalid={!!amount && !valid}
              value={amount}
              onChange={(e) => {
                edit(e.target.value)
                set('')
              }}
            />
            <b>CKB</b>
          </div>
          <div className="ticket-min">
            <span>
              {zh ? '最低 ' : 'Minimum '}
              {formatCkb(round.terms.minStake)}
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                edit(ckbValue(round.terms.minStake).replaceAll(',', ''))
                set('')
              }}
            >
              {zh ? '填入最低额' : 'Use minimum'}
            </button>
          </div>
          {amount && !valid && (
            <small role="alert">
              {zh ? '请检查最低金额和小数位数，最多 8 位。' : 'Check the minimum and use up to 8 decimals.'}
            </small>
          )}
          <small>
            {zh
              ? '全部注额均有损失风险。请在钱包核对金额与收款地址，入池以归集为准。'
              : 'The entire stake is at risk. Check amount and payout in your wallet. Collection confirms entry.'}
          </small>
        </>
      )}
      {current && round && <small title={current.address}>{current.name} · {current.address.slice(0, 8)}…{current.address.slice(-6)}</small>}
      <button className="feed-action" disabled={busy || (!!current && !valid)} onClick={() => void handle()}>
        {!current ? (zh ? '连接钱包' : 'Connect wallet')
          : 'lookup' in props ? (zh ? '查询我的注单' : 'Find my bets')
          : 'point' in props ? (zh ? '取回这笔下注' : 'Refund this bet')
          : round && valid ? (zh ? '核对并下注 ' : 'Review bet · ') + formatCkb(stakeAmount(amount)) : zh ? '核对并下注' : 'Review bet'}
      </button>
      {busy && (
        <small role="status">{zh ? '正在核对链上状态，请查看钱包…' : 'Checking the chain and wallet…'}</small>
      )}
      {status && (
        <code role="status">
          {/^0x[0-9a-f]{64}$/.test(status) &&
            (zh ? '交易已提交，等待上链 · ' : 'Submitted, awaiting confirmation · ')}
          {status}
        </code>
      )}
    </div>
  )
}
