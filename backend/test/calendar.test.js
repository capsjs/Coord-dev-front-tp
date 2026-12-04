import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { api, register, withDb } from "./helpers.js";

describe("Calendrier public (GET /api/events/calendar)", () => {
  it("renvoie les événements passés de la période, bornes incluses et triés [F12.1] [F12.2]", async () => {
    const organizer = await register("organizer");
    const fixtures = [
      { title: "Dernier événement", date: "2020-04-30T23:59:59.000Z" },
      { title: "Premier événement", date: "2020-04-01T00:00:00.000Z" },
      { title: "Hors période", date: "2020-05-01T00:00:00.000Z" },
    ];
    await withDb(async (db) => {
      for (const event of fixtures) {
        const [result] = await db.query(
          "INSERT INTO events (title, description, date, location, organizer_id) VALUES (?, '', ?, ?, ?)",
          [event.title, new Date(event.date), "Lyon", organizer.user.id],
        );
        event.id = result.insertId;
      }
    });

    try {
      const res = await api(
        "GET",
        "/api/events/calendar?dateFrom=2020-04-01&dateTo=2020-04-30",
      );
      assert.equal(res.status, 200, JSON.stringify(res.body));
      const ids = fixtures.map(({ id }) => id);
      assert.deepEqual(
        res.body.filter(({ id }) => ids.includes(id)),
        [fixtures[1], fixtures[0]],
      );
    } finally {
      await withDb((db) =>
        db.query("DELETE FROM events WHERE organizer_id = ?", [
          organizer.user.id,
        ]),
      );
    }
  });

  it("renvoie un tableau vide si aucun événement ne correspond [F12.3]", async () => {
    const res = await api(
      "GET",
      "/api/events/calendar?dateFrom=1900-01-01&dateTo=1900-01-01",
    );
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, []);
  });

  it("rejette une borne absente, invalide ou inversée [F12.4]", async () => {
    for (const query of [
      "dateFrom=2020-04-01",
      "dateFrom=2020-04-01&dateTo=2020-04-31",
      "dateFrom=2020-05-01&dateTo=2020-04-30",
    ]) {
      const res = await api("GET", `/api/events/calendar?${query}`);
      assert.equal(res.status, 400, JSON.stringify(res.body));
    }
  });
});
