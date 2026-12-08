# btc-mining-pool-race

English | [简体中文](README.zh-CN.md)

Try a bet and a draw in [Playground](apps/web/README.md) or replay 13 scenarios. Practice uses [operator collection and a fixed target block](https://github.com/EthanYuan/btc-mining-pool-race/pull/1). The player milestone below tracks testnet integration.

![Mining pools race along a track towards the Bitcoin block at the finish line](docs/images/banner.svg)

Predict which registered payout group will receive at least 90% of the positive coinbase output total at Bitcoin height H. Only that block counts. Labels are informational. The registered scripts determine the result.

> **Testnet PoC.** The flow below describes the design. See Progress for implemented checks. Full settlement and operator automation are pending.

## How a round works

![Opening, sealing and settling from the single target block](docs/images/overview.svg)

1. **Open automatically.** The operator sets each pool’s options and schedule. Pools run in parallel. Periods in a pool run in sequence. A global event number is for lookup only.
2. **Bet.** The full capacity of each Bet is at risk, starting at 300 test CKB. Check the pool, period, scripts, change and fee before signing.
3. **Collect and seal.** Only the operator collects bets. Earlier creation heights take priority. Existing entries win ties. By default betting stops at minute 60. The operator checks indexer progress and pending batches before sealing opens at minute 90. Confirmation of the seal fixes the roster.
4. **Commit.** Anyone may record the sealed reference on Bitcoin by H minus six.
5. **Verify.** Wait for at least five blocks on top of H. Check the commitment and the coinbase at H with two proofs against one SPV client. Later blocks only add depth.
6. **Settle.** Pay current winners in proportion to their stakes. Charge the agreed rate once on the entire pot, including prior prizes. If a registered group qualifies and nobody backed it, all current stakes join the prize for the next period of the same pool. Those bets have lost and have no further claim.

If no group qualifies at H, return current stakes and preserve the prior prize. An invalid or missing proof must use the separate timeout process unless valid evidence arrives.

## If the operator goes away

Anyone can complete an eligible current-period settlement or refund. Only the original operator can start another period. A prize can remain locked indefinitely if that operator disappears.

- **With a nonempty roster**, anyone can seal it at the scheduled time, commit it on Bitcoin and settle. No other party can add bets.
- **If no bets were collected**, players can refund their independent bets. An empty period holding a prize can return to Ready after its deadline. The owner may recover only the balance above the prize and occupied capacity. No takeover or refund of prior losses is possible.
- **Uncollected bets** can be refunded by anyone at the time encoded in each Bet. The full stake goes to its original payout lock. The submitter funds transaction fees separately.
- **Independent reporting** replays public history. It shows missed bets and expected places for sealed periods per operator. Late bets, excess demand, same-height exclusions and unsealed periods appear separately. A report cannot change the roster or payments.
- **A sealed round that never gets its proofs** is refunded in two transactions, and anyone can send both. Once the round's result deadline has passed, someone requests a current-period refund. The waiting period runs from the moment that request confirms. Once it has passed, the refund transaction can be sent, and it returns only current stakes. The end of the wait only opens the refund. Until the refund transaction confirms, the round can still be settled with valid proofs.

## Limits you should know

- **On testnet the result can be manipulated.** Mining a testnet block costs almost nothing, so anyone can mine the target block themselves. This proof of concept validates the flow: collecting, sealing, fetching proofs and settling.
- A period accepts up to 2,000 entries. The prize carries as one checked amount with no period limit. A later period accepts a fresh roster.
- There is no catch-all option. A change of payout script can void this period. After a reorg, check the block at H again and use confirmed CKB outputs for actual payments.
- Indexer lag, transaction conflicts or deliberate exclusion can leave out eligible bets. A report cannot establish intent or decide who should win a tie at the cap.

## Design

The detailed design is in [docs/design.zh-CN.md](https://github.com/EthanYuan/btc-mining-pool-race/blob/08289ca4cc02c1bcc9a25c412623f4b6e29a316d/docs/design.zh-CN.md): data structures, the rules for each transaction, what each rule stops, and the test cases. It is in Chinese for now; an English version will follow once the rules settle.

## Progress

| Milestone | Status |
| --- | --- |
| Contracts run a full round in the test environment | Not started |
| Command line runs a full round on testnet | Not started |
| [Playground](apps/web/README.md) | Opt into practice in the same player. Simulated bets, draws, net returns, refunds and 13 bilingual replays work without a wallet or node. |
| Operator backend | Not started |
| Player page | Not started |

## Planned layout

Directories appear with the first code that needs them. None exist yet.

```txt
contracts/race/      The contract; data definitions live here to begin with
crates/race-judge/   Judging: pool mapping and the 90% rule
crates/race-sdk/     Transaction building
apps/                Operator backend and settlement command line
deployments/         Deployment info: networks, contract addresses, SPV instance
```

## Dependencies

[`btc-ckb-kit`](https://github.com/EthanYuan/btc-ckb-kit): the shared kit that lets a CKB contract verify Bitcoin transactions.

## License

[MIT](LICENSE)
