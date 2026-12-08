# btc-mining-pool-race

English | [简体中文](README.zh-CN.md)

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

The detailed design is in [docs/design.zh-CN.md](docs/design.zh-CN.md): data structures, the rules for each transaction, what each rule stops, and the test cases. It is in Chinese for now; an English version will follow once the rules settle.

## Progress

| Milestone | Status |
| --- | --- |
| Contracts run a full round in the test environment | Version 4 opening, cancellation, operator-only renewal and empty-period prize retention pass in CKB-VM with fixture inputs. Full-capacity bets of at least 300 test CKB and full individual refunds within one period pass in the VM. Generating Ready at settlement is pending. Target-height judging passes an offline mainnet replay. A Rust reference computes payments, carry and refunds. SPV verification and enforcement of settlement outputs remain pending. |
| Command line runs a full round on testnet | Not started |
| [Network configuration](docs/deployment.md) | Separate public manifests, feed profiles and indexes for mainnet and testnet. Offline configuration checks work. Neither manifest lists a deployed Race contract. |
| Operator backend | [Read-only player feed](apps/race-feed/README.md) with incremental SQLite history, per-lock Bet pages, provisional Bitcoin observations and CKB rollback. Automatic operation and a deployed full round remain pending. |
| Player page | Not started |

## Contract checks

Install stable Rust with rustfmt, Clippy and the RISC-V target. Fetch the locked dependencies once, then run the offline CKB-VM tests.

```sh
rustup toolchain install stable --profile minimal --component rustfmt,clippy --target riscv64imac-unknown-none-elf
cargo +stable fetch --locked
RUSTUP_TOOLCHAIN=stable make check
```

Version 4 derives the pool ID by hashing the previous outpoint of input zero and absolute opening output index (little-endian u64). Periods start at one. The witness at the opening output index carries the PoolMap.

The contract uses `race-judge` to validate the pool map when a round opens. The same library reads the coinbase with `btc-tx` and adds up the satoshis paid to every registered script for each option. The offline replay uses two fixed options. The first two blocks pay different registered options, and the third pays neither. With a mapping that excludes the first payout, a miss at 840,000 stays a miss. Evidence for 840,001 is rejected for that target. The fixtures come from mainnet blocks [840,000](https://blockstream.info/block/0000000000000000000320283a032748cef8227873ff4872689bf23f1cda83a5), [840,001](https://blockstream.info/block/00000000000000000001b48a75d5a3077913f3f441eb7e08c13c43f768db2463) and [840,002](https://blockstream.info/block/00000000000000000002c0cc73626b56fb3ee1ce605b0ce125cc4fb58775a0a9).

The PoC test build sets the contract fee ceiling to 1,000,000 shannons (0.01 CKB). A deployment selects its ceiling at build time using `RACE_FEE_CEILING_SHANNONS` and records it with the deployed script.

## Planned layout

The contract, its Molecule schema and VM integration tests are in `contracts/race/`.

```txt
contracts/race/      The contract; data definitions live here to begin with
crates/race-judge/   Pool mapping, target block judging and reference payouts
crates/race-sdk/     Transaction building
apps/                Operator backend and settlement command line; later the player page
deployments/         Deployment info: networks, contract addresses, SPV instance
```

## Dependencies

[`btc-ckb-kit`](https://github.com/EthanYuan/btc-ckb-kit): the shared kit that lets a CKB contract verify Bitcoin transactions.

## License

[MIT](LICENSE)
