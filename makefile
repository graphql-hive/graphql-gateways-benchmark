install:
	npm install
	@for dir in ./gateways/*; do \
		if [ -d $$dir ]; then \
			echo "Installing $$dir"; \
			(cd $$dir && ./install.sh); \
			(cd $$dir && touch k6_summary.json && touch k6_summary.txt); \
			echo "\n"; \
		fi; \
	done

# Build and run the subgraphs
run-subgraphs:
	cargo build --release && ./target/release/subgraphs

test:
	@if [ -z "$(gateway)" ]; then \
		echo "Usage: make test gateway=<gateway_name> mode=<constant|stress|planning|planning-large>"; \
		exit 1; \
	fi
	@if [ -z "$(mode)" ]; then \
	    echo "Usage: make test gateway=<gateway_name> mode=<constant|stress|planning|planning-large>"; \
		exit 1; \
	fi
	@./test.sh $(gateway) $(mode)

test-all:
	@if [ -z "$(mode)" ]; then \
		echo "Usage: make test-all mode=<constant|stress|planning|planning-large>"; \
		exit 1; \
	fi
	@for run_script in ./gateways/*/run.sh; do \
		if [ -x "$$run_script" ]; then \
			gateway=$$(basename $$(dirname "$$run_script")); \
			if [ "$(mode)" = "planning-large" ] && [ "$$gateway" = "hotchocolate" ]; then \
				echo "Skipping $$gateway: planning-large is not supported"; \
				continue; \
			fi; \
			echo "Testing $$gateway"; \
			make test gateway=$$gateway mode=$(mode) || exit 1; \
			echo "\n"; \
		fi; \
	done
	@if [ "$(mode)" = "planning" ]; then \
		cargo run -p toolkit planning-summary; \
	elif [ "$(mode)" = "planning-large" ]; then \
		cargo run -p toolkit planning-summary gateways large; \
	else \
		cargo run -p toolkit summary && cargo run -p toolkit data; \
	fi
