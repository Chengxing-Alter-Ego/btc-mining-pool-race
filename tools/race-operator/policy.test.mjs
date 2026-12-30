import test from "node:test";
import assert from "node:assert/strict";
import { config, authorize, select, slotCount } from "./policy.mjs";
import { readFileSync } from "node:fs";
const sample = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url)));
const p = sample("./testnet3.example.json");
test("R-92 | mainnet has no signing or faucet path", () => {
  assert.equal(config(sample("./mainnet.example.json")).mode, "read-only");
  for (const patch of [
    { network: "Mainnet" },
    { freeFaucet: true, network: "Mainnet", mode: "read-only" },
    { network: "Testnet4" },
    { feePerCommitSat: 161 },
    { maximumCKB: 311 },
    { intervalSeconds: 6601 },
  ])
    assert.throws(() => config({ ...p, ...patch }));
  assert.throws(() =>
    authorize({ ...p, network: "Mainnet" }, "r3-open", 1n, 3, true),
  );
});
test("R-92 | only approved transitions within per-transaction caps", () => {
  config(p);
  authorize(p, "r3-open", 1000000n, 3, true);
  for (const action of [
    "r4-open",
    "r3-transfer",
    "reserve",
    "r3-refund",
    "r3-ui-1",
  ])
    assert.throws(() => authorize(p, action, 1n, 3, true));
  assert.throws(() => authorize(p, "r3-open", 1000001n, 3, true));
  assert.throws(() => authorize(p, "r3-open", 1n, 3, false));
  authorize(p, "r2-refund", 10000n, 3, false);
});
test("R-92 | spread openings, prefer oldest ready pool and reserve BTC for live rounds", () => {
  assert.equal(slotCount([775, 775, 775, 775], 1, p), 15);
  assert.equal(slotCount([454, 200], 1, p), 0);
  const options = [
    { letter: "A", previous: 2 },
    { letter: "B", previous: 1 },
  ];
  assert.equal(select(options, () => true, 0, 4800, p).letter, "B");
  assert.equal(select(options, (n) => n === 2, 0, 4800, p).letter, "A");
  assert.equal(
    select(options, () => true, 0, 4799, p),
    undefined,
  );
  assert.equal(
    select(options, () => true, 12, 4800, p),
    undefined,
  );
});
test("R-92 | new Testnet3 periods accept up to 2,000 tickets", () => {
  assert.equal(config(p).slots, 2000);
  assert.equal(config({ ...p, slots: 32 }).slots, 32);
  for (const slots of [4, 2001, 10.5])
    assert.throws(() => config({ ...p, slots }));
});
test("R-92 | collect the admitted prefix in bounded batches without reordering", async () => {
  const { collectionBatch } = await import("./policy.mjs");
  const incoming = Array.from({ length: 2000 }, (_, i) => i);
  const next = collectionBatch(incoming);
  assert.deepEqual(next, incoming.slice(0, 64));
  assert.deepEqual(collectionBatch(incoming.slice(1984)), incoming.slice(1984));
  assert.equal(incoming.length, 2000);
});

test("R-94 | refill only when every live round has lost entry", async () => {
  const { refillNeeded } = await import("./policy.mjs");
  const round = { betDeadline: 2000, sealDeadline: 3200, lastCommit: 105 };
  const open = { confirmations: 24, phase: 0, count: 4, slots: 5 };
  const need = (states, height = 100, time = 1000) =>
    refillNeeded(
      states.map((state) => ({ ...round, state })),
      height,
      time,
      async (r) => r.state,
    );
  // Four ten-minute blocks until seal, plus one spare. Equality still fits.
  assert.equal(await need([open]), false);
  assert.equal(await need([open], 101), true);
  assert.equal(await need([open], 100, 1940), true);
  assert.equal(await need([{ ...open, count: 5 }]), true);
  assert.equal(await need([{ ...open, phase: 1 }]), true);
  assert.equal(await need([{ ...open, count: 5 }, open]), false);
  assert.equal(await need([], 100), true);
  for (const uncertain of [
    null,
    { ...open, confirmations: 23 },
    { ...open, count: undefined },
  ])
    assert.equal(await need([{ ...open, count: 5 }, uncertain], 101), false);
  assert.equal(await need([open], null), false);
  assert.equal(await need([{ ...open, count: 5 }], null), false);
  assert.equal(await need([], -1), false);
  assert.equal(await need([{ ...open, phase: 99 }]), false);
  assert.equal(await need([{ ...open, count: 6 }], 101), false);
  assert.equal(await need([{ ...open, slots: 0, count: 0 }]), false);
  assert.equal(await need([{ ...open, confirmations: NaN }], 101), false);
  assert.equal(await need([open], 100, 1939), false);
});

test("R-94 | a refill skips only the interval and respects the unresolved limit", () => {
  const pools = [
    { letter: "M", previous: 3 },
    { letter: "A", previous: 1 },
  ];
  const choose = (count, ready, refill) =>
    select(pools, ready, count, 600, p, refill);
  assert.equal(choose(2, () => true, true)?.letter, "A");
  assert.equal(choose(2, (n) => n === 3, true)?.letter, "M");
  assert.equal(
    choose(2, () => true, false),
    undefined,
  );
  assert.equal(
    choose(2, () => false, true),
    undefined,
  );
  assert.equal(
    choose(12, () => true, true),
    undefined,
  );
});
