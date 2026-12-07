use crate::{check_output_proxy, config, wire::RoundData, Error, Result, ROUND};
use btc_ckb_cell_rules::{
    check_plain_output, require_input_lock, sum_amounts, timestamp_seconds, Timestamp,
};
use ckb_std::{
    ckb_constants::Source,
    ckb_types::{packed::Script, prelude::*},
    high_level::{
        load_cell_capacity, load_cell_data, load_cell_lock_hash, load_cell_occupied_capacity,
        load_input_out_point, load_input_since, load_witness_args,
    },
};
use molecule::prelude::Entity;

fn read(index: usize, source: Source) -> Result<RoundData> {
    let data = load_cell_data(index, source)?;
    let Some((&ROUND, packed)) = data.split_first() else {
        return Err(Error::Shape);
    };
    use molecule::prelude::Reader;
    // Validate before transferring ownership of the syscall buffer to Molecule.
    crate::wire::RoundDataReader::from_slice(packed).map_err(|_| Error::Encoding)?;
    let bytes: molecule::bytes::Bytes = data.into();
    Ok(RoundData::new_unchecked(bytes.slice(1..)))
}

const OPEN: u8 = 0;
const READY: u8 = 3;
const DAY: u64 = 86_400;
const CKB: u64 = 100_000_000;
const EXIT_CARRY: u32 = 4;

fn period(round: &RoundData) -> u64 {
    round.period().unpack()
}

fn fresh(round: &RoundData, phase: u8) -> Result<()> {
    let paid: u64 = round.comp_paid().unpack();
    let height: u64 = round.opened_at().unpack();
    if u8::from(round.phase()) != phase
        || height != 0
        || !round.bets().is_empty()
        || paid != 0
        || round.seal_ref().to_opt().is_some()
    {
        return Err(Error::Shape);
    }
    Ok(())
}

pub fn open(script: &Script, type_hash: &[u8; 32], pool_id: &[u8; 32], index: usize) -> Result<()> {
    let round = read(index, Source::Output)?;
    if period(&round) != 1 || !round.carry().is_empty() {
        return Err(Error::Shape);
    }
    let first = load_input_out_point(0, Source::Input)?;
    let mut hash = ckb_hash::new_blake2b();
    hash.update(first.as_slice());
    hash.update(&(index as u64).to_le_bytes());
    let mut expected = [0u8; 32];
    hash.finalize(&mut expected);
    if &expected != pool_id {
        return Err(Error::PoolId);
    }
    check_open(script, type_hash, index, &round, 0)
}

fn check_open(
    script: &Script,
    type_hash: &[u8; 32],
    index: usize,
    round: &RoundData,
    historical: u64,
) -> Result<()> {
    fresh(round, OPEN)?;
    check_output_proxy(script, type_hash, 0)?;

    let cfg = round.config();
    config::check(&cfg)?;
    let witness = load_witness_args(index, Source::Output)?
        .output_type()
        .to_opt()
        .ok_or(Error::Map)?;
    config::check_map(&cfg, &witness.raw_data())?;
    let fee: u64 = cfg.max_fee().unpack();
    // Carried principal already pays for its serialized history. Reserve the
    // empty state, the future seal reference and all three possible fees.
    let bytes = round.carry().as_slice().len() - 4;
    let base = load_cell_occupied_capacity(index, Source::Output)?
        .checked_sub((bytes as u64).checked_mul(CKB).ok_or(Error::Capacity)?)
        .ok_or(Error::Capacity)?;
    let needed = sum_amounts([
        base,
        historical,
        cfg.deposit().unpack(),
        68 * CKB,
        fee,
        fee,
        fee,
    ])
    .ok_or(Error::Capacity)?;
    if load_cell_capacity(index, Source::Output)? < needed {
        return Err(Error::Capacity);
    }
    let owner = ckb_hash::blake2b_256(cfg.operator_lock().as_slice());
    if owner == load_cell_lock_hash(index, Source::Output)? {
        return Err(Error::Proxy);
    }
    require_input_lock(&owner)?;
    Ok(())
}

// Each batch holds the full original entries, ordered oldest first. Count
// entries across periods before using the remaining capacity for new bets.
fn history(round: &RoundData, last: u64, refund: bool) -> Result<(usize, u64)> {
    let carry = round.carry();
    if carry.len() > 3 {
        return Err(Error::Shape);
    }
    let mut count = 0;
    let mut total = 0u64;
    for (i, batch) in carry.into_iter().enumerate() {
        let p: u64 = batch.period().unpack();
        if p == 0
            || p.checked_add((round.carry().len() - 1 - i) as u64) != Some(last)
            || batch.bets().is_empty()
        {
            return Err(Error::Shape);
        }
        for entry in batch.bets().into_iter() {
            let stake: u64 = entry.nums().stake().unpack();
            if stake < config::MIN_STAKE || count >= usize::from(config::MAX_BETS) {
                return Err(Error::Capacity);
            }
            if refund {
                check_plain_output(
                    count,
                    &ckb_hash::blake2b_256(entry.payout_lock().as_slice()),
                    stake,
                )?;
            }
            total = total.checked_add(stake).ok_or(Error::Capacity)?;
            count += 1;
        }
    }
    Ok((count, total))
}

pub fn resume(script: &Script, type_hash: &[u8; 32], index: usize) -> Result<()> {
    let old = read(0, Source::GroupInput)?;
    let next = read(index, Source::Output)?;
    fresh(&old, READY)?;
    let prev = old.config();
    let cfg = next.config();
    let h: u32 = prev.target_height().unpack();
    let new_h: u32 = cfg.target_height().unpack();
    if period(&old).checked_add(1) != Some(period(&next))
        || new_h <= h.checked_add(race_judge::WINDOW - 1).ok_or(Error::Config)?
        || prev.operator_lock().as_slice() != cfg.operator_lock().as_slice()
        || old.carry().as_slice() != next.carry().as_slice()
    {
        return Err(Error::Shape);
    }
    let (count, historical) = history(&old, period(&old), false)?;
    if count > 0 {
        let deadline = config::absolute(prev.result_deadline().unpack())?;
        let slots = config::uint16(prev.max_bets()).min(config::MAX_BETS - count as u16);
        if config::absolute(cfg.result_deadline().unpack())?
            > deadline.checked_add(DAY).ok_or(Error::Since)?
            || config::uint16(cfg.max_bets()) != slots
        {
            return Err(Error::Config);
        }
        // Only the schedule and remaining slot count can change under carry.
        let expected = prev
            .as_builder()
            .target_height(cfg.target_height())
            .max_bets(cfg.max_bets())
            .bet_deadline(cfg.bet_deadline())
            .collect_deadline(cfg.collect_deadline())
            .seal_deadline(cfg.seal_deadline())
            .settle_after(cfg.settle_after())
            .result_deadline(cfg.result_deadline())
            .build();
        if cfg.as_slice() != expected.as_slice() {
            return Err(Error::Config);
        }
    }
    check_open(script, type_hash, index, &next, historical)
}

pub fn cancel() -> Result<()> {
    let round = read(0, Source::GroupInput)?;
    let phase = u8::from(round.phase());
    if !matches!(phase, OPEN | READY) || !round.bets().is_empty() {
        return Err(Error::Shape);
    }
    let cfg = round.config();
    let since = load_input_since(0, Source::GroupInput)?;
    if phase == OPEN && config::absolute(since)? < config::absolute(cfg.result_deadline().unpack())?
    {
        return Err(Error::Since);
    }
    let owner = ckb_hash::blake2b_256(cfg.operator_lock().as_slice());
    if round.carry().is_empty() {
        require_input_lock(&owner)?;
        return Ok(());
    }
    let tag = load_witness_args(0, Source::GroupInput)?
        .input_type()
        .to_opt()
        .ok_or(Error::Shape)?;
    if tag.raw_data().as_ref() != EXIT_CARRY.to_le_bytes() {
        return Err(Error::Shape);
    }
    if phase == READY && timestamp_seconds(since, Timestamp::Relative).is_none_or(|s| s < DAY) {
        return Err(Error::Since);
    }
    let last = period(&round)
        .checked_sub(u64::from(phase == OPEN))
        .ok_or(Error::Shape)?;
    let (count, total) = history(&round, last, true)?;
    let remainder = load_cell_capacity(0, Source::GroupInput)?
        .checked_sub(total)
        .and_then(|n| n.checked_sub(cfg.max_fee().unpack()))
        .ok_or(Error::Capacity)?;
    check_plain_output(count, &owner, remainder)?;
    Ok(())
}
