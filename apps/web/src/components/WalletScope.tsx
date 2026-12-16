import { lazy, Suspense, useState, type ReactNode } from 'react'
import type { SourceConfig } from '../data/networks.ts'
import { Wallet, useWallet, type SelectedWallet } from '../walletContext.ts'
import { useCopy } from '../copy/index.ts'

const Picker = lazy(() => import('./WalletPicker.tsx'))

// Mount CCC only after a user gesture. Opening the picker preserves the ticket draft.
export function WalletScope({ children, profile }: { children: ReactNode; profile?: SourceConfig }) {
  const [request, select] = useState(0)
  const [current, choose] = useState<SelectedWallet>()
  const zh = useCopy().zh
  return (
    <Wallet.Provider value={{ connect: () => select(n => n + 1), current }}>
      {children}
      {profile && request > 0 && (
        <Suspense fallback={<div role="status" className="wallet-notice">{zh ? '加载钱包选项…' : 'Loading wallets…'}</div>}>
          <Picker profile={profile} request={request} choose={choose} />
        </Suspense>
      )}
    </Wallet.Provider>
  )
}
export function WalletButton() {
  const { current, connect } = useWallet()
  const zh = useCopy().zh
  const [copied, set] = useState('')
  if (!current) return <button className="feed-action connect-wallet" onClick={connect}>
    {zh ? '连接钱包' : 'Connect wallet'}
  </button>
  return (
    <div className="wallet-badge">
      <b>{current.name}</b>
      <button title={current.address} className="wallet-address" onClick={async () => {
        try { await navigator.clipboard.writeText(current.address); set(current.address) }
        catch { set('manual') }
      }}>
        {copied === current.address ? (zh ? '已复制 CKB 地址' : 'CKB address copied') :
          current.address.slice(0, 9) + '…' + current.address.slice(-7) + ' ⧉'}
      </button>
      <button onClick={current.disconnect}>{zh ? '断开' : 'Disconnect'}</button>
      <details>
        <summary>{zh ? '收款地址' : 'Receive'}</summary>
        <small>CKB Testnet</small><code>{current.address}</code>
      </details>
      {copied === 'manual' && <code>{current.address}</code>}
    </div>
  )
}
