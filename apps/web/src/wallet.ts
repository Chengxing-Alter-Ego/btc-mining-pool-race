// Wallet connection is not wired up yet. The page is meant to connect a
// browser wallet through CCC; until then this is only the shape the page
// expects, and there is no implementation behind it.

import type { Script } from './data/index.ts'

export interface WalletAccount {
  /** The lock a bet pays back to. */
  lock: Script
  address: string
}

export interface WalletConnector {
  connect(): Promise<WalletAccount>
  disconnect(): Promise<void>
}

export const walletConnector: WalletConnector | null = null
