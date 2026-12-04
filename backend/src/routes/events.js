import { Router } from "express";
import {
  createEvent,
  deleteEvent,
  getEventOr404,
  listUpcomingEvents,
  toPublicEvent,
  updateEvent,
  listCalendarEvents,
} from "../events.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { requireEventManager } from "../middleware/eventAccess.js";
import {
  assertCanRegister,
  assertCanViewRegistrations,
} from "../permissions.js";
import {
  createRegistration,
  deleteRegistration,
  listEventRegistrations,
  toPublicEventRegistration,
  toPublicRegistration,
  toEventRegistrationsCsv,
} from "../registrations.js";
import {
  parseEventFilters,
  parseEventInput,
  requireId,
  validateEventDateRange,
} from "../validation.js";

const router = Router();

// F04 — Liste publique des événements à venir, triés par date croissante.
router.get("/", async (req, res) => {
  const events = await listUpcomingEvents(parseEventFilters(req.query));
  res.json(events.map(toPublicEvent));
});

router.get("/calendar", async (req, res) => {
  const { dateFrom, dateTo } = req.query;
  validateEventDateRange(dateFrom, dateTo);
  res.json(await listCalendarEvents(dateFrom, dateTo));
});

// F05 — Fiche publique d'un événement (y compris passé).
router.get("/:id", async (req, res) => {
  res.json(toPublicEvent(await getEventOr404(requireId(req.params.id))));
});

// F01 — Créer un événement : l'utilisateur connecté en devient l'organisateur.
router.post(
  "/",
  requireAuth,
  requireRole("organizer", "admin"),
  async (req, res) => {
    const event = await createEvent(parseEventInput(req.body), req.user.id);
    res.status(201).json(toPublicEvent(event));
  },
);

// F02 — Modifier un événement : mêmes règles de validation qu'à la création.
// Réservé à l'organisateur de l'événement ou à un admin (requireEventManager : 404 puis 403).
router.put("/:id", requireAuth, requireEventManager, async (req, res) => {
  const event = await updateEvent(req.event.id, parseEventInput(req.body));
  res.json(toPublicEvent(event));
});

// F03 — Supprimer un événement. Réservé à l'organisateur de l'événement ou à un admin.
router.delete("/:id", requireAuth, requireEventManager, async (req, res) => {
  await deleteEvent(req.event.id);
  res.status(204).end();
});

router.get("/:id/registrations", requireAuth, async (req, res) => {
  const event = await getEventOr404(requireId(req.params.id));
  assertCanViewRegistrations(req.user, event);
  const registrations = await listEventRegistrations(event.id);
  res.json(registrations.map(toPublicEventRegistration));
});

router.get("/:id/registrations/export", requireAuth, async (req, res) => {
  const event = await getEventOr404(requireId(req.params.id));
  assertCanViewRegistrations(req.user, event);
  const registrations = await listEventRegistrations(event.id);

  res
    .set("Cache-Control", "private, no-store")
    .set(
      "Content-Disposition",
      `attachment; filename="participants-${event.id}.csv"`,
    )
    .type("text/csv")
    .send(toEventRegistrationsCsv(registrations));
});

router.post("/:id/registrations", requireAuth, async (req, res) => {
  const event = await getEventOr404(requireId(req.params.id));
  assertCanRegister(req.user, event);
  const registration = await createRegistration(event.id, req.user.id);
  res.status(201).json(toPublicRegistration(registration));
});

router.delete("/:id/registrations/me", requireAuth, async (req, res) => {
  const event = await getEventOr404(requireId(req.params.id));
  await deleteRegistration(event.id, req.user.id);
  res.status(204).end();
});

export default router;
