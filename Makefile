.PHONY: check
TARGET := riscv64imac-unknown-none-elf
BUILD_DIR := $(if $(CARGO_TARGET_DIR),$(CARGO_TARGET_DIR),target)
RACE_FEE_CEILING_SHANNONS ?= 1000000
export RACE_FEE_CEILING_SHANNONS

check:
	cargo fmt --all -- --check
	cargo clippy --locked --offline --workspace --all-targets -- -D warnings
	cargo clippy --locked --offline --release --target $(TARGET) --features ckb-vm --bin mining-pool-race -- -D warnings
	cargo build --locked --offline --release --target $(TARGET) --features ckb-vm --bin mining-pool-race
	RACE_CONTRACT_ELF="$$(realpath -- "$(BUILD_DIR)/$(TARGET)/release/mining-pool-race")" cargo test --locked --offline --workspace

.PHONY: e2e
# Network smoke test only. The supplied profile has no Race contract or wallet.
e2e:
	mkdir -p build
	cargo run --release --locked --offline -p race-feed -- once apps/race-feed/testnet.json build/chain-only.sqlite
