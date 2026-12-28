.PHONY: bench doctor install test website run-subgraphs

# Everything that the published results are made of, for one gateway or all.
# Usage: make bench [gateway=hive-router] [mode="constant rate"] [quick=1]
bench:
	@BENCH_MODES="$(mode)" BENCH_QUICK="$(quick)" ./bench.sh $(gateway)

# Can this machine run the benchmark?
doctor:
	@./scripts/doctor.sh

# Usage: make install [gateway=hive-router]
install:
	@./scripts/install.sh $(gateway)

# One scenario, one gateway, one run.
test:
	@if [ -z "$(gateway)" ] || [ -z "$(mode)" ]; then \
		echo "Usage: make test gateway=<gateway_name> mode=<constant|rate|delay|stress|planning|planning-large>"; \
		exit 1; \
	fi
	@./test.sh $(gateway) $(mode)

# The website with your own results. Needs `npm install`.
website:
	@cargo run -p toolkit website results website/results.json
	@npm run dev -w website

# Build and run the subgraphs
run-subgraphs:
	cargo build --release && ./target/release/subgraphs
