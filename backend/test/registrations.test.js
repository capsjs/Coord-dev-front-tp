import { describe, it, before } from "node:test";
import assert from "node:assert/strict";

import { ADMIN, API, api, register, unique, withDb } from "./helpers.js";

const inDays = (days) =>
  new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

const createEvent = async (organizer, date = inDays(30)) => {
  const res = await api("POST", "/api/events", {
    token: organizer.token,
    body: { title: "Atelier Docker", date, location: "Lyon" },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body;
};

const createPastEvent = (organizer) =>
  withDb(async (db) => {
    const [r] = await db.query(
      "INSERT INTO events (title, description, date, location, organizer_id) VALUES ('Passé', '', ?, 'Lyon', ?)",
      [new Date(Date.now() - 60 * 60 * 1000), organizer.user.id],
    );
    return r.insertId;
  });

const countRegistrations = (column, id) =>
  withDb(async (db) => {
    const [[{ n }]] = await db.query(
      `SELECT COUNT(*) AS n FROM registrations WHERE ${column} = ?`,
      [id],
    );
    return Number(n);
  });

const registerTo = (eventId, token) =>
  api("POST", `/api/events/${eventId}/registrations`, { token });
const unregisterFrom = (eventId, token) =>
  api("DELETE", `/api/events/${eventId}/registrations/me`, { token });

describe("Inscription à un événement (POST /api/events/:id/registrations)", () => {
  let organizer;
  let participant;
  before(async () => {
    organizer = await register("organizer");
    participant = await register("participant");
  });

  it("inscrit le participant connecté et renvoie l'inscription datée (201) [F06.2]", async () => {
    const event = await createEvent(organizer);
    const before = Date.now() - 1000;

    const res = await registerTo(event.id, participant.token);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.deepEqual(Object.keys(res.body).sort(), [
      "createdAt",
      "eventId",
      "userId",
    ]);
    assert.equal(res.body.eventId, event.id);
    assert.equal(res.body.userId, participant.user.id);
    assert.ok(
      Date.parse(res.body.createdAt) >= before,
      "la date d'inscription est celle de la requête",
    );
    assert.equal(await countRegistrations("event_id", event.id), 1);
  });

  it("accepte plusieurs participants sur le même événement", async () => {
    const event = await createEvent(organizer);
    const other = await register("participant");
    assert.equal((await registerTo(event.id, participant.token)).status, 201);
    assert.equal((await registerTo(event.id, other.token)).status, 201);
    assert.equal(await countRegistrations("event_id", event.id), 2);
  });

  it("refuse une double inscription (409) [F06.3]", async () => {
    const event = await createEvent(organizer);
    assert.equal((await registerTo(event.id, participant.token)).status, 201);

    const res = await registerTo(event.id, participant.token);
    assert.equal(res.status, 409);
    assert.equal(res.body.error, "Vous êtes déjà inscrit à cet événement");
    assert.equal(await countRegistrations("event_id", event.id), 1);
  });

  it("refuse une double inscription envoyée en même temps (409) [F06.3]", async () => {
    const event = await createEvent(organizer);
    const statuses = (
      await Promise.all(
        [1, 2, 3].map(() => registerTo(event.id, participant.token)),
      )
    )
      .map((r) => r.status)
      .sort();
    assert.deepEqual(statuses, [201, 409, 409]);
    assert.equal(await countRegistrations("event_id", event.id), 1);
  });

  it("refuse un événement déjà passé (400) [F06.5]", async () => {
    const pastId = await createPastEvent(organizer);
    const res = await registerTo(pastId, participant.token);
    assert.equal(res.status, 400);
    assert.equal(res.body.error, "Cet événement est déjà passé");
    assert.equal(await countRegistrations("event_id", pastId), 0);
  });

  it("exige un jeton valide (401) [F06.4] [F08b.1]", async () => {
    const event = await createEvent(organizer);
    assert.equal((await registerTo(event.id)).status, 401);
    assert.equal((await registerTo(event.id, "faux.jeton.jwt")).status, 401);
    assert.equal(await countRegistrations("event_id", event.id), 0);
  });

  it("est réservée aux participants : refuse un organisateur et un admin (403) [F08b.4]", async () => {
    const event = await createEvent(organizer);
    const adminToken = (await api("POST", "/api/auth/login", { body: ADMIN }))
      .body.token;
    for (const token of [organizer.token, adminToken]) {
      const res = await registerTo(event.id, token);
      assert.equal(res.status, 403);
      assert.equal(
        res.body.error,
        "Seuls les participants peuvent s'inscrire à un événement",
      );
    }
    assert.equal(await countRegistrations("event_id", event.id), 0);
  });

  it("renvoie 404 si l'événement n'existe pas, avant de vérifier le rôle", async () => {
    for (const token of [participant.token, organizer.token]) {
      const res = await registerTo(999999999, token);
      assert.equal(res.status, 404);
      assert.equal(res.body.error, "Événement introuvable");
    }
  });

  it("refuse un identifiant invalide (400)", async () => {
    assert.equal((await registerTo("abc", participant.token)).status, 400);
  });
});

describe("Désinscription d'un événement (DELETE /api/events/:id/registrations/me)", () => {
  let organizer;
  let participant;
  before(async () => {
    organizer = await register("organizer");
    participant = await register("participant");
  });

  it("désinscrit l'utilisateur connecté (204) et supprime son inscription [F07.2]", async () => {
    const event = await createEvent(organizer);
    assert.equal((await registerTo(event.id, participant.token)).status, 201);

    const res = await unregisterFrom(event.id, participant.token);
    assert.equal(res.status, 204);
    assert.equal(res.body, null);
    assert.equal(await countRegistrations("event_id", event.id), 0);
  });

  it("libère la place : le participant peut se réinscrire [F07.3]", async () => {
    const event = await createEvent(organizer);
    assert.equal((await registerTo(event.id, participant.token)).status, 201);
    assert.equal(
      (await unregisterFrom(event.id, participant.token)).status,
      204,
    );

    const res = await registerTo(event.id, participant.token);
    assert.equal(res.status, 201);
    assert.equal(await countRegistrations("event_id", event.id), 1);
  });

  it("ne supprime que l'inscription de l'utilisateur connecté [F07.3]", async () => {
    const event = await createEvent(organizer);
    const other = await register("participant");
    assert.equal((await registerTo(event.id, participant.token)).status, 201);
    assert.equal((await registerTo(event.id, other.token)).status, 201);

    assert.equal(
      (await unregisterFrom(event.id, participant.token)).status,
      204,
    );
    assert.equal(await countRegistrations("event_id", event.id), 1);
    assert.equal((await unregisterFrom(event.id, other.token)).status, 204);
  });

  it("renvoie 404 si l'utilisateur n'était pas inscrit", async () => {
    const event = await createEvent(organizer);
    for (const token of [participant.token, organizer.token]) {
      const res = await unregisterFrom(event.id, token);
      assert.equal(res.status, 404);
      assert.equal(res.body.error, "Vous n'êtes pas inscrit à cet événement");
    }
  });

  it("renvoie 404 à la seconde désinscription", async () => {
    const event = await createEvent(organizer);
    assert.equal((await registerTo(event.id, participant.token)).status, 201);
    assert.equal(
      (await unregisterFrom(event.id, participant.token)).status,
      204,
    );

    const res = await unregisterFrom(event.id, participant.token);
    assert.equal(res.status, 404);
    assert.equal(res.body.error, "Vous n'êtes pas inscrit à cet événement");
  });

  it("renvoie 404 si l'événement n'existe pas", async () => {
    const res = await unregisterFrom(999999999, participant.token);
    assert.equal(res.status, 404);
    assert.equal(res.body.error, "Événement introuvable");
  });

  it("exige un jeton valide (401) [F08b.1]", async () => {
    const event = await createEvent(organizer);
    assert.equal((await registerTo(event.id, participant.token)).status, 201);

    assert.equal((await unregisterFrom(event.id)).status, 401);
    assert.equal(
      (await unregisterFrom(event.id, "faux.jeton.jwt")).status,
      401,
    );
    assert.equal(await countRegistrations("event_id", event.id), 1);
  });

  it("refuse un identifiant invalide (400)", async () => {
    assert.equal((await unregisterFrom("abc", participant.token)).status, 400);
  });
});

describe("Mes inscriptions (GET /api/auth/me/registrations)", () => {
  const myRegistrations = (token) =>
    api("GET", "/api/auth/me/registrations", { token });

  it("renvoie les événements auxquels je suis inscrit, au format Event, triés par date [F05.2]", async () => {
    const organizer = await register("organizer");
    const participant = await register("participant");
    const later = await createEvent(organizer, inDays(60));
    const sooner = await createEvent(organizer, inDays(10));
    const notRegistered = await createEvent(organizer, inDays(20));
    assert.equal((await registerTo(later.id, participant.token)).status, 201);
    assert.equal((await registerTo(sooner.id, participant.token)).status, 201);

    const res = await myRegistrations(participant.token);
    assert.equal(res.status, 200);
    assert.deepEqual(
      res.body.map((e) => e.id),
      [sooner.id, later.id],
    );
    assert.ok(!res.body.some((e) => e.id === notRegistered.id));
    assert.deepEqual(res.body[0], sooner);
  });

  it("inclut les événements passés", async () => {
    const organizer = await register("organizer");
    const participant = await register("participant");
    const upcoming = await createEvent(organizer);
    assert.equal(
      (await registerTo(upcoming.id, participant.token)).status,
      201,
    );
    const pastId = await createPastEvent(organizer);
    await withDb((db) =>
      db.query("INSERT INTO registrations (event_id, user_id) VALUES (?, ?)", [
        pastId,
        participant.user.id,
      ]),
    );

    const res = await myRegistrations(participant.token);
    assert.equal(res.status, 200);
    assert.deepEqual(
      res.body.map((e) => e.id),
      [pastId, upcoming.id],
    );
  });

  it("reflète l'inscription puis la désinscription [F05.2]", async () => {
    const organizer = await register("organizer");
    const participant = await register("participant");
    const event = await createEvent(organizer);

    assert.deepEqual((await myRegistrations(participant.token)).body, []);
    assert.equal((await registerTo(event.id, participant.token)).status, 201);
    assert.deepEqual(
      (await myRegistrations(participant.token)).body.map((e) => e.id),
      [event.id],
    );
    assert.equal(
      (await unregisterFrom(event.id, participant.token)).status,
      204,
    );
    assert.deepEqual((await myRegistrations(participant.token)).body, []);
  });

  it("ne renvoie que mes inscriptions, pas celles des autres participants", async () => {
    const organizer = await register("organizer");
    const me = await register("participant");
    const other = await register("participant");
    const event = await createEvent(organizer);
    assert.equal((await registerTo(event.id, other.token)).status, 201);

    assert.deepEqual((await myRegistrations(me.token)).body, []);
  });

  it("renvoie une liste vide pour un organisateur ou un admin", async () => {
    const organizer = await register("organizer");
    const adminToken = (await api("POST", "/api/auth/login", { body: ADMIN }))
      .body.token;
    for (const token of [organizer.token, adminToken]) {
      const res = await myRegistrations(token);
      assert.equal(res.status, 200);
      assert.deepEqual(res.body, []);
    }
  });

  it("exige un jeton valide (401) [F08b.1]", async () => {
    assert.equal((await myRegistrations()).status, 401);
    assert.equal((await myRegistrations("faux.jeton.jwt")).status, 401);
  });
});

describe("Liste des participants (GET /api/events/:id/registrations)", () => {
  const listRegistrations = (eventId, token) =>
    api("GET", `/api/events/${eventId}/registrations`, { token });

  let organizer;
  before(async () => {
    organizer = await register("organizer");
  });

  it("renvoie le nom et l'e-mail de chaque inscrit, le total étant la longueur de la liste [F09.1]", async () => {
    const event = await createEvent(organizer);
    const first = await register("participant");
    const second = await register("participant");
    const registration = (await registerTo(event.id, first.token)).body;
    assert.equal((await registerTo(event.id, second.token)).status, 201);

    const res = await listRegistrations(event.id, organizer.token);
    assert.equal(res.status, 200);
    assert.equal(res.body.length, 2);
    assert.deepEqual(res.body[0], {
      ...registration,
      user: { id: first.user.id, name: first.user.name, email: first.email },
    });
    assert.deepEqual(
      res.body.map((r) => r.user.id),
      [first.user.id, second.user.id],
    );
  });

  it("ne renvoie que les inscrits de cet événement et suit les désinscriptions [F09.1]", async () => {
    const event = await createEvent(organizer);
    const otherEvent = await createEvent(organizer);
    const stays = await register("participant");
    const leaves = await register("participant");
    const elsewhere = await register("participant");
    for (const p of [stays, leaves])
      assert.equal((await registerTo(event.id, p.token)).status, 201);
    assert.equal(
      (await registerTo(otherEvent.id, elsewhere.token)).status,
      201,
    );
    assert.equal((await unregisterFrom(event.id, leaves.token)).status, 204);

    const res = await listRegistrations(event.id, organizer.token);
    assert.equal(res.status, 200);
    assert.deepEqual(
      res.body.map((r) => r.user.id),
      [stays.user.id],
    );
  });

  it("renvoie une liste vide si personne n'est inscrit [F09.3]", async () => {
    const event = await createEvent(organizer);
    const res = await listRegistrations(event.id, organizer.token);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, []);
  });

  it("est accessible à un admin", async () => {
    const event = await createEvent(organizer);
    const participant = await register("participant");
    assert.equal((await registerTo(event.id, participant.token)).status, 201);
    const adminToken = (await api("POST", "/api/auth/login", { body: ADMIN }))
      .body.token;

    const res = await listRegistrations(event.id, adminToken);
    assert.equal(res.status, 200);
    assert.deepEqual(
      res.body.map((r) => r.user.id),
      [participant.user.id],
    );
  });

  it("refuse un autre organisateur et un participant, même inscrit (403) [F09.2] [F08b.4]", async () => {
    const event = await createEvent(organizer);
    const otherOrganizer = await register("organizer");
    const participant = await register("participant");
    assert.equal((await registerTo(event.id, participant.token)).status, 201);

    for (const token of [otherOrganizer.token, participant.token]) {
      const res = await listRegistrations(event.id, token);
      assert.equal(res.status, 403);
      assert.equal(
        res.body.error,
        "Seul l'organisateur de l'événement peut voir la liste des participants",
      );
    }
  });

  it("exige un jeton valide (401) [F08b.1]", async () => {
    const event = await createEvent(organizer);
    assert.equal((await listRegistrations(event.id)).status, 401);
    assert.equal(
      (await listRegistrations(event.id, "faux.jeton.jwt")).status,
      401,
    );
  });

  it("renvoie 404 si l'événement n'existe pas, avant de vérifier les droits", async () => {
    const participant = await register("participant");
    for (const token of [organizer.token, participant.token]) {
      const res = await listRegistrations(999999999, token);
      assert.equal(res.status, 404);
      assert.equal(res.body.error, "Événement introuvable");
    }
  });

  it("refuse un identifiant invalide (400)", async () => {
    assert.equal((await listRegistrations("abc", organizer.token)).status, 400);
  });
});

describe("Suppression des inscriptions en cascade", () => {
  it("supprime les inscriptions quand l'événement est supprimé [F03.4]", async () => {
    const organizer = await register("organizer");
    const participant = await register("participant");
    const event = await createEvent(organizer);
    assert.equal((await registerTo(event.id, participant.token)).status, 201);

    assert.equal(
      (
        await api("DELETE", `/api/events/${event.id}`, {
          token: organizer.token,
        })
      ).status,
      204,
    );
    assert.equal(await countRegistrations("event_id", event.id), 0);
  });

  it("supprime les inscriptions quand le compte du participant est supprimé", async () => {
    const organizer = await register("organizer");
    const participant = await register("participant");
    const event = await createEvent(organizer);
    assert.equal((await registerTo(event.id, participant.token)).status, 201);

    const res = await api("DELETE", "/api/auth/me", {
      token: participant.token,
      body: { password: participant.password },
    });
    assert.equal(res.status, 204);
    assert.equal(await countRegistrations("user_id", participant.user.id), 0);
  });

  describe("Export CSV des participants", () => {
    const exportCsv = (id, token) =>
      fetch(`${API}/api/events/${id}/registrations/export`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

    it("exporte uniquement les inscrits de l'événement et échappe les cellules [F13.1]", async () => {
      const organizer = await register("organizer");
      const event = await createEvent(organizer);
      const email = unique();
      const participant = await api("POST", "/api/auth/register", {
        body: {
          name: '=2+2, "Élodie"',
          email,
          password: "motdepasse123",
          role: "participant",
        },
      });
      assert.equal(participant.status, 201);
      assert.equal(
        (await registerTo(event.id, participant.body.token)).status,
        201,
      );

      const otherEvent = await createEvent(organizer);
      const otherParticipant = await register("participant");
      assert.equal(
        (await registerTo(otherEvent.id, otherParticipant.token)).status,
        201,
      );

      const res = await exportCsv(event.id, organizer.token);
      assert.equal(res.status, 200);
      assert.match(
        res.headers.get("content-type"),
        /^text\/csv; charset=utf-8$/i,
      );
      assert.equal(
        res.headers.get("content-disposition"),
        `attachment; filename="participants-${event.id}.csv"`,
      );
      assert.equal(res.headers.get("cache-control"), "private, no-store");
      assert.equal(
        await res.text(),
        `nom,email\r\n"'=2+2, ""Élodie""","${email}"\r\n`,
      );
    });

    it("autorise un admin et renvoie seulement les en-têtes sans inscrit [F13.2] [F13.3]", async () => {
      const event = await createEvent(await register("organizer"));
      const login = await api("POST", "/api/auth/login", { body: ADMIN });
      assert.equal(login.status, 200);

      const res = await exportCsv(event.id, login.body.token);
      assert.equal(res.status, 200);
      assert.equal(await res.text(), "nom,email\r\n");
    });

    it("protège l'export selon les mêmes droits que la liste JSON [F13.3]", async () => {
      const organizer = await register("organizer");
      const event = await createEvent(organizer);
      const otherOrganizer = await register("organizer");
      const participant = await register("participant");
      assert.equal((await registerTo(event.id, participant.token)).status, 201);

      assert.equal((await exportCsv(event.id)).status, 401);
      assert.equal(
        (await exportCsv(event.id, otherOrganizer.token)).status,
        403,
      );
      assert.equal((await exportCsv(event.id, participant.token)).status, 403);
      assert.equal((await exportCsv(999999999, organizer.token)).status, 404);
    });
  });
});
