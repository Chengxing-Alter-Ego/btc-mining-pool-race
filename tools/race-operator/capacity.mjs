import { stillReserved } from "./recovery.mjs";
import { available } from "./coins.mjs";
import { config, refillNeeded, select, slotCount } from "./policy.mjs";
import {
  read,
  exists,
  fs,
  sats,
  assert,
  now,
  bitcoin,
  client,
  manifest0,
  r,
  rt,
  ccc,
} from "./core.mjs";
export const policy = config(read("policy.json"));
export const start = policy.firstJob;
export const jobs = () =>
  fs
    .readdirSync(".")
    .map((f) => /^r([0-9]+)-open[.]json$/.exec(f))
    .filter(Boolean)
    .map((x) => Number(x[1]))
    .sort((a, b) => a - b);
export const prefix = (n) => "r" + n + "-";
export const path = () => "";
export const get = (n, k) => read(path(n) + prefix(n) + k + ".json");
export async function funding() {
  assert.equal(policy.feePerCommitSat, 160);
  assert.equal(policy.changeFloor, 295);
  const unspent = await sats(),
    receipts = [],
    ids = jobs();
  for (const n of ids) {
    if (!exists(prefix(n) + "commit.json")) continue;
    const row = get(n, "commit");
    const closed =
      exists(prefix(n) + "result.json") && exists(prefix(n) + "scan.json");
    if (await stillReserved(row, closed, unspent, bitcoin.absent))
      receipts.push(row);
  }
  const coins = available(unspent, receipts);
  const slots = slotCount(
    coins.map((x) => x.value),
    0,
    policy,
  );
  const due = ids.filter(
    (n) =>
      !["commit", "missed", "result"].some((k) =>
        exists(prefix(n) + k + ".json"),
      ),
  ).length;
  return { slots, due, coins, free: slots - due };
}
async function inspectRound(meta) {
  const opening = get(meta.id, "open");
  if (
    opening.status !== "committed" ||
    !Number.isSafeInteger(opening.blockNumber)
  )
    return;
  const tip = await client.getTipHeader();
  const confirmations = Number(tip.number) + 1 - opening.blockNumber;
  if (confirmations < 24) return;
  const header = await client.getHeaderByNumberNoCache(opening.blockNumber);
  if (!header || header.hash !== opening.blockHash) return;
  const d = manifest0.deployment;
  const current = await rt.locate(d, client, meta.pool);
  const round = r.readRound(d, current.cell);
  const config = round.config;
  if (
    Number(round.period) !== meta.period ||
    ccc.hashCkb(r.configCodec.encode(config)) !== meta.termsHash ||
    Number(config.betDeadline) !== meta.betDeadline ||
    Number(config.sealDeadline & r.MASK) !== meta.sealDeadline ||
    config.targetHeight - config.leadBlocks !== meta.lastCommit
  )
    return;
  return {
    confirmations,
    phase: round.phase,
    slots: round.config.maxBets,
    count: round.bets.length,
  };
}

export async function candidate(n, height) {
  const ids = jobs(),
    last = ids.at(-1);
  assert.equal(n, last ? last + 1 : start);
  if (last && !exists(prefix(last) + "ui-picks.json") && policy.npc) return;
  const choices = Object.entries(policy.targets)
    .map(([letter, num]) => ({
      letter,
      previous:
        ids.filter((i) => get(i, "open-terms").letter === letter).at(-1) ?? num,
    }))
    .sort((aa, bb) => aa.previous - bb.previous);
  const active = ids.filter((id) => !exists(prefix(id) + "result.json"));
  const time = now();
  const elapsed = last ? time - get(last, "open-terms").created : Infinity;
  const ready = (s) => exists(prefix(s) + "result.json");
  const early = elapsed < policy.intervalSeconds;
  if (early) {
    if (
      elapsed < 0 ||
      active.length >= policy.maxUnresolved ||
      !choices.some((s) => ready(s.previous))
    )
      return;
    // Inspect the newest opening first. Older closed windows cannot
    // accept bets, even if their settlement receipts are still pending.
    const rounds = active
      .reverse()
      .map((id) => ({ ...get(id, "open-terms"), id }))
      .filter((m) => m.id === last || !(time + 60 >= m.betDeadline));
    if (!(await refillNeeded(rounds, height, time, inspectRound))) return;
  }
  const slot = select(choices, ready, active.length, elapsed, policy, early);
  return slot && { ...slot, refill: early };
}
