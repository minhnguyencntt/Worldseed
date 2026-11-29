.PHONY: tailscale-up tailscale-down

tailscale-up: ## Expose the dev server at https://worldseed.<tailnet>.ts.net (Docker; TS_AUTHKEY in .env for the first join)
	docker compose -f tailscale/compose.yml --env-file .env up -d

tailscale-down: ## Stop the worldseed Tailscale node (its state is kept for the next start)
	docker compose -f tailscale/compose.yml --env-file .env down

.PHONY: services-install services-uninstall services-restart services-status services-logs

services-install: ## Run backend (Air) and frontend (Vite HMR) as launchd services that survive logouts and crashes
	./scripts/services.sh install

services-uninstall: ## Stop and remove the launchd services
	./scripts/services.sh uninstall

services-restart: ## Restart the launchd services
	./scripts/services.sh restart

services-status: ## Show whether the launchd services run and answer
	./scripts/services.sh status

services-logs: ## Follow the launchd services' logs
	./scripts/services.sh logs
