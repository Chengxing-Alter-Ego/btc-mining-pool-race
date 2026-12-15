import { useId, useState } from 'react'
import { useCopy } from '../copy/index.ts'
import { formatCkb, ckbValue } from '../lib/format.ts'
import { stakeAmount } from '../wallet.ts'
import type { SourceConfig } from '../data/networks.ts'
import type { RoundSummary } from '../data/feed.ts'

type Action = { round: RoundSummary; sent: (hash: string) => void } | { point: string } | { lookup: (hash: string) => void }
export function RaceWallet(props: Action & { profile: SourceConfig }) {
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
    if (busy || !valid) return
    wait(true)
    set('')
    try {
      const wallet = await import('../transactions.ts')
      if ('lookup' in props) props.lookup(await wallet.account(props.profile))
      else if ('point' in props) set(await wallet.refund(props.profile, props.point))
      else {
        const id = await wallet.place(props.profile, props.round, choice, stakeAmount(amount))
        props.sent(id)
        edit('')
      }
    } catch (err) {
      set(
        err instanceof Error && err.message === 'UniSat required'
          ? zh
            ? '请在已安装 UniSat 的浏览器中打开，并切换到 Bitcoin ' + props.profile.manifest.network + '。'
            : 'Open in a browser with UniSat and select the matching Bitcoin testnet.'
          : err instanceof Error
            ? err.message
            : zh
              ? '钱包连接失败'
              : 'Wallet unavailable',
      )
    } finally {
      wait(false)
    }
  }
  return (
    <div className={round ? 'panel feed-panel live-ticket' : 'panel feed-panel'}>
      {round && (
        <>
          <h2>{zh ? '选择收款组' : 'Choose a payout group'}</h2>
          <div className="pick-list" role="group" aria-label={zh ? '收款组' : 'Payout groups'}>
            {round.groups.map((g, i) => (
              <button
                key={i}
                type="button"
                disabled={busy}
                aria-pressed={choice === i}
                data-index={i % 4}
                onClick={() => {
                  pick(i)
                  set('')
                }}
              >
                <b>{i + 1}</b>
                <span>
                  {g.name || (zh ? '收款组 ' : 'Group ') + (i + 1)}
                  <code>
                    {g.scripts[0].slice(0, 8)}…{g.scripts[0].slice(-6)}
                    {g.scripts.length > 1 ? ' +' + (g.scripts.length - 1) : ''}
                  </code>
                </span>
                <em>{formatCkb(round.stakes[i])}</em>
              </button>
            ))}
          </div>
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
      <button className="feed-action" disabled={busy || !valid} onClick={() => void handle()}>
        {'lookup' in props
          ? zh
            ? '用 UniSat 查注单'
            : 'Look up with UniSat'
          : 'point' in props
            ? zh
              ? '取回这笔下注'
              : 'Refund this bet'
            : zh
              ? '在 UniSat 核对并下注'
              : 'Review bet in UniSat'}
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
