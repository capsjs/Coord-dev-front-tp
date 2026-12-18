// Prérequis : l'API doit tourner (make up) avec SEED_DEMO=true.
import { describe, it, before } from "node:test";
import assert from "node:assert/strict";

import { ADMIN, api, register, withDb } from "./helpers.js";

// Dates à la seconde près : l'API les stocke sans millisecondes.
const inDays = (days) => {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  d.setUTCMilliseconds(0);
  return d.toISOString();
};

const without = (key) => {
  const event = validEvent();
  delete event[key];
  return event;
};

const validEvent = (overrides = {}) => ({
  title: "Meetup JavaScript",
  description: "Soirée de talks autour de React 19.",
  date: inDays(30),
  location: "La Cordée, Lyon",
  price: 10,
  currency: "EUR",
  ...overrides,
});

describe("Création d'un événement (POST /api/events)", () => {
  let organizer;
  before(async () => {
    organizer = await register("organizer");
  });

  it("crée l'événement et en fait l'organisateur l'utilisateur connecté [F01.1] [F01.4]", async () => {
    const body = validEvent();
    const res = await api("POST", "/api/events", {
      token: organizer.token,
      body,
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.ok(Number.isInteger(res.body.id));
    assert.equal(res.body.title, body.title);
    assert.equal(res.body.description, body.description);
    assert.equal(res.body.date, body.date);
    assert.equal(res.body.location, body.location);
    assert.equal(res.body.price, 10);
    assert.equal(res.body.currency, "EUR");
    assert.equal(res.body.organizerId, organizer.user.id);
    assert.deepEqual(res.body.organizer, {
      id: organizer.user.id,
      name: organizer.user.name,
    });
    assert.ok(res.body.createdAt);
    assert.ok(res.body.updatedAt);
  });

  it("applique les valeurs par défaut (description vide, gratuit, EUR)", async () => {
    const { title, date, location } = validEvent();
    const res = await api("POST", "/api/events", {
      token: organizer.token,
      body: { title, date, location },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.description, "");
    assert.equal(res.body.price, 0);
    assert.equal(res.body.currency, "EUR");
  });

  it("autorise un admin", async () => {
    const admin = (await api("POST", "/api/auth/login", { body: ADMIN })).body;
    const res = await api("POST", "/api/events", {
      token: admin.token,
      body: validEvent(),
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.organizerId, admin.user.id);
    // L'admin n'est pas un compte de test : on supprime l'événement, sinon il resterait dans l'appli.
    await api("DELETE", `/api/events/${res.body.id}`, { token: admin.token });
  });

  it("exige un jeton (401) et le rôle organizer ou admin (403) [F08b.1] [F08b.4]", async () => {
    assert.equal(
      (await api("POST", "/api/events", { body: validEvent() })).status,
      401,
    );
    const participant = await register("participant");
    const res = await api("POST", "/api/events", {
      token: participant.token,
      body: validEvent(),
    });
    assert.equal(res.status, 403);
    assert.ok(res.body.error);
  });

  it("valide les champs (400) [F01.2] [F01.3]", async () => {
    const cases = [
      without("title"),
      without("date"),
      without("location"),
      validEvent({ title: "ab" }),
      validEvent({ title: "x".repeat(151) }),
      validEvent({ date: "pas-une-date" }),
      validEvent({ date: inDays(-1) }),
      validEvent({ location: "a" }),
      validEvent({ price: -5 }),
      validEvent({ price: "10" }),
      validEvent({ currency: "euro" }),
      validEvent({ description: 42 }),
    ];
    for (const body of cases) {
      const res = await api("POST", "/api/events", {
        token: organizer.token,
        body,
      });
      assert.equal(res.status, 400, `attendu 400 pour ${JSON.stringify(body)}`);
      assert.ok(res.body.error);
    }
  });

  it('refuse les balises HTML dans les champs texte (400, rien n\'est créé)', async () => {
    const cases = [
      validEvent({ title: '<script>alert(1)</script>' }),
      validEvent({ description: 'Super soirée <img src=x onerror="alert(1)">' }),
      validEvent({ location: 'Lyon</p>' }),
    ];
    for (const body of cases) {
      const res = await api('POST', '/api/events', { token: organizer.token, body });
      assert.equal(res.status, 400, `attendu 400 pour ${JSON.stringify(body)}`);
      assert.match(res.body.error, /balises HTML interdites/);
    }
    const list = await api('GET', '/api/events');
    assert.ok(!list.body.some((e) => /[<>]/.test(`${e.title}${e.description}${e.location}`)));
  });
});

describe("Liste des événements à venir (GET /api/events)", () => {
  let organizer;
  let pastId;
  before(async () => {
    organizer = await register("organizer");
    pastId = await withDb(async (db) => {
      const [r] = await db.query(
        "INSERT INTO events (title, description, date, location, organizer_id) VALUES ('Événement passé', '', ?, 'Lyon', ?)",
        [new Date(Date.now() - 24 * 60 * 60 * 1000), organizer.user.id],
      );
      return r.insertId;
    });
  });

  it("est publique et renvoie les événements à venir triés par date croissante [F04.1] [F04.2] [F01.5]", async () => {
    const later = await api("POST", "/api/events", {
      token: organizer.token,
      body: validEvent({ date: inDays(60) }),
    });
    const sooner = await api("POST", "/api/events", {
      token: organizer.token,
      body: validEvent({ date: inDays(2) }),
    });

    const res = await api("GET", "/api/events");
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body));

    const ids = res.body.map((e) => e.id);
    assert.ok(ids.includes(later.body.id) && ids.includes(sooner.body.id));
    assert.ok(
      ids.indexOf(sooner.body.id) < ids.indexOf(later.body.id),
      "le plus proche doit venir en premier",
    );

    const dates = res.body.map((e) => Date.parse(e.date));
    assert.deepEqual(
      dates,
      [...dates].sort((a, b) => a - b),
    );
    assert.ok(
      dates.every((d) => d > Date.now()),
      "aucun événement passé",
    );
  });

  it("n'inclut pas les événements passés [F04.1]", async () => {
    const res = await api("GET", "/api/events");
    assert.ok(!res.body.some((e) => e.id === pastId));
  });

  it("renvoie le nom de l'organisateur avec chaque événement", async () => {
    const res = await api("GET", "/api/events");
    assert.ok(res.body.length > 0);
    for (const e of res.body) {
      assert.equal(e.organizer.id, e.organizerId);
      assert.equal(typeof e.organizer.name, "string");
    }
  });
});

describe("Recherche et filtres (GET /api/events)", () => {
  const keyword = `scrum95-${Date.now()}`;
  const day = inDays(10).slice(0, 10);
  const nextDay = inDays(11).slice(0, 10);
  let titleMatch;
  let descriptionMatch;
  let outsideRange;

  before(async () => {
    const organizer = await register("organizer");

    async function create(overrides) {
      const body = validEvent({
        title: "Conférence",
        description: "",
        ...overrides,
      });
      const res = await api("POST", "/api/events", {
        token: organizer.token,
        body,
      });
      assert.equal(res.status, 201, JSON.stringify(res.body));
      return res.body.id;
    }

    titleMatch = await create({
      title: `Été ${keyword} à 100 %`,
      date: `${day}T00:00:00Z`,
      location: "Centre, Évry",
    });
    descriptionMatch = await create({
      description: `été ${keyword} à 100 euros`,
      date: `${day}T23:59:59Z`,
      location: "Lyon",
    });
    outsideRange = await create({
      description: `été ${keyword}`,
      date: `${nextDay}T00:00:00Z`,
      location: "Centre, Évry",
    });
  });

  async function search(filters) {
    const res = await api("GET", `/api/events?${new URLSearchParams(filters)}`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body.map((event) => event.id);
  }

  it("cherche une sous-chaîne dans le titre ou la description, avec un caractère % littéral [F11.1]", async () => {
    assert.deepEqual(await search({ q: ` ETE ${keyword} ` }), [
      titleMatch,
      descriptionMatch,
      outsideRange,
    ]);
    assert.deepEqual(await search({ q: `${keyword} à 100 %` }), [titleMatch]);
  });

  it("inclut le début et la fin du jour et combine les dates, le lieu et le mot-clé [F11.2] [F11.3] [F11.4]", async () => {
    assert.deepEqual(await search({ q: keyword, dateFrom: day, dateTo: day }), [
      titleMatch,
      descriptionMatch,
    ]);
    assert.deepEqual(
      await search({
        q: keyword,
        location: " evry ",
        dateFrom: day,
        dateTo: day,
      }),
      [titleMatch],
    );
    assert.deepEqual(await search({ q: keyword, dateFrom: nextDay }), [
      outsideRange,
    ]);
    assert.deepEqual(await search({ q: keyword, dateTo: day }), [
      titleMatch,
      descriptionMatch,
    ]);
    assert.deepEqual(await search({ q: keyword, location: "Bordeaux" }), []);
  });

  it("rejette une date impossible, un format non prévu et des bornes inversées [F11.5]", async () => {
    for (const filters of [
      { dateFrom: "2027-02-30" },
      { dateTo: "11/12/2027" },
      { dateFrom: nextDay, dateTo: day },
    ]) {
      const res = await api(
        "GET",
        `/api/events?${new URLSearchParams(filters)}`,
      );
      assert.equal(res.status, 400, JSON.stringify(res.body));
      assert.equal(typeof res.body.error, "string");
    }
  });
});

describe("Détail d'un événement (GET /api/events/:id)", () => {
  let organizer;
  let created;
  before(async () => {
    organizer = await register("organizer");
    created = (
      await api("POST", "/api/events", {
        token: organizer.token,
        body: validEvent(),
      })
    ).body;
  });

  it("est public et renvoie toutes les informations, organisateur compris [F05.1] [F02.1]", async () => {
    const res = await api("GET", `/api/events/${created.id}`);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, created);
    assert.deepEqual(res.body.organizer, {
      id: organizer.user.id,
      name: organizer.user.name,
    });
  });

  it("renvoie aussi un événement passé", async () => {
    const pastId = await withDb(async (db) => {
      const [r] = await db.query(
        "INSERT INTO events (title, description, date, location, organizer_id) VALUES ('Passé', '', ?, 'Lyon', ?)",
        [new Date(Date.now() - 60 * 60 * 1000), organizer.user.id],
      );
      return r.insertId;
    });
    const res = await api("GET", `/api/events/${pastId}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.id, pastId);
  });

  it("renvoie 404 si l'événement n'existe pas [F05.3]", async () => {
    const res = await api("GET", "/api/events/999999999");
    assert.equal(res.status, 404);
    assert.equal(res.body.error, "Événement introuvable");
  });
});

describe("Modification d'un événement (PUT /api/events/:id)", () => {
  let owner;
  let other;
  let participant;
  let adminToken;
  before(async () => {
    owner = await register("organizer");
    other = await register("organizer");
    participant = await register("participant");
    adminToken = (await api("POST", "/api/auth/login", { body: ADMIN })).body
      .token;
  });

  const createOwned = async () =>
    (
      await api("POST", "/api/events", {
        token: owner.token,
        body: validEvent(),
      })
    ).body;

  it("permet à l'organisateur de modifier tous les champs [F02.4]", async () => {
    const event = await createOwned();
    const changes = validEvent({
      title: "Meetup modifié",
      description: "Nouvelle description",
      date: inDays(45),
      location: "Grenoble",
      price: 15.5,
      currency: "CHF",
    });
    const res = await api("PUT", `/api/events/${event.id}`, {
      token: owner.token,
      body: changes,
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.id, event.id);
    for (const key of [
      "title",
      "description",
      "date",
      "location",
      "price",
      "currency",
    ]) {
      assert.equal(res.body[key], changes[key], key);
    }
    assert.equal(
      res.body.organizerId,
      owner.user.id,
      "l'organisateur ne change pas",
    );
    assert.deepEqual(
      (await api("GET", `/api/events/${event.id}`)).body,
      res.body,
      "modification enregistrée",
    );
  });

  it("remplace tous les champs : un champ optionnel absent reprend sa valeur par défaut", async () => {
    const event = await createOwned();
    const { title, date, location } = validEvent();
    const res = await api("PUT", `/api/events/${event.id}`, {
      token: owner.token,
      body: { title, date, location },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.description, "");
    assert.equal(res.body.price, 0);
    assert.equal(res.body.currency, "EUR");
  });

  it("permet à un admin de modifier l'événement d'un autre", async () => {
    const event = await createOwned();
    const res = await api("PUT", `/api/events/${event.id}`, {
      token: adminToken,
      body: validEvent({ title: "Corrigé par admin" }),
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.title, "Corrigé par admin");
    assert.equal(res.body.organizerId, owner.user.id);
  });

  it("refuse un autre organisateur ou un participant (403), sans rien modifier [F02.3] [F08b.2]", async () => {
    const event = await createOwned();
    for (const user of [other, participant]) {
      const res = await api("PUT", `/api/events/${event.id}`, {
        token: user.token,
        body: validEvent({ title: "Piratage" }),
      });
      assert.equal(res.status, 403);
      assert.match(res.body.error, /organisateur/);
    }
    assert.equal(
      (await api("GET", `/api/events/${event.id}`)).body.title,
      event.title,
    );
  });

  it("exige un jeton (401) [F08b.1]", async () => {
    const event = await createOwned();
    assert.equal(
      (await api("PUT", `/api/events/${event.id}`, { body: validEvent() }))
        .status,
      401,
    );
  });

  it("renvoie 404 si l'événement n'existe pas", async () => {
    const res = await api("PUT", "/api/events/999999999", {
      token: owner.token,
      body: validEvent(),
    });
    assert.equal(res.status, 404);
  });

  it("applique les mêmes règles de validation qu'à la création (400) [F02.2]", async () => {
    const event = await createOwned();
    for (const body of [without('title'), validEvent({ date: inDays(-1) }), validEvent({ price: -1 }), validEvent({ currency: 'eur' }), validEvent({ title: '<b>Titre</b>' })]) {
      const res = await api('PUT', `/api/events/${event.id}`, { token: owner.token, body });
      assert.equal(res.status, 400, `attendu 400 pour ${JSON.stringify(body)}`);
    }
  });
});

describe("Suppression d'un événement (DELETE /api/events/:id)", () => {
  let owner;
  let other;
  let adminToken;
  before(async () => {
    owner = await register("organizer");
    other = await register("organizer");
    adminToken = (await api("POST", "/api/auth/login", { body: ADMIN })).body
      .token;
  });

  const createOwned = async () =>
    (
      await api("POST", "/api/events", {
        token: owner.token,
        body: validEvent(),
      })
    ).body;

  it("permet à l'organisateur de supprimer son événement [F03.3]", async () => {
    const event = await createOwned();
    const res = await api("DELETE", `/api/events/${event.id}`, {
      token: owner.token,
    });
    assert.equal(res.status, 204);
    assert.equal(res.body, null);
    assert.equal((await api("GET", `/api/events/${event.id}`)).status, 404);
    assert.ok(
      !(await api("GET", "/api/events")).body.some((e) => e.id === event.id),
    );
  });

  it("permet à un admin de supprimer l'événement d'un autre", async () => {
    const event = await createOwned();
    assert.equal(
      (await api("DELETE", `/api/events/${event.id}`, { token: adminToken }))
        .status,
      204,
    );
    assert.equal((await api("GET", `/api/events/${event.id}`)).status, 404);
  });

  it("refuse un autre organisateur (403) et conserve l'événement [F03.2] [F08b.2]", async () => {
    const event = await createOwned();
    const res = await api("DELETE", `/api/events/${event.id}`, {
      token: other.token,
    });
    assert.equal(res.status, 403);
    assert.equal((await api("GET", `/api/events/${event.id}`)).status, 200);
  });

  it("exige un jeton (401) [F08b.1]", async () => {
    const event = await createOwned();
    assert.equal((await api("DELETE", `/api/events/${event.id}`)).status, 401);
  });

  it("renvoie 404 si l'événement n'existe pas ou a déjà été supprimé", async () => {
    const event = await createOwned();
    await api("DELETE", `/api/events/${event.id}`, { token: owner.token });
    assert.equal(
      (await api("DELETE", `/api/events/${event.id}`, { token: owner.token }))
        .status,
      404,
    );
  });
});
