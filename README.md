# btc-mining-pool-race

English | [简体中文](README.zh-CN.md)

![Mining pools race along a track towards the Bitcoin block at the finish line](docs/images/banner.svg)

Predict which registered payout group will first receive at least 90% of the positive coinbase output total in a Bitcoin block. Watch up to six blocks starting at H. Labels are informational. The registered scripts determine the result.

> **Testnet PoC.** The flow below describes the design. See Progress for implemented checks. Full settlement and operator automation are pending.

## How a round works

![Opening, sealing, watching a block range, paying winners and carrying a pot](docs/images/overview.svg)

1. **Open automatically.** The operator funds a deposit and fixes the options. Pools run in parallel. Periods in a pool run in sequence. A global event number is for lookup only.
2. **Bet.** The full capacity of each Bet is at risk, starting at 300 test CKB. Check the pool, period, scripts, change and fee before signing.
3. **Collect and seal.** The operator collects first. With a nonempty list, anyone can add missed bets during catch-up. Creation height determines priority. Sealing freezes the list.
4. **Commit.** Anyone may record the sealed reference on Bitcoin by H minus six. An unmatched block leaves the cutoff unchanged.
5. **Observe.** Keep bets sealed on a miss. Stop at the first match and wait at least five blocks beyond the tail. Verify the commitment and every coinbase in the prefix against one SPV client, using two to seven proofs.
6. **Settle.** Pay current winners in proportion to their stakes. Charge only fresh stakes when the deposit is intact. If nobody backed the winning option, carry the entire pot into the next period of this pool. Old bets do not compete again.

Refund all recorded contributions on six misses, a fourth consecutive unbacked result or exhausted carry capacity. Anyone may refund carried funds after 24 hours in Ready or after the result deadline of an empty successor. The first confirmed spend wins any race at the deadline.

## If the operator goes away

Every player's money still has a way out, and none of it needs the operator's signature:

- **If the operator collected at least one bet and then went offline**, anyone can add the bets it missed, seal the round, send the Bitcoin transaction and settle.
- **If no bets were collected**, players can refund their independent bets. The operator can cancel only after the deadline with no entries or carry.
- **Bets that never made the list** are refunded by their own clocks, not the round's. Each bet records two times when it is created: a refund time, from which the bettor can authorize its return, and a later time from which anyone can do that on the bettor's behalf. A bet is eligible for the list only if its refund time is no earlier than the sealing time, and the page sets the later time to the result deadline. Each refunded bet pays its recorded lock at least its full capacity less the contract fee ceiling.
- **Bets the operator left out get compensation on top, under conditions.** The bet itself must be eligible, and either the list still has room or the bet is older than the last entry on the list. The claim pays back the bet's full amount plus a fixed sum from the operator's deposit, for as long as the deposit lasts. It opens at the sealing time and stays open for at least 60 minutes, during which the round cannot be settled. It closes once the round is settled, enters the refund wait, or is cancelled as an empty round. After that, and for bets that do not qualify, only the plain refund remains.
- **A sealed round that never gets its proofs** is refunded in two transactions, and anyone can send both. Once the round's result deadline has passed, someone requests a full-round refund. The waiting period runs from the moment that request confirms. Once it has passed, the refund transaction can be sent, and it returns every stake. The end of the wait only opens the refund: until the refund transaction confirms, the round can still be settled with valid proofs.

## Limits you should know

- **On testnet the result can be manipulated.** Mining a testnet block costs almost nothing, so anyone can mine the target block themselves. This proof of concept validates the flow: collecting, sealing, fetching proofs and settling.
- Current and historical entries share a 2,000-entry cap. A pot may carry over three times.
- No catch-all option. Changing addresses can skip a block. Replay the whole prefix after a reorg and use CKB transactions for actual payouts.

## Design

The detailed design is in [docs/design.zh-CN.md](docs/design.zh-CN.md): data structures, the rules for each transaction, what each rule stops, and the test cases. It is in Chinese for now; an English version will follow once the rules settle.

## Progress

| Milestone | Status |
| --- | --- |
| Contracts run a full round in the test environment | Version 2 opening, cancellation, Ready-to-Open handoff and timed carry exits pass in CKB-VM with fixture inputs. Full-capacity bets of at least 300 test CKB and same-period individual refunds pass in the VM. Generating Ready at settlement is pending. Single-block and contiguous-prefix judging pass an offline mainnet replay. The caller must verify SPV inclusion before settlement. |
| Command line runs a full round on testnet | Not started |
| Operator backend | Not started |
| Player page | Not started |

## Contract checks

Install stable Rust with rustfmt, Clippy and the RISC-V target. Fetch the locked dependencies once, then run the offline CKB-VM tests.

```sh
rustup toolchain install stable --profile minimal --component rustfmt,clippy --target riscv64imac-unknown-none-elf
cargo +stable fetch --locked
RUSTUP_TOOLCHAIN=stable make check
```

Version 2 derives the pool ID by hashing the previous outpoint of input zero and absolute opening output index (little-endian u64). Periods start at one. The witness at the opening output index carries the PoolMap.

The contract uses `race-judge` to validate the pool map when a round opens. The same library reads the coinbase with `btc-tx` and adds up the satoshis paid to every registered script for each option. The offline replay uses two fixed options. The first two blocks pay different registered options, and the third pays neither. A second mapping excludes the first payout. The prefix must stop at 840,001 and reject 840,002 as trailing evidence. The fixtures come from mainnet blocks [840,000](https://blockstream.info/block/0000000000000000000320283a032748cef8227873ff4872689bf23f1cda83a5), [840,001](https://blockstream.info/block/00000000000000000001b48a75d5a3077913f3f441eb7e08c13c43f768db2463) and [840,002](https://blockstream.info/block/00000000000000000002c0cc73626b56fb3ee1ce605b0ce125cc4fb58775a0a9).

The PoC test build sets the contract fee ceiling to 1,000,000 shannons (0.01 CKB). A deployment selects its ceiling at build time using `RACE_FEE_CEILING_SHANNONS` and records it with the deployed script.

## Planned layout

The contract, its Molecule schema and VM integration tests are in `contracts/race/`.

```txt
contracts/race/      The contract; data definitions live here to begin with
crates/race-judge/   Judging: pool mapping and the 90% rule
crates/race-sdk/     Transaction building
apps/                Operator backend and settlement command line; later the player page
deployments/         Deployment info: networks, contract addresses, SPV instance
```

## Dependencies

[`btc-ckb-kit`](https://github.com/EthanYuan/btc-ckb-kit): the shared kit that lets a CKB contract verify Bitcoin transactions.

## License

[MIT](LICENSE)
