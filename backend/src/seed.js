import { config } from './config.js';
import { query, withTransaction } from './db.js';
import { createUser, findUserByEmail } from './users.js';

async function ensureUser(data) {
  const existing = await findUserByEmail(data.email);
  if (existing) return existing.id;
  const user = await createUser(data);
  console.log(`[seed] Compte ${data.role} créé : ${data.email}`);
  return user.id;
}

export async function seedAdmin() {
  const [admin] = await query("SELECT id FROM users WHERE role = 'admin' LIMIT 1");
  if (!admin) await ensureUser({ ...config.admin, role: 'admin' });
}

const DAY = 24 * 60 * 60 * 1000;
const inDays = (days, hour = 18) => {
  const d = new Date(Date.now() + days * DAY);
  d.setUTCHours(hour, 0, 0, 0);
  return d;
};

// Jeu de données de démo (SCRUM-71) : dates relatives à aujourd'hui, pour que les événements « à venir » le restent.
// Couvre les cas visibles dans l'appli : gratuit / payant, avec ou sans jauge, complet, passé.
const DEMO_EVENTS = [
  {
    key: 'meetup',
    title: 'Meetup JavaScript Lyon',
    description: 'Trois talks courts autour de React 19 et des Server Components, suivis d’un apéro.',
    date: inDays(7),
    location: 'La Cordée, Lyon',
    price: 0,
    capacity: 40,
  },
  {
    key: 'docker',
    title: 'Atelier Docker pour débutants',
    description: 'Deux heures de pratique : images, conteneurs et Docker Compose. Apportez votre ordinateur.',
    date: inDays(14, 9),
    location: 'Ynov Campus, Paris',
    price: 25,
    capacity: 2,
  },
  {
    key: 'a11y',
    title: 'Conférence Accessibilité Web',
    description: 'Une journée pour rendre ses interfaces utilisables par tous : RGAA, lecteurs d’écran, contrastes.',
    date: inDays(30, 8),
    location: 'Cap Sciences, Bordeaux',
    price: 49,
    capacity: null,
  },
  {
    key: 'retex',
    title: 'Soirée retours d’expérience Front',
    description: 'Les équipes racontent leur passage de Vue à React : ce qui a marché, ce qu’elles referaient autrement.',
    date: inDays(-10),
    location: 'EuraTechnologies, Lille',
    price: 0,
    capacity: null,
  },
];

// Inscriptions : l'atelier Docker (jauge de 2) est complet.
const DEMO_REGISTRATIONS = {
  'participant@events.local': ['meetup', 'docker', 'retex'],
  'camille@events.local': ['docker', 'a11y'],
};

export async function seedDemo() {
  const organizerId = await ensureUser({ email: 'orga@events.local', password: 'orga1234', name: 'Olivia Orga', role: 'organizer' });
  const participants = {
    'participant@events.local': await ensureUser({ email: 'participant@events.local', password: 'part1234', name: 'Paul Participant', role: 'participant' }),
    'camille@events.local': await ensureUser({ email: 'camille@events.local', password: 'part1234', name: 'Camille Participante', role: 'participant' }),
  };

  // Idempotent : les événements de démo ne sont créés qu'une fois (au premier démarrage ou après un reset).
  const [{ n }] = await query('SELECT COUNT(*) AS n FROM events WHERE organizer_id = ?', [organizerId]);
  if (Number(n) > 0) return;

  await withTransaction(async (conn) => {
    const ids = {};
    for (const { key, title, description, date, location, price, capacity } of DEMO_EVENTS) {
      const [r] = await conn.query(
        'INSERT INTO events (title, description, date, location, price, currency, capacity, organizer_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [title, description, date, location, price, 'EUR', capacity, organizerId],
      );
      ids[key] = r.insertId;
    }
    for (const [email, keys] of Object.entries(DEMO_REGISTRATIONS)) {
      for (const key of keys) {
        await conn.query('INSERT INTO registrations (event_id, user_id) VALUES (?, ?)', [ids[key], participants[email]]);
      }
    }
  });
  console.log(`[seed] ${DEMO_EVENTS.length} événements de démo créés`);
}

// Remet la base dans l'état d'un premier démarrage : tout est supprimé sauf le compte admin,
// puis le jeu de démo est recréé. Les inscriptions et événements partent en cascade avec leurs comptes.
export async function resetData() {
  await query('DELETE FROM registrations');
  await query('DELETE FROM events');
  await query("DELETE FROM users WHERE role <> 'admin'");
  await seedAdmin();
  await seedDemo();
}
