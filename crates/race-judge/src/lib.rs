#![no_std]
#![forbid(unsafe_code)]

//! Mining pool race results from registered Bitcoin payout scripts.

extern crate alloc;

use alloc::collections::BTreeMap;
use molecule::prelude::Reader;

pub use btc_tx::StrippedTransaction;

/// Molecule entities for constructing the map that is committed when a round opens.
#[allow(dead_code, clippy::all)]
pub mod packed {
    include!(concat!(env!("OUT_DIR"), "/pool_map.rs"));
}

pub const MAX_POOLS: u8 = 32;
pub const MAX_MAP_BYTES: usize = 4_096;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Error {
    InvalidEncoding,
    MapTooLarge,
    PoolCount,
    EmptyOption,
    DuplicateScript,
    NotCoinbase,
    AmountOverflow,
    Height,
    Window,
    PastMatch,
}

pub const WINDOW: u32 = 6;

/// An incomplete prefix can be displayed but cannot authorize settlement.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Observation {
    Waiting { next: u32 },
    Matched { height: u32, option: u8 },
    Exhausted,
}

/// Index each registered scriptPubKey by its option in the encoded map.
#[derive(Debug)]
pub struct PoolMap<'a> {
    scripts: BTreeMap<&'a [u8], u8>,
    count: u8,
}

impl<'a> PoolMap<'a> {
    pub fn parse(encoded: &'a [u8], expected_count: u8) -> Result<Self, Error> {
        if encoded.len() > MAX_MAP_BYTES {
            return Err(Error::MapTooLarge);
        }
        let map = packed::PoolMapReader::from_slice(encoded).map_err(|_| Error::InvalidEncoding)?;
        if !(2..=MAX_POOLS).contains(&expected_count) || map.len() != usize::from(expected_count) {
            return Err(Error::PoolCount);
        }

        let mut scripts = BTreeMap::new();
        for option in 0..expected_count {
            let pool = map.get(usize::from(option)).ok_or(Error::InvalidEncoding)?;
            let entries = pool.scripts();
            if entries.is_empty() {
                return Err(Error::EmptyOption);
            }
            for index in 0..entries.len() {
                let script = entries.get(index).ok_or(Error::InvalidEncoding)?;
                if scripts.insert(script.raw_data(), option).is_some() {
                    return Err(Error::DuplicateScript);
                }
            }
        }
        Ok(Self {
            scripts,
            count: expected_count,
        })
    }

    /// Validate a nonempty, consecutive prefix. The caller verifies inclusion,
    /// position zero, common client and tail depth before using it on chain.
    pub fn observe(&self, start: u32, blocks: &[(u32, &[u8])]) -> Result<Observation, Error> {
        if blocks.is_empty() || blocks.len() > WINDOW as usize {
            return Err(Error::Window);
        }
        start.checked_add(WINDOW - 1).ok_or(Error::Height)?;
        for (i, &(height, raw)) in blocks.iter().enumerate() {
            if height != start + i as u32 {
                return Err(Error::Height);
            }
            let tx = StrippedTransaction::parse(raw).map_err(|_| Error::InvalidEncoding)?;
            if let Some(option) = self.winner(&tx)? {
                if i + 1 != blocks.len() {
                    return Err(Error::PastMatch);
                }
                return Ok(Observation::Matched { height, option });
            }
        }
        if blocks.len() == WINDOW as usize {
            Ok(Observation::Exhausted)
        } else {
            Ok(Observation::Waiting {
                next: start + blocks.len() as u32,
            })
        }
    }

    /// Return the zero-based winning option, or None for zero rewards or no 90% share.
    /// The caller supplies the target block's coinbase. Settlement verifies its inclusion separately.
    pub fn winner(&self, coinbase: &StrippedTransaction<'_>) -> Result<Option<u8>, Error> {
        if !coinbase.is_coinbase() {
            return Err(Error::NotCoinbase);
        }
        let mut total = 0u64;
        let mut paid = [0u64; MAX_POOLS as usize];
        for output in coinbase.outputs() {
            total = total
                .checked_add(output.value_sats)
                .ok_or(Error::AmountOverflow)?;
            if let Some(&option) = self.scripts.get(output.script_pubkey) {
                // Each output belongs to at most one option, so the subtotal fits in total.
                paid[usize::from(option)] += output.value_sats;
            }
        }
        if total == 0 {
            return Ok(None);
        }
        // ceil(9 * total / 10), including totals that are not a multiple of ten.
        let threshold = total - total / 10;
        Ok(paid[..usize::from(self.count)]
            .iter()
            .position(|&amount| amount >= threshold)
            .map(|option| option as u8))
    }
}
