# Coord Events : gestionnaire d'événements

Gestionnaire d'événements : API back-end (`backend/`) et interface web (`frontend/`), avec trois rôles :

| Rôle          | Description                                                  |
| ------------- | ------------------------------------------------------------ |
| `admin`       | Gère les comptes (liste, changement de rôle, suppression) et peut gérer tous les événements |
| `organizer`   | Crée, modifie et supprime ses événements, en fixe la capacité ; consulte la liste de leurs participants |
| `participant` | Consulte les événements ; s'y inscrit et s'en désinscrit      |

**Stack back** : Node.js 22 · Express 5 · MySQL 8.4 · JWT · OpenAPI 3 → [`backend/README.md`](backend/README.md)

**Stack front** : React 19 · TypeScript · Vite · React Router → [`frontend/README.md`](frontend/README.md)

> État actuel : **comptes, connexion, gestion des événements** (création, modification, suppression, liste, fiche) **et inscriptions** (s'inscrire et se désinscrire depuis la fiche d'un événement, liste des participants pour l'organisateur, capacité maximale et places restantes).

## Démarrage rapide

```bash
make up
```

La commande lance MySQL, l'API et le front, puis attend que l'API réponde. Sans `make`, utilisez `docker compose up -d --build`.

| Service          | URL                                |
| ---------------- | ---------------------------------- |
| Front (conteneur) | http://localhost:8080             |
| API              | http://localhost:3000/api          |
| Swagger (doc testable) | http://localhost:3000/api/docs |
| Doc publiée (consultation) | https://capsjs.github.io/Coord-dev-front-tp/ |
| MySQL (depuis l'hôte) | `localhost:3307` (user `events` / `events`) |

Pour développer le front avec rechargement automatique (http://localhost:5173) : voir [`frontend/README.md`](frontend/README.md). Pour l'API sans Docker : voir [`backend/README.md`](backend/README.md).

### Comptes de démo

Créés par l'API au premier démarrage :

| Rôle        | Email                      | Mot de passe |
| ----------- | -------------------------- | ------------ |
| admin       | `admin@events.local`       | `admin1234`  |
| organizer   | `orga@events.local`        | `orga1234`   |
| participant | `participant@events.local` | `part1234`   |
| participant | `camille@events.local`     | `part1234`   |

Avec eux, un jeu de données cohérent (SCRUM-71, [backend/src/seed.js](backend/src/seed.js)) : 4 événements d'Olivia Orga
(gratuit, payant, avec ou sans jauge, un atelier complet, un événement passé) et leurs inscriptions. Les dates sont relatives
au jour du seed. Le jeu de démo se désactive avec `SEED_DEMO=false`.

Les tests (`make test`, `make bdd`, `make coverage`, `make charge`) suppriment à la fin les comptes qu'ils ont créés
(`test-…`, `bdd-…`, `charge-…@example.com`) avec leurs événements et inscriptions : l'appli n'affiche que la démo et
ce que vous avez saisi. `make seed` remet la base dans l'état de démo.

### Configuration

Pour personnaliser (ports, secret JWT, identifiants admin…), copiez le fichier d'exemple puis éditez-le :

```bash
cp .env.example .env
```

Liste complète des variables et de leur rôle : [`backend/README.md`](backend/README.md#variables-denvironnement).

### Commandes `make`

Tapez `make` seul pour afficher la liste.

| Commande       | Effet                                                          |
| -------------- | -------------------------------------------------------------- |
| `make up`      | Démarre MySQL + l'API + le front et attend que l'API soit prête |
| `make down`    | Arrête les conteneurs (les données sont conservées)            |
| `make build`   | Reconstruit et relance l'API après une modification du code    |
| `make restart` | Redémarre l'API sans reconstruire                              |
| `make rebuild` | Reconstruit tout sans cache                                    |
| `make logs`    | Suit les logs de l'API (`make logs-db` pour MySQL)             |
| `make ps`      | État des conteneurs                                            |
| `make health`  | Vérifie que l'API répond                                       |
| `make docs`    | Ouvre le Swagger dans le navigateur                            |
| `make test`    | Lance les tests du back (l'API doit tourner)                   |
| `make coverage` | Tests + mesure de la couverture du back (rapport HTML dans `backend/coverage/report/`) |
| `make bdd`     | Scénarios Gherkin, niveau API et interface (l'API doit tourner) ; `make bdd-api` pour l'API seule |
| `make charge`  | Test de charge k6 (l'API doit tourner) ; `make charge VUS=300` pour un test de stress |
| `make grafana` | Grafana + InfluxDB pour suivre les tests de charge en courbes (http://localhost:3001) ; `make grafana-stop` pour l'arrêter |
| `make charge-cloud` | Même test, résultats partagés avec l'équipe sur Grafana Cloud k6 (jeton dans `perf/.env`, modèle `perf/.env.example`) |
| `make lint`    | Vérifie le code du back (ESLint) et le contrat d'API (Spectral) |
| `make mock`    | Fausse API générée depuis `openapi.yaml` (Prism), sur http://localhost:4010/api, sans back ni base |
| `make front-mock` | Front en dev branché sur le mock (lancer `make mock` dans un autre terminal) |
| `make db`      | Ouvre la console MySQL                                         |
| `make shell`   | Ouvre un shell dans le conteneur de l'API                      |
| `make reset`   | **Vide la base** et redémarre (comptes de démo recréés)        |
| `make seed`    | Remet les données à l'état de démo (sans redémarrer ni toucher au schéma) |
| `make clean-test` | Supprime seulement les données laissées par les tests       |
| `make install` | Installe les dépendances npm du back en local                  |
| `make hooks`   | Active le hook pre-commit (compose + lint vérifiés à chaque commit), une fois par clone |

### Travailler sur le front sans le back : le mock de l'API

`make mock` démarre [Prism](https://stoplight.io/open-source/prism), qui lit [backend/openapi.yaml](backend/openapi.yaml)
et répond comme l'API, sans Node ni MySQL (seul Docker est nécessaire). Dans un autre terminal, `make front-mock` lance
le front (Vite, http://localhost:5173) branché sur le mock au lieu de l'API.

- **Réponses** : les exemples du contrat (`components/examples`), qui reprennent le jeu de démo des seeds : 3 événements
  à venir, Olivia Orga connectée en organisatrice, les 2 inscrits de l'atelier Docker… Toute connexion renvoie Olivia Orga.
- **Requêtes vérifiées** : un corps invalide renvoie 400 et une route protégée appelée sans jeton renvoie 401, comme l'API.
- **Limites** : le mock ne retient rien (un événement créé n'apparaît pas dans la liste), sert toujours le même
  exemple quel que soit l'`id`, et n'applique pas les règles métier (rôles, jauge pleine, déjà inscrit).
- Une route ajoutée au contrat est disponible dans le mock dès qu'on relance `make mock` : le front peut avancer avant
  que le back l'ait codée. Pensez à lui donner un exemple réaliste, que Spectral (`make lint`) vérifie contre le schéma.

## Intégration continue

Chaque PR déclenche les workflows concernés par les fichiers modifiés (dossier [`.github/workflows/`](.github/workflows/)) :

| Workflow | Déclenché par | Vérifie |
| -------- | ------------- | ------- |
| **CI Back** | `backend/`, `docker-compose.yml`, `Makefile`, exigences, scénarios | compose valide, lint, tests unitaires, matrice de traçabilité, build Docker, tests d'intégration, couverture |
| **Scénarios Gherkin** | `backend/`, `frontend/`, `e2e/`, `docker-compose.yml` | critères d'acceptation exécutés au niveau API et dans l'interface (Chromium) ; résumé par fonctionnalité |
| **CI Front** | `frontend/`, `docker-compose.yml`, `Makefile` | lint, tests et couverture, build, image Docker |
| **CI Contrat d'API** | `backend/openapi.yaml` | Spectral, changements cassants (oasdiff) |
| **Documentation de l'API** | `backend/openapi.yaml` | génère la doc Swagger ; la publie sur GitHub Pages après merge sur `main` |

Le hook pre-commit (`make hooks`) fait une partie de ces vérifications avant même le commit.

## Documentation

| Document | Contenu |
| -------- | ------- |
| [`backend/README.md`](backend/README.md) | API : variables d'environnement, routes, contrat, tests, structure |
| [`frontend/README.md`](frontend/README.md) | Interface : pages, authentification, structure |
| [`e2e/README.md`](e2e/README.md) | Scénarios Gherkin (critères d'acceptation exécutables) : lancer, écrire un scénario |
| [`docs/guide-style-api.md`](docs/guide-style-api.md) | Conventions de l'API : nommage, codes HTTP, erreurs, pagination |
| [`docs/adr/`](docs/adr/README.md) | Décisions d'architecture et leurs raisons |
| [`docs/plan-de-test.md`](docs/plan-de-test.md) | Stratégie de test : pyramide, outils, responsabilités |
| [`docs/definition-of-done.md`](docs/definition-of-done.md) | Ce qui doit être vrai pour qu'une story soit terminée |
| [`docs/rapport-charge.md`](docs/rapport-charge.md) | Test de charge : scénario, résultats, optimisations possibles |
| [`docs/matrice-tracabilite.md`](docs/matrice-tracabilite.md) | Quel test vérifie quel critère d'acceptation |

## Structure

```
backend/                    # API Express (voir backend/README.md)
frontend/                   # interface React (voir frontend/README.md)
e2e/                        # scénarios Gherkin exécutés avec Playwright (voir e2e/README.md)
docs/                       # ADR, guide de style de l'API, plan de test, Definition of Done, matrice de traçabilité
.github/workflows/          # CI Back, CI Front, CI Contrat d'API, publication de la doc
.githooks/                  # hook pre-commit de l'équipe (make hooks)
docker-compose.yml          # MySQL + API + front ; docker-compose.coverage.yml pour make coverage
Makefile                    # raccourcis : make up, make test…
```
