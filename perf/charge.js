// Test de charge de l'API Coord Events (SCRUM-86), avec k6.
// Lancer : make charge   (l'API doit tourner : make up). Rapport : docs/rapport-charge.md
//
// Trois profils simulés en même temps, comme en conditions réelles :
//  - consultation : des visiteurs parcourent la liste puis ouvrent des fiches (le trafic principal) ;
//  - inscriptions : des participants connectés s'inscrivent puis se désinscrivent ;
//  - connexions   : des utilisateurs se connectent (route coûteuse : bcrypt est lent par conception).
// Les seuils (thresholds) font échouer le test si l'API devient trop lente ou renvoie des erreurs.
import http from 'k6/http';
import { check, sleep } from 'k6';

const API = `${__ENV.API_URL || 'http://localhost:3000'}/api`;
const PASSWORD = 'motdepasse123';
const NB_EVENEMENTS = 20;
// Pic de visiteurs simultanés du profil consultation (VUS=300 pour un test de stress).
const PIC = Number(__ENV.VUS || 50);

// Seules ces réponses sont des succès ; tout le reste compte dans http_req_failed.
http.setResponseCallback(http.expectedStatuses(200, 201, 204));

export const options = {
  // Grafana Cloud k6 : utilisé seulement avec « make charge-cloud » (k6 run --out cloud).
  // Le test tourne sur la machine locale ; seuls ses résultats sont envoyés au projet ci-dessous.
  cloud: {
    projectID: Number(__ENV.K6_CLOUD_PROJECT_ID || 8510753),
    name: `Coord Events, test de charge (${PIC} visiteurs)`,
  },
  scenarios: {
    consultation: {
      executor: 'ramping-vus',
      exec: 'consultation',
      startVUs: 0,
      stages: [
        { duration: '30s', target: PIC }, // montée progressive jusqu'au pic de visiteurs simultanés
        { duration: '1m', target: PIC }, // plateau
        { duration: '15s', target: 0 }, // redescente
      ],
    },
    inscriptions: {
      executor: 'constant-vus',
      exec: 'inscriptions',
      vus: 10,
      duration: '1m45s',
    },
    connexions: {
      executor: 'constant-arrival-rate',
      exec: 'connexions',
      rate: 2, // 2 connexions par seconde
      timeUnit: '1s',
      duration: '1m45s',
      preAllocatedVUs: 5,
      maxVUs: 20,
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'], // moins de 1 % d'erreurs
    'http_req_duration{route:liste}': ['p(95)<500'],
    'http_req_duration{route:fiche}': ['p(95)<300'],
    'http_req_duration{route:inscription}': ['p(95)<300'],
    'http_req_duration{route:desinscription}': ['p(95)<300'],
    'http_req_duration{route:connexion}': ['p(95)<1000'],
  },
};

const json = (token) => ({
  headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
});
const uniqueEmail = (prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
const inDays = (days) => new Date(Date.now() + days * 86400000).toISOString().replace(/\.\d{3}Z$/, '.000Z');

function register(role) {
  const email = uniqueEmail(`charge-${role}`);
  const res = http.post(`${API}/auth/register`, JSON.stringify({ name: `Charge ${role}`, email, password: PASSWORD, role }), {
    ...json(),
    tags: { route: 'preparation' },
  });
  if (res.status !== 201) throw new Error(`Inscription ${role} impossible : ${res.status} ${res.body}`);
  return { email, token: res.json('token') };
}

// Préparation (hors mesure) : un organisateur, des événements à venir, un compte pour les connexions.
export function setup() {
  const organisateur = register('organizer');
  const eventIds = [];
  for (let i = 0; i < NB_EVENEMENTS; i++) {
    const res = http.post(
      `${API}/events`,
      JSON.stringify({ title: `Charge ${i + 1}`, description: 'Test de charge', date: inDays(10 + i), location: 'Lyon' }),
      { ...json(organisateur.token), tags: { route: 'preparation' } },
    );
    if (res.status !== 201) throw new Error(`Création d'événement impossible : ${res.status} ${res.body}`);
    eventIds.push(res.json('id'));
  }
  const compteConnexion = register('participant');
  return { organisateur, eventIds, compteConnexion };
}

const pick = (ids) => ids[Math.floor(Math.random() * ids.length)];

// Profil 1 : un visiteur consulte la liste, puis deux fiches.
export function consultation({ eventIds }) {
  const liste = http.get(`${API}/events`, { tags: { route: 'liste' } });
  check(liste, { 'liste : 200': (r) => r.status === 200 });
  sleep(1);
  for (let i = 0; i < 2; i++) {
    const fiche = http.get(`${API}/events/${pick(eventIds)}`, { tags: { route: 'fiche' } });
    check(fiche, { 'fiche : 200': (r) => r.status === 200 });
    sleep(1);
  }
}

// Profil 2 : un participant s'inscrit puis se désinscrit (son compte est créé à sa première itération).
let participant = null;
export function inscriptions({ eventIds }) {
  if (!participant) participant = register('participant');
  const id = pick(eventIds);
  const inscription = http.post(`${API}/events/${id}/registrations`, null, { ...json(participant.token), tags: { route: 'inscription' } });
  check(inscription, { 'inscription : 201': (r) => r.status === 201 });
  sleep(1);
  const desinscription = http.del(`${API}/events/${id}/registrations/me`, null, { ...json(participant.token), tags: { route: 'desinscription' } });
  check(desinscription, { 'désinscription : 204': (r) => r.status === 204 });
  sleep(1);
}

// Profil 3 : connexion (bcrypt).
export function connexions({ compteConnexion }) {
  const res = http.post(`${API}/auth/login`, JSON.stringify({ email: compteConnexion.email, password: PASSWORD }), {
    ...json(),
    tags: { route: 'connexion' },
  });
  check(res, { 'connexion : 200': (r) => r.status === 200 });
}

// Nettoyage : suppression des événements créés pour le test (les inscriptions suivent par cascade).
export function teardown({ organisateur, eventIds }) {
  for (const id of eventIds) {
    http.del(`${API}/events/${id}`, null, { ...json(organisateur.token), tags: { route: 'preparation' } });
  }
}

// Résumé texte dans le terminal + résultats JSON pour le rapport.
export function handleSummary(data) {
  const routes = ['liste', 'fiche', 'inscription', 'desinscription', 'connexion'];
  const ligne = (route) => {
    const m = data.metrics[`http_req_duration{route:${route}}`];
    if (!m) return `  ${route.padEnd(15)} (pas de mesure)`;
    const v = m.values;
    const ok = Object.values(m.thresholds ?? {}).every((t) => t.ok);
    return `  ${route.padEnd(15)} médiane ${v.med.toFixed(0).padStart(5)} ms · p95 ${v['p(95)'].toFixed(0).padStart(5)} ms · max ${v.max.toFixed(0).padStart(5)} ms  ${ok ? '✓' : '✗ seuil dépassé'}`;
  };
  const reqs = data.metrics.http_reqs.values;
  const failed = data.metrics.http_req_failed.values.rate;
  const texte = [
    '',
    `Test de charge Coord Events (pic : ${PIC} visiteurs en consultation)`,
    `  Requêtes : ${reqs.count} (${reqs.rate.toFixed(1)}/s) · erreurs : ${(failed * 100).toFixed(2)} %`,
    ...routes.map(ligne),
    '',
  ].join('\n');
  return {
    stdout: texte,
    [`perf/resultats/resume-${PIC}vus.json`]: JSON.stringify(data, null, 2),
  };
}
