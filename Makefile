COMPOSE := docker compose
API_URL ?= http://localhost:3000

.DEFAULT_GOAL := help
.PHONY: help up down restart build rebuild logs logs-db ps reset seed clean-test test lint install hooks mock front-mock coverage bdd bdd-api charge charge-cloud grafana grafana-stop shell db docs health

help: ## Affiche cette aide
	@echo "Commandes disponibles :"
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "} {printf "  \033[36mmake %-10s\033[0m %s\n", $$1, $$2}'

up: ## Démarre MySQL + API + frontend
	$(COMPOSE) up -d --build
	@echo "Attente de l'API..."
	@for i in $$(seq 1 60); do curl -sf $(API_URL)/api/health >/dev/null && break; sleep 1; done
	@curl -sf $(API_URL)/api/health >/dev/null \
		&& echo "API prête : $(API_URL)/api   |   Swagger : $(API_URL)/api/docs   |   Frontend : http://localhost:8080" \
		|| (echo "L'API ne répond pas, voir : make logs" && exit 1)

down: ## Arrête les conteneurs (les données sont conservées)
	$(COMPOSE) down

restart: ## Redémarre l'API
	$(COMPOSE) restart backend

build: ## Reconstruit et relance l'API après une modif du code
	$(COMPOSE) up -d --build backend

rebuild: ## Reconstruit tout sans cache
	$(COMPOSE) build --no-cache
	$(COMPOSE) up -d

logs: ## Suit les logs de l'API (Ctrl+C pour quitter)
	$(COMPOSE) logs -f backend

logs-db: ## Suit les logs de MySQL
	$(COMPOSE) logs -f db

ps: ## État des conteneurs
	$(COMPOSE) ps

reset: ## Supprime la base et repart de zéro (comptes de démo recréés)
	$(COMPOSE) down -v
	$(MAKE) up

seed: ## Remet les données à zéro (admin + jeu de démo : comptes, événements, inscriptions) sans toucher au schéma
	$(COMPOSE) exec backend node src/reset.js

clean-test: ## Supprime les comptes, événements et inscriptions laissés par les tests (fait après make test / bdd / charge)
	@# En CI (GitHub définit CI=true), la base est jetable (docker compose down -v) : rien à nettoyer.
	@if [ -n "$$CI" ]; then echo "[clean] CI : base jetable, nettoyage ignoré"; else \
		test -d backend/node_modules || (cd backend && npm install); \
		cd backend && npm run --silent clean:test-data; fi

install: ## Installe les dépendances npm du back (pour les tests / l'éditeur)
	cd backend && npm install

hooks: ## Active le hook pre-commit de l'équipe (à lancer une fois par clone)
	git config core.hooksPath .githooks
	@echo "Hook pre-commit activé : docker-compose.yml et lint vérifiés à chaque commit."

test: ## Lance les tests d'intégration (l'API doit tourner : make up)
	@test -d backend/node_modules || (cd backend && npm install)
	@# Nettoie les données de test même si un test échoue, puis renvoie le code de sortie des tests.
	cd backend && API_URL=$(API_URL) npm test; status=$$?; $(MAKE) -s -C .. clean-test; exit $$status

# Les données de couverture sont produites dans le conteneur (chemins /app/src/...) : les tests unitaires
# et le rapport tournent donc dans un conteneur Node qui monte backend/ sur /app, pour que les chemins correspondent.
# --user : les fichiers créés appartiennent à l'utilisateur courant (sinon root sous Linux, notamment en CI).
HOST_UID := $(shell id -u)
HOST_GID := $(shell id -g)
NODE_IN_APP := docker run --rm --user "$(HOST_UID):$(HOST_GID)" -v "$(CURDIR)/backend:/app" -w /app node:22-alpine
COMPOSE_COVERAGE := HOST_UID=$(HOST_UID) HOST_GID=$(HOST_GID) $(COMPOSE) -f docker-compose.yml -f docker-compose.coverage.yml

coverage: ## Mesure la couverture du back (tests d'intégration + unitaires) → backend/coverage/report/index.html
	@test -d backend/node_modules || (cd backend && npm install)
	@# Repart d'une mesure vierge (suppression limitée à backend/coverage).
	$(NODE_IN_APP) node -e "require('fs').rmSync('coverage', { recursive: true, force: true })"
	mkdir -p backend/coverage/tmp
	$(COMPOSE_COVERAGE) up -d --build db backend
	@echo "Attente de l'API..."
	@for i in $$(seq 1 60); do curl -sf $(API_URL)/api/health >/dev/null && break; sleep 1; done
	cd backend && API_URL=$(API_URL) npm test; status=$$?; $(MAKE) -s -C .. clean-test; exit $$status
	@# Arrêt propre (SIGTERM) : Node écrit la couverture à la sortie du processus.
	$(COMPOSE_COVERAGE) stop backend
	@# Contrôle : sans fichier de l'API, le rapport ne contiendrait que les tests unitaires.
	@if ! ls backend/coverage/tmp/*.json >/dev/null 2>&1; then \
		echo "ERREUR : l'API n'a écrit aucune donnée de couverture."; \
		echo "Code de sortie du conteneur : $$($(COMPOSE) ps -a -q backend | xargs docker inspect -f '{{.State.ExitCode}}') (137 = arrêt forcé)"; \
		$(COMPOSE) logs --tail 30 backend; \
		ls -la backend/coverage backend/coverage/tmp; \
		exit 1; \
	fi
	$(NODE_IN_APP) env NODE_V8_COVERAGE=/app/coverage/tmp node --test "test/unit/**/*.test.js"
	$(NODE_IN_APP) node node_modules/c8/bin/c8.js report
	@echo "Rapport HTML : backend/coverage/report/index.html"
	@# Relance l'API normalement (sans mesure de couverture).
	$(COMPOSE) up -d backend >/dev/null

bdd: ## Scénarios Gherkin, niveau API et interface (l'API doit tourner : make up)
	@test -d e2e/node_modules || (cd e2e && npm ci)
	@test -d frontend/node_modules || (cd frontend && npm ci)
	@cd e2e && npx playwright install chromium >/dev/null
	@for i in $$(seq 1 60); do curl -sf $(API_URL)/api/health >/dev/null && break; sleep 1; done
	cd e2e && API_URL=$(API_URL) npm test; status=$$?; $(MAKE) -s -C .. clean-test; exit $$status

bdd-api: ## Scénarios Gherkin, niveau API seulement (sans navigateur)
	@test -d e2e/node_modules || (cd e2e && npm ci)
	@for i in $$(seq 1 60); do curl -sf $(API_URL)/api/health >/dev/null && break; sleep 1; done
	cd e2e && API_URL=$(API_URL) npm run test:api; status=$$?; $(MAKE) -s -C .. clean-test; exit $$status

VUS ?= 50
COMPOSE_CHARGE := $(COMPOSE) -p coord-events-charge -f docker-compose.charge.yml

charge: ## Test de charge k6 (l'API doit tourner) ; VUS=300 pour un stress ; courbes dans Grafana si make grafana
	@mkdir -p perf/resultats
	@if curl -sf http://localhost:8086/ping >/dev/null; then echo "Mesures envoyées à Grafana : http://localhost:3001"; fi
	docker run --rm --add-host=host.docker.internal:host-gateway -v "$(CURDIR):/work" -w /work \
		-e API_URL=http://host.docker.internal:3000 -e VUS=$(VUS) grafana/k6:1.8.3 run \
		$$(curl -sf http://localhost:8086/ping >/dev/null && echo --out influxdb=http://host.docker.internal:8086/k6) \
		perf/charge.js; status=$$?; $(MAKE) -s clean-test; exit $$status

# Jeton Grafana Cloud k6 : lu dans perf/.env (ignoré par Git, modèle perf/.env.example) ou dans l'environnement.
K6_ENV_FILE := $(if $(wildcard perf/.env),--env-file perf/.env,)

charge-cloud: ## Test de charge local, résultats envoyés à Grafana Cloud k6 (jeton dans perf/.env)
	@if [ -z "$$K6_CLOUD_TOKEN" ] && ! grep -qE '^K6_CLOUD_TOKEN=.+' perf/.env 2>/dev/null; then \
		echo "Jeton manquant : cp perf/.env.example perf/.env, puis renseignez K6_CLOUD_TOKEN"; exit 1; fi
	@mkdir -p perf/resultats
	docker run --rm --add-host=host.docker.internal:host-gateway -v "$(CURDIR):/work" -w /work \
		$(K6_ENV_FILE) -e API_URL=http://host.docker.internal:3000 -e VUS=$(VUS) \
		$(if $(K6_CLOUD_TOKEN),-e K6_CLOUD_TOKEN,) grafana/k6:1.8.3 run --out cloud perf/charge.js

grafana: ## Démarre Grafana + InfluxDB pour suivre les tests de charge (http://localhost:3001)
	$(COMPOSE_CHARGE) up -d
	@for i in $$(seq 1 60); do curl -sf http://localhost:3001/api/health >/dev/null && break; sleep 1; done
	@echo "Grafana : http://localhost:3001 (tableau « Test de charge Coord Events »). Lancez ensuite : make charge"

grafana-stop: ## Arrête Grafana et InfluxDB (les mesures sont conservées)
	$(COMPOSE_CHARGE) down

# Mock de l'API (SCRUM-71) : Prism sert les réponses d'exemple de backend/openapi.yaml, sans back ni base.
# Le contrat est lu au démarrage : après une modification d'openapi.yaml, relancer make mock.
MOCK_PORT ?= 4010

mock: ## Fausse API générée depuis openapi.yaml (Prism) : http://localhost:4010/api, sans back ni base (Ctrl+C pour arrêter)
	docker run --rm --init -p $(MOCK_PORT):4010 -v "$(CURDIR)/backend/openapi.yaml:/tmp/openapi.yaml:ro" \
		stoplight/prism:5.14.2 mock -h 0.0.0.0 /tmp/openapi.yaml

front-mock: ## Front en dev (Vite) branché sur le mock ; lancer make mock dans un autre terminal
	@test -d frontend/node_modules || (cd frontend && npm ci)
	cd frontend && VITE_API_URL=http://localhost:$(MOCK_PORT)/api npm run dev

lint: ## Vérifie le code du back (ESLint) et le contrat d'API (Spectral)
	@test -d backend/node_modules || (cd backend && npm install)
	cd backend && npm run lint && npm run lint:api

shell: ## Ouvre un shell dans le conteneur de l'API
	$(COMPOSE) exec backend sh

db: ## Ouvre la console MySQL
	$(COMPOSE) exec db sh -c 'mysql -u"$$MYSQL_USER" -p"$$MYSQL_PASSWORD" "$$MYSQL_DATABASE"'

health: ## Vérifie que l'API répond
	@curl -sf $(API_URL)/api/health && echo || echo "L'API ne répond pas"

docs: ## Ouvre le Swagger dans le navigateur
	@xdg-open $(API_URL)/api/docs >/dev/null 2>&1 || echo "Swagger : $(API_URL)/api/docs"
