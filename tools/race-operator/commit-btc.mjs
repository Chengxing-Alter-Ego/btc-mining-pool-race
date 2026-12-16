import { funding, policy } from "./capacity.mjs";
import { timeout } from "./timeout.mjs";
import {
  r,
  b,
  ccc,
  read,
  json,
  save,
  exists,
  assert,
  op,
  api,
  client,
  btc,
  tip,
  now,
  genesis,
  key,
  error,
} from "./core.mjs";
import * as bitcoin from "@scure/btc-signer";

const n = Number(process.argv[3]),
  pre = "r" + n + "-",
  send = process.argv[2] === "--send",
  name = pre + "commit";
const manifest = read("testnet3.json"),
  d = manifest.deployment,
  meta = read(pre + "open-terms.json"),
  pool = meta.pool;
async function run() {
  await genesis();
  await r.verifyNetwork(manifest, client, btc);
  if (exists(name + ".json")) {
    const prev = read(name + ".json");
    const x = await fetch(api + "/tx/" + prev.txid + "/status");
    assert.ok(x.ok);
    console.log(prev.txid, await x.json());
    return;
  }
  const seal = read(pre + "seal.json");
  const z = await r.loadBorn(client, { txHash: seal.hash, index: 0 }),
    a = r.readRound(d, z.cell);
  assert.equal(a.phase, 1);
  assert.equal(z.cell.cellOutput.type.args, pool);
  assert.equal(z.blockHash, seal.blockHash);
  assert.equal(ccc.hashCkb(r.configCodec.encode(a.config)), meta.termsHash);
  const bh = await btc.height(),
    confirm = Number((await tip()).number - z.height + 1n);
  console.log(
    new Date().toISOString(),
    name,
    "CKB",
    confirm,
    "BTC",
    bh,
    "last",
    meta.lastCommit,
  );
  if (exists(pre + "missed.json") || bh >= meta.lastCommit)
    return timeout(n, send, bh);
  if (confirm < 24) throw Error("CKB confirmations pending");
  assert.ok(Number.isSafeInteger(n) && n > 0);
  assert.equal(
    meta.pool,
    read("feed.testnet3.json").watch.pools[meta.letter.charCodeAt(0) - 65],
  );
  assert.equal(policy.feePerCommitSat, 160);
  assert.ok(!exists("PAUSE") && !exists("STOP-WORKER"));
  assert.ok(Object.hasOwn(policy.targets, meta.letter));
  const funds = await funding(),
    row = funds.coins[0];
  assert.ok(row, "waiting for confirmed Testnet3 change");
  const prev = row.txid,
    vout = row.vout;
  assert.ok(row.value >= 455 && row.status.confirmed);
  const previousTx = ccc.hexFrom(
    (await (await fetch(api + "/tx/" + prev + "/hex")).text()).trim(),
  );
  const t = b.parseBitcoin(previousTx);
  assert.equal(t.txid, prev);
  assert.equal(t.outputs[vout].script, op.scriptPubKey);
  assert.equal(t.outputs[vout].amount, BigInt(row.value));
  const fee = 160n,
    outputs = [{ script: op.scriptPubKey, amount: BigInt(row.value) - fee }],
    inputs = [{ previousTx, vout }];
  const unsigned = r.sealPsbt(d, z, confirm, bh, inputs, outputs, fee);
  const tx = bitcoin.Transaction.fromPSBT(ccc.bytesFrom(unsigned), {
    allowUnknownOutputs: true,
    allowUnknownInputs: true,
  });
  assert.equal(tx.fee, fee);
  assert.equal(tx.sign(key(0)), 1);
  const verified = b.assertSignedPsbt(unsigned, ccc.hexFrom(tx.toPSBT()));
  tx.finalize();
  const hex = Buffer.from(tx.extract()).toString("hex");
  assert.equal(verified.txid, tx.id);
  assert.equal(verified.outputs.length, 2);
  assert.equal(verified.outputs[0].amount, outputs[0].amount);
  assert.ok(outputs[0].amount >= 295n);
  assert.equal(verified.outputs[0].script, op.scriptPubKey);
  assert.equal(verified.outputs[0].script, op.scriptPubKey);
  assert.equal(verified.outputs[1].amount, 0n);
  assert.ok(verified.outputs[1].script.startsWith("0x6a2442544343"));
  b.checkCommitment(verified, {
    outPoint: z.cell.outPoint,
    blockHash: z.blockHash,
  });
  assert.ok(tx.vsize <= 159);
  const record = {
    txid: tx.id,
    ckbSeal: seal.hash,
    blockHash: z.blockHash,
    confirmations: confirm,
    change: Number(outputs[0].amount),
    fee: Number(fee),
    vsize: tx.vsize,
    script: verified.outputs[1].script,
    bitcoinTip: bh,
    input: prev + ":" + vout,
  };
  console.log(json(record));
  if (!send) return;
  await genesis();
  assert.ok((await btc.height()) < meta.lastCommit);
  assert.equal(
    (await r.loadBorn(client, z.cell.outPoint)).blockHash,
    z.blockHash,
  );
  assert.ok(!exists("PAUSE") && !exists("STOP-WORKER"));
  save(name + ".json", { ...record, status: "submitting", submittedAt: now() });
  save(name + "-job.json", { pool, inputs, outputs, fee });
  const q = await fetch(api + "/tx", {
    method: "POST",
    body: hex,
    headers: { "content-type": "text/plain" },
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  const res = (await q.text()).trim();
  if (!q.ok || res !== tx.id) throw Error(q.status + " " + res.slice(0, 170));
  save(name + ".json", { ...record, status: "broadcast", submittedAt: now() });
  console.log("broadcast", res);
}
run().catch(error);
