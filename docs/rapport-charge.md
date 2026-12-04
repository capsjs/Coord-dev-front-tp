# Rapport de charge : API Coord Events

> SCRUM-86 · mesures du 4 décembre 2026 sur l'API v1.4.0 · script [`perf/charge.js`](../perf/charge.js) (k6 1.8.3) · relancer : `make charge` (ou `make charge VUS=300`).

## Scénario

Trois profils d'utilisateurs simulés **en même temps**, sur les routes principales :

| Profil | Charge | Routes |
| ------ | ------ | ------ |
| **Consultation** (trafic principal) | montée en 30 s jusqu'à **50** visiteurs simultanés (stress : **300**), plateau 1 min, descente 15 s ; 1 s de pause entre deux pages | `GET /api/events` puis 2 × `GET /api/events/{id}` |
| **Inscriptions** | 10 participants connectés en continu pendant 1 min 45 | `POST …/registrations` puis `DELETE …/registrations/me` |
| **Connexions** | 2 connexions par seconde pendant 1 min 45 | `POST /api/auth/login` (bcrypt) |

**Seuils de réussite** (le test échoue s'ils sont dépassés) : moins de **1 % d'erreurs** ; 95ᵉ centile (p95) sous **500 ms** pour la liste, **300 ms** pour la fiche, l'inscription et la désinscription, **1 s** pour la connexion.

**Environnement** : ordinateur portable de développement, Docker Desktop. L'API (un seul processus Node), MySQL et k6 tournent **sur la même machine**, avec d'autres conteneurs actifs. Base de développement : **593 événements à venir** (573 laissés par les tests + 20 créés par le script), soit **193 Ko** pour une réponse de `GET /api/events`. Validation des réponses par le contrat activée (`VALIDATE_RESPONSES=true`, réglage de dev), sauf mention contraire.

## Résultats

**Charge nominale : 50 visiteurs en consultation** (deux passages)

| Route | Médiane | p95 | Seuil p95 | |
| ----- | ------: | --: | --------: | - |
| Liste des événements | 10 – 13 ms | 23 – 119 ms | 500 ms | ✅ |
| Fiche | 2 – 3 ms | 9 – 110 ms | 300 ms | ✅ |
| Inscription | 10 – 15 ms | 31 – 155 ms | 300 ms | ✅ |
| Désinscription | 7 – 9 ms | 36 – 184 ms | 300 ms | ✅ |
| Connexion | 95 – 96 ms | 110 – 219 ms | 1 s | ✅ |

≈ **50 requêtes/s**, **0 % d'erreurs**, tous les seuils respectés avec une large marge.

**Stress : 300 visiteurs en consultation**

| Passage | Débit | Erreurs | p95 liste | p95 inscription | p95 connexion | Seuils |
| ------- | ----: | ------: | --------: | --------------: | ------------: | ------ |
| Validation activée, 1ᵉʳ | 235 req/s | 0 % | 307 ms | 609 ms | 381 ms | ❌ inscription, désinscription |
| Validation activée, 2ᵉ | 211 req/s | 0 % | 775 ms | 1 533 ms | non relevé | ❌ toutes les routes sauf connexion |
| Validation désactivée | 219 req/s | 0 % | 633 ms | 1 474 ms | 851 ms | ❌ toutes les routes sauf connexion |

Un passage supplémentaire (validation désactivée) s'est arrêté pendant la préparation des données ; il n'a pas pu être reproduit et n'est pas pris en compte.

## Analyse

- **Charge nominale tenue** : à 50 visiteurs simultanés, chaque route répond en quelques dizaines de millisecondes et aucune requête n'échoue.
- **Point de saturation vers 210 – 235 requêtes/s** sur cette machine : au-delà, le débit plafonne et ce sont les **temps de réponse** qui augmentent (p95 de plusieurs centaines de millisecondes à plus d'une seconde). L'API ne renvoie **aucune erreur**, même saturée : elle ralentit sans tomber.
- **Les écritures se dégradent en premier** (inscription, désinscription) : elles attendent dans la même file que les centaines de lectures de la liste, sur un seul processus Node.
- **Coût de la validation des réponses : non démontré.** À 300 visiteurs, deux passages identiques donnent des p95 qui varient du simple au double (307 ms puis 775 ms pour la liste) : l'écart entre « avec » et « sans » validation est plus petit que ce bruit, dû au fait que k6, l'API et MySQL partagent la même machine.

## Optimisations possibles

| Priorité | Optimisation | Pourquoi |
| -------- | ------------ | -------- |
| 1 | **Paginer `GET /api/events`** (`?page=&limit=`, déjà défini dans le [guide de style](guide-style-api.md)) | La route la plus appelée renvoie 193 Ko et tous les événements à venir ; sa taille grandit avec les données. |
| 2 | **`VALIDATE_RESPONSES=false` en production** (déjà prévu, [ADR-0008](adr/0008-contrat-api-openapi.md)) | Évite de valider chaque réponse ; gain à mesurer sur un environnement dédié. |
| 3 | **Limiter les tentatives de connexion** ([ADR-0010](adr/0010-securite-de-l-api.md)) | La connexion est la route la plus coûteuse (bcrypt, ≈ 100 ms) : elle est la cible naturelle d'une surcharge volontaire. |
| 4 | **Plusieurs instances de l'API** (conteneurs répliqués derrière un répartiteur, ou mode cluster de Node) | Un seul processus Node utilise un seul cœur : c'est la limite atteinte vers 220 req/s. |

## Visualiser un test dans Grafana

```bash
make up          # l'API
make grafana     # InfluxDB + Grafana : http://localhost:3001 (tableau « Test de charge Coord Events »)
make charge      # k6 envoie ses mesures à InfluxDB pendant le test
make grafana-stop
```

Le tableau de bord ([`perf/grafana/dashboards/charge-k6.json`](../perf/grafana/dashboards/charge-k6.json)) est chargé automatiquement : visiteurs virtuels et requêtes par seconde dans le temps, p95 et médiane par route avec les seuils, erreurs par route, bilan du p95 par route. Exemple pour un test nominal (50 visiteurs) :

![Tableau de bord Grafana d'un test de charge nominal : montée à 61 visiteurs virtuels, 0 % d'erreurs, p95 par route entre 65 et 140 ms](images/grafana-charge.png)

Pour **partager les résultats avec l'équipe**, le même test peut envoyer ses mesures à **Grafana Cloud k6** (projet 8510753) : il tourne toujours sur la machine locale contre l'API locale, seuls les résultats partent dans le cloud, consultables par les membres invités dans l'organisation Grafana.

```bash
cp perf/.env.example perf/.env   # une seule fois, puis y renseigner K6_CLOUD_TOKEN (fichier ignoré par Git)
make charge-cloud                # ou make charge-cloud VUS=300
```

## Limites de ce rapport

- Mesures sur un poste de développement partagé : les valeurs absolues sont indicatives ; seuls les ordres de grandeur et le comportement (pas d'erreur, ralentissement progressif) sont fiables.
- Tests courts (≈ 2 min) : pas d'information sur l'endurance (fuites de mémoire, connexions MySQL sur plusieurs heures).
- Pour des chiffres comparables d'une version à l'autre : relancer `make charge` sur une machine dédiée, sans autre conteneur actif.
