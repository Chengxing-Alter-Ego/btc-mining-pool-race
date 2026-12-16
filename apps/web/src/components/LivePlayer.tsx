import { WalletButton, WalletScope } from './WalletScope.tsx'
import { canWrite } from '../wallet.ts'
import { useState, useSyncExternalStore } from 'react'
import { copies, CopyContext, useCopy } from '../copy/index.ts'
import type { Snapshot } from '../data/feed.ts'
import type { TestnetSource } from '../data/testnet.ts'
import { formatInt } from '../lib/format.ts'
import { enterPlayground } from '../lib/mode.ts'
import { time } from '../lib/names.ts'
import { useLanguage, useTheme } from '../state.ts'
import { Horse, Icon } from './ui.tsx'
import { RaceQuestionsEntry } from './RaceQuestions.tsx'
import { Lookup, Races } from './LiveRounds.tsx'
import '../live.css'

export function LivePlayer({ source }: { source: TestnetSource }) {
  const connection = useSyncExternalStore(source.subscribe, source.getSnapshot, source.getSnapshot)
  const data = connection?.data
  const status = connection?.status ?? 'loading'
  const [language, setLanguage] = useLanguage()
  useTheme()
  const t = copies[language],
    f = t.feed
  const params = new URLSearchParams(globalThis.location?.search)
  const [lookup, setLookup] = useState(params.get('view') === 'bets')
  const main = source.profile?.mainnet ?? false
  const href =
    enterPlayground(language, lookup ? 'bets' : 'arena', Number(params.get('race'))) +
    (source.profile && source.profile.key !== 'testnet' ? '&network=' + source.profile.key : '')
  const stale = status === 'stale'
  const hasRounds = !!(data?.lobby?.length || data?.rounds?.items.length || data?.plans?.length)
  const title = !data
    ? status === 'syncing'
      ? f.syncing
      : status === 'loading'
        ? f.loading
        : main
          ? t.zh
            ? '尚未连接主网'
            : 'Mainnet is not connected'
          : t.disconnected
    : !data.lobby
      ? f.unconfigured
      : f.empty

  return (
    <CopyContext value={t}>
      <WalletScope key={source.profile?.key} profile={source.profile}>
      <header>
        <div className="wrap offline-mast flex spaced">
          <div className="brand flex">
            <div className="race-symbol" aria-hidden="true"><i>₿</i><Horse size={34} /></div>
            <span>
              BLOCK<em>RACE</em>
            </span>
          </div>
          <div className="tools">
            {data && canWrite(source.profile, stale || status !== 'ready') && <WalletButton />}
            <a className="sample switch-link" href={href}>
              <Icon name="play" size={13} />
              {t.playground}
            </a>
            <RaceQuestionsEntry />
            <button
              className="lang"
              onClick={() => setLanguage(t.zh ? 'en' : 'zh-CN')}
              aria-label={t.language}
            >
              <Icon name="globe" size={16} />
              {t.zh ? 'EN' : '中文'}
            </button>
          </div>
        </div>
      </header>
      <main className="wrap live-player">
        <div className="chain-strip">
          {source.profile && (
            <select
              className="feed-action"
              value={source.profile.key}
              aria-label={t.zh ? '数据来源' : 'Network source'}
              onChange={(e) => location.assign('?lang=' + language + '&network=' + e.target.value)}
            >
              <option value="testnet">Testnet4</option>
              <option value="testnet3">Testnet3</option>
              <option value="mainnet">{t.zh ? '主网 · 只读' : 'Mainnet · read only'}</option>
            </select>
          )}
          {data && <ChainStatus data={data} />}
          <button
            className="feed-action"
            onClick={() => void source.refresh()}
            disabled={status === 'loading'}
          >
            <Icon name="return" size={15} />
            {f.retry}
          </button>
        </div>
        {stale && (
          <p className="warning" role="status">
            {f.stale}
          </p>
        )}
        {data?.lobby && (
          <div className="filters live-tabs">
            <button aria-pressed={!lookup} onClick={() => setLookup(false)}>
              {t.arena}
            </button>
            <button aria-pressed={lookup} onClick={() => setLookup(true)}>
              {f.lookup}
            </button>
          </div>
        )}
        {data?.lobby && lookup ? (
          <Lookup stale={stale} key={data.network + ':' + data.genesis} source={source} data={data} />
        ) : data && hasRounds ? (
          <Races key={data.network + ':' + data.genesis} source={source} data={data} stale={stale} />
        ) : (
          <section className="disconnected">
            <div className="art" />
            <div className="offline-copy">
              <span className="status">
                <i />
                {main || !source.profile?.manifest.deployment ? t.readOnly : title}
              </span>
              <h1 role="status">{title}</h1>
              {data
                ? !stale && <p>{data.lobby ? f.emptyHint : f.configHint}</p>
                : status === 'offline' && <p>{t.noRounds}</p>}
              <p>{t.practiceIntro}</p>
              <a className="primary switch-link" href={href}>
                {t.enter}
                <Icon name="arrow" />
              </a>
            </div>
          </section>
        )}
      </main>
          </WalletScope>
    </CopyContext>
  )
}

function ChainStatus({ data }: { data: Snapshot }) {
  const t = useCopy()
  const btc = data.bitcoin
  return (
    <>
      <span>
        <Icon name="layers" size={16} />
        CKB {data.network === 'Mainnet' ? 'Mainnet' : 'Testnet'} <b>#{formatInt(data.ckb.height)}</b>
      </span>
      <span>
        <Icon name="block" size={16} />
        Bitcoin · {data.network}
        {btc.height !== null && <b>#{formatInt(btc.height)}</b>}
      </span>
      {btc.status !== 'ready' && (
        <span className="status">{btc.status === 'stale' ? t.feed.btcStale : t.feed.btcMissing}</span>
      )}
      <small>
        <time dateTime={new Date(data.checkedAt * 1000).toISOString()} title={new Date(data.checkedAt * 1000).toUTCString()}>CKB {t.observed} · {time(data.checkedAt, t.zh)}</time>
      </small>
    </>
  )
}
