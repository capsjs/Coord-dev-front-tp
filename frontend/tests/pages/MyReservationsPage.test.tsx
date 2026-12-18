import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { MyReservationsPage } from "../../src/pages/MyReservationsPage";
import { ApiError } from "../../src/api/client";
import {
  getMyRegistrations,
  unregisterFromEvent,
} from "../../src/api/registrations";
import type { Event } from "../../src/types/event";

vi.mock("../../src/api/registrations", () => ({
  getMyRegistrations: vi.fn(),
  unregisterFromEvent: vi.fn(),
}));

const mockedGetMyRegistrations = vi.mocked(getMyRegistrations);
const mockedUnregisterFromEvent = vi.mocked(unregisterFromEvent);

const ONE_DAY = 24 * 60 * 60 * 1000;

function makeEvent(overrides: Partial<Event> & Pick<Event, "id" | "title" | "date">): Event {
  return {
    description: "Description de l'événement",
    location: "Montpellier",
    price: 15,
    currency: "EUR",
    capacity: 20,
    remainingSeats: 5,
    organizerId: 2,
    organizer: {
      id: 2,
      name: "Jean Dupont",
    },
    ...overrides,
  };
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/reservations"]}>
      <Routes>
        <Route path="/reservations" element={<MyReservationsPage />} />
        <Route path="/events" element={<h1>Catalogue des événements</h1>} />
        <Route path="/events/:id" element={<h1>Fiche détail événement</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("MyReservationsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedGetMyRegistrations.mockResolvedValue([]);
    mockedUnregisterFromEvent.mockResolvedValue(undefined);
  });

  it("affiche un indicateur de chargement et met à jour le titre de la page", () => {
    mockedGetMyRegistrations.mockReturnValue(new Promise(() => {}));

    renderPage();

    expect(
      screen.getByText("Chargement de vos réservations..."),
    ).toBeInTheDocument();
    expect(document.title).toBe("Mes réservations · Coord Events");
  });

  it("affiche un message dédié lorsqu'aucune réservation n'existe", async () => {
    renderPage();

    expect(
      await screen.findByText("Vous n'avez aucune réservation pour le moment."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Parcourir les événements" }),
    ).toHaveAttribute("href", "/events");
  });

  it("affiche une alerte en cas d'erreur API sans afficher le message vide", async () => {
    mockedGetMyRegistrations.mockRejectedValue(
      new Error("Impossible de charger vos réservations"),
    );

    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Impossible de charger vos réservations",
    );
    expect(
      screen.queryByText("Vous n'avez aucune réservation pour le moment."),
    ).not.toBeInTheDocument();
  });

  it("affiche d'abord les événements à venir (du plus proche au plus lointain) puis les événements passés (du plus récent au plus ancien)", async () => {
    const olderPastEvent = makeEvent({
      id: 5,
      title: "Soirée JS ancienne",
      date: new Date(Date.now() - 20 * ONE_DAY).toISOString(),
      location: "Bordeaux",
      price: 0,
    });
    const laterUpcomingEvent = makeEvent({
      id: 10,
      title: "Conférence Node.js",
      date: new Date(Date.now() + 14 * ONE_DAY).toISOString(),
      location: "Lyon",
      price: 25,
    });
    const recentPastEvent = makeEvent({
      id: 20,
      title: "Atelier CSS passé",
      date: new Date(Date.now() - 5 * ONE_DAY).toISOString(),
      location: "Paris",
      price: 0,
    });
    const soonerUpcomingEvent = makeEvent({
      id: 30,
      title: "Meetup TypeScript",
      date: new Date(Date.now() + 3 * ONE_DAY).toISOString(),
      location: "Montpellier",
      price: 10,
    });

    mockedGetMyRegistrations.mockResolvedValue([
      olderPastEvent,
      laterUpcomingEvent,
      recentPastEvent,
      soonerUpcomingEvent,
    ]);

    renderPage();

    await screen.findByText("Meetup TypeScript");

    const cards = screen.getAllByRole("article");
    expect(cards).toHaveLength(4);

    // 1er : prochain événement à venir (badge Réservé + bouton Se désinscrire)
    expect(
      within(cards[0]).getByRole("heading", {
        level: 2,
        name: "Meetup TypeScript",
      }),
    ).toBeInTheDocument();
    expect(within(cards[0]).getByText("Réservé")).toBeInTheDocument();
    expect(
      within(cards[0]).getByRole("button", { name: "Se désinscrire" }),
    ).toBeInTheDocument();

    // 2e : événement à venir plus éloigné (badge Réservé + bouton Se désinscrire)
    expect(
      within(cards[1]).getByRole("heading", {
        level: 2,
        name: "Conférence Node.js",
      }),
    ).toBeInTheDocument();
    expect(within(cards[1]).getByText("Réservé")).toBeInTheDocument();
    expect(
      within(cards[1]).getByRole("button", { name: "Se désinscrire" }),
    ).toBeInTheDocument();

    // 3e : événement passé le plus récent (badge Passé, pas de bouton Se désinscrire)
    expect(
      within(cards[2]).getByRole("heading", {
        level: 2,
        name: "Atelier CSS passé",
      }),
    ).toBeInTheDocument();
    expect(within(cards[2]).getByText("Passé")).toBeInTheDocument();
    expect(
      within(cards[2]).queryByRole("button", { name: "Se désinscrire" }),
    ).not.toBeInTheDocument();

    // 4e : événement passé le plus ancien (badge Passé, pas de bouton Se désinscrire)
    expect(
      within(cards[3]).getByRole("heading", {
        level: 2,
        name: "Soirée JS ancienne",
      }),
    ).toBeInTheDocument();
    expect(within(cards[3]).getByText("Passé")).toBeInTheDocument();
    expect(
      within(cards[3]).queryByRole("button", { name: "Se désinscrire" }),
    ).not.toBeInTheDocument();
  });

  it("ouvre la fiche détaillée de l'événement au clic sur « Voir le détail »", async () => {
    mockedGetMyRegistrations.mockResolvedValue([
      makeEvent({
        id: 7,
        title: "Atelier React",
        date: new Date(Date.now() + 4 * ONE_DAY).toISOString(),
      }),
    ]);

    renderPage();

    fireEvent.click(
      await screen.findByRole("button", { name: "Voir le détail" }),
    );

    expect(
      await screen.findByRole("heading", { name: "Fiche détail événement" }),
    ).toBeInTheDocument();
  });

  it("permet de se désinscrire d'un événement à venir et le retire de la liste", async () => {
    let resolveUnregister!: () => void;
    mockedUnregisterFromEvent.mockReturnValue(
      new Promise((resolve) => {
        resolveUnregister = resolve;
      }),
    );

    mockedGetMyRegistrations.mockResolvedValue([
      makeEvent({
        id: 12,
        title: "Atelier Accessibilité",
        date: new Date(Date.now() + 6 * ONE_DAY).toISOString(),
      }),
    ]);

    renderPage();

    const unregisterButton = await screen.findByRole("button", {
      name: "Se désinscrire",
    });
    fireEvent.click(unregisterButton);

    expect(
      screen.getByRole("button", { name: "Désinscription..." }),
    ).toBeDisabled();
    expect(mockedUnregisterFromEvent).toHaveBeenCalledWith(12);

    resolveUnregister();

    await waitFor(() => {
      expect(
        screen.queryByText("Atelier Accessibilité"),
      ).not.toBeInTheDocument();
    });
    expect(
      screen.getByText("Vous n'avez aucune réservation pour le moment."),
    ).toBeInTheDocument();
  });

  it("affiche une erreur si la désinscription échoue tout en conservant la liste des réservations", async () => {
    mockedGetMyRegistrations.mockResolvedValue([
      makeEvent({
        id: 15,
        title: "Conférence Sécurité",
        date: new Date(Date.now() + 5 * ONE_DAY).toISOString(),
      }),
    ]);
    mockedUnregisterFromEvent.mockRejectedValueOnce(
      new Error("Impossible d'annuler cette réservation"),
    );

    renderPage();

    fireEvent.click(
      await screen.findByRole("button", { name: "Se désinscrire" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Impossible d'annuler cette réservation",
    );
    expect(screen.getByText("Conférence Sécurité")).toBeInTheDocument();
  });

  it("retire la carte obsolète si l'API renvoie 404 (déjà désinscrit dans un autre onglet)", async () => {
    mockedGetMyRegistrations.mockResolvedValue([
      makeEvent({
        id: 18,
        title: "Atelier Docker",
        date: new Date(Date.now() + 5 * ONE_DAY).toISOString(),
      }),
    ]);
    mockedUnregisterFromEvent.mockRejectedValueOnce(
      new ApiError(404, "Inscription introuvable"),
    );

    renderPage();

    fireEvent.click(
      await screen.findByRole("button", { name: "Se désinscrire" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Inscription introuvable",
    );
    expect(screen.queryByText("Atelier Docker")).not.toBeInTheDocument();
  });
});
