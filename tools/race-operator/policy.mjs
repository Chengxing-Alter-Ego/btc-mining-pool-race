import assert from "node:assert/strict";
export function config(p) {
  if (p.network === "Mainnet") {
    assert.deepEqual(p, { network: "Mainnet", mode: "read-only" });
    return p;
  }
  assert.equal(p.network, "Testnet3");
  assert.equal(p.mode, "operate");
  for (const k of [
    "firstJob",
    "entrySeconds",
    "intervalSeconds",
    "reviewSeconds",
    "minimumCKB",
    "maximumCKB",
    "depth",
    "slots",
    "maxUnresolved",
  ])
    assert.ok(Number.isSafeInteger(p[k]) && p[k] > 0, k);
  assert.ok(
    p.intervalSeconds <= p.entrySeconds &&
      p.entrySeconds >= 600 &&
      p.reviewSeconds >= 1200,
  );
  assert.ok(
    p.slots >= 5 && p.slots <= 64 && p.depth > p.leadBlocks + p.resultDepth,
  );
  assert.equal(p.leadBlocks, 6);
  assert.equal(p.resultDepth, 5);
  assert.equal(p.minimumCKB, 300);
  assert.ok(p.maximumCKB >= 300 && p.maximumCKB <= 310);
  assert.equal(p.feePerCommitSat, 160);
  assert.equal(p.changeFloor, 295);
  assert.ok(typeof p.freeFaucet === "boolean" && typeof p.npc === "boolean");
  assert.ok(Object.keys(p.targets).length > 0);
  for (const [k, v] of Object.entries(p.targets)) {
    assert.match(k, /^[A-Z]$/);
    assert.ok(Number.isSafeInteger(v) && v > 0 && v < p.firstJob);
  }
  return p;
}
export function authorize(p, name, fee, next, opening) {
  assert.equal(config(p).network, "Testnet3");
  assert.ok(fee > 0n && fee <= 1000000n);
  const m =
    /^r([1-9][0-9]*)-(open|collect-[0-9a-f]{16}|seal|request|refund|settle)$/.exec(
      name,
    );
  assert.ok(m);
  const n = Number(m[1]);
  if (m[2] === "open") assert.ok(opening && n === next && n >= p.firstJob);
  else assert.ok(n < next);
}
export const slotCount = (values, due, p) =>
  values.reduce(
    (s, v) =>
      s + Math.max(0, Math.floor((v - p.changeFloor) / p.feePerCommitSat)),
    0,
  ) - due;
export function select(options, ready, count, elapsed, p) {
  if (count >= p.maxUnresolved || elapsed < p.intervalSeconds) return;
  return options
    .slice()
    .sort((a, b) => a.previous - b.previous)
    .find((s) => ready(s.previous));
}
