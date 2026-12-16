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
  assert.equal(slotCount([775, 775, 775, 775], 1, p), 11);
  assert.equal(slotCount([454, 200], 1, p), -1);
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
