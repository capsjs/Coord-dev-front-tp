import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { EventsPage } from "../../src/pages/EventsPage";
import { getEvents, getCalendarEvents, deleteEvent } from "../../src/api/events";
import { getMyRegistrations } from "../../src/api/registrations";
import { useAuth } from "../../src/auth/useAuth";
import type { Event } from "../../src/types/event";

vi.mock("../../src/api/events", () => ({
  getEvents: vi.fn(),
  getCalendarEvents: vi.fn(),
  deleteEvent: vi.fn(),
}));

vi.mock("../../src/api/registrations", () => ({
  getMyRegistrations: vi.fn(),
}));

vi.mock("../../src/auth/useAuth", () => ({
  useAuth: vi.fn(),
}));

const mockedGetEvents = vi.mocked(getEvents);
const mockedGetCalendarEvents = vi.mocked(getCalendarEvents);
const mockedDeleteEvent = vi.mocked(deleteEvent);
const mockedGetMyRegistrations = vi.mocked(getMyRegistrations);
const mockedUseAuth = vi.mocked(useAuth);

const mockEvent: Event = {
  id: 1,
  title: "Conférence React",
  description: "Découverte de React",
  date: "2026-12-15T17:00:00.000Z",
  location: "Montpellier",
  price: 15,
  currency: "EUR",
  capacity: null,
  remainingSeats: null,
  organizerId: 2,
  organizer: {
    id: 2,
    name: "Jean Dupont",
  },
};

function renderPage() {
  return render(
    <MemoryRouter>
      <EventsPage />
    </MemoryRouter>,
  );
}

describe("EventsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // Par défaut, le visiteur n'est pas connecté.
    mockedUseAuth.mockReturnValue({
      user: null,
      loading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    });

    mockedGetEvents.mockResolvedValue([]);
  });

  it("affiche un chargement initial", () => {
    mockedGetEvents.mockReturnValue(new Promise(() => {}));

    renderPage();

    expect(
      screen.getByText("Chargement des événements..."),
    ).toBeInTheDocument();
  });

  it("[F04.3] affiche un message si aucun événement n'existe", async () => {
    renderPage();

    expect(
      await screen.findByText("Aucun événement pour le moment."),
    ).toBeInTheDocument();
  });

  it("[F04.2] affiche les informations des événements", async () => {
    mockedGetEvents.mockResolvedValue([mockEvent]);

    renderPage();

    expect(await screen.findByText("Conférence React")).toBeInTheDocument();

    expect(screen.getByText("Montpellier")).toBeInTheDocument();
    expect(screen.getByText("Jean Dupont")).toBeInTheDocument();
    expect(screen.getByText("15,00 €")).toBeInTheDocument();
  });

  it("affiche le message d'erreur renvoyé par l'API", async () => {
    mockedGetEvents.mockRejectedValue(
      new Error("Impossible de récupérer les événements"),
    );

    renderPage();

    expect(
      await screen.findByText("Impossible de récupérer les événements"),
    ).toBeInTheDocument();
  });

  it("masque la création pour un visiteur non connecté", async () => {
    renderPage();

    await screen.findByText("Aucun événement pour le moment.");

    expect(
      screen.queryByRole("link", { name: "Créer un événement" }),
    ).not.toBeInTheDocument();
  });

  it("permet à un organisateur de voir le bouton de création", async () => {
    mockedUseAuth.mockReturnValue({
      user: {
        id: 2,
        name: "Jean Dupont",
        email: "jean@example.com",
        role: "organizer",
        createdAt: "2026-11-01T10:00:00.000Z",
        updatedAt: "2026-11-01T10:00:00.000Z",
      },
      loading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    });

    renderPage();

    expect(
      await screen.findByRole("link", { name: "Créer un événement" }),
    ).toHaveAttribute("href", "/events/new");
  });
});

describe("Suppression d'un événement", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockedUseAuth.mockReturnValue({
      user: {
        id: 2,
        name: "Jean Dupont",
        email: "jean@example.com",
        role: "organizer",
        createdAt: "2026-11-01T10:00:00.000Z",
        updatedAt: "2026-11-01T10:00:00.000Z",
      },
      loading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    });

    mockedGetEvents.mockResolvedValue([mockEvent]);
  });

  it("[F03.1] supprime l'événement après confirmation", async () => {
    const confirmMock = vi.spyOn(window, "confirm").mockReturnValue(true);
    mockedDeleteEvent.mockResolvedValue(undefined);

    try {
      renderPage();

      await screen.findByText("Conférence React");

      fireEvent.click(screen.getByRole("button", { name: "Supprimer" }));

      await waitFor(() => {
        expect(mockedDeleteEvent).toHaveBeenCalledWith(1);
      });

      await waitFor(() => {
        expect(screen.queryByText("Conférence React")).not.toBeInTheDocument();
      });
    } finally {
      confirmMock.mockRestore();
    }
  });
});

describe("Recherche et filtres des événements (F11)", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockedUseAuth.mockReturnValue({
      user: null,
      loading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    });

    mockedGetEvents.mockResolvedValue([mockEvent]);
  });

  it("[F11.1] filtre les événements par mot-clé", async () => {
    renderPage();
    await screen.findByText("Conférence React");

    fireEvent.change(screen.getByLabelText("Mot-clé"), {
      target: { value: "React" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Filtrer" }));

    await waitFor(() => {
      expect(mockedGetEvents).toHaveBeenLastCalledWith({
        q: "React",
        location: "",
        dateFrom: "",
        dateTo: "",
      });
    });
  });

  it("[F11.2] [F11.3] [F11.4] combine les filtres mot-clé, lieu et plage de dates", async () => {
    renderPage();
    await screen.findByText("Conférence React");

    fireEvent.change(screen.getByLabelText("Mot-clé"), {
      target: { value: "Conférence" },
    });
    fireEvent.change(screen.getByLabelText("Lieu"), {
      target: { value: "Montpellier" },
    });
    fireEvent.change(screen.getByLabelText("À partir du"), {
      target: { value: "2026-12-01" },
    });
    fireEvent.change(screen.getByLabelText("Jusqu'au"), {
      target: { value: "2026-12-31" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Filtrer" }));

    await waitFor(() => {
      expect(mockedGetEvents).toHaveBeenLastCalledWith({
        q: "Conférence",
        location: "Montpellier",
        dateFrom: "2026-12-01",
        dateTo: "2026-12-31",
      });
    });
  });

  it("réinitialise les filtres et recharge tous les événements", async () => {
    renderPage();
    await screen.findByText("Conférence React");

    const resetButton = screen.getByRole("button", { name: "Réinitialiser" });
    expect(resetButton).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Lieu"), {
      target: { value: "Lyon" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Filtrer" }));

    await waitFor(() => {
      expect(mockedGetEvents).toHaveBeenLastCalledWith({
        q: "",
        location: "Lyon",
        dateFrom: "",
        dateTo: "",
      });
    });

    expect(resetButton).toBeEnabled();
    fireEvent.click(resetButton);

    await waitFor(() => {
      expect(mockedGetEvents).toHaveBeenCalledTimes(3);
      expect(mockedGetEvents).toHaveBeenLastCalledWith();
    });

    expect(screen.getByLabelText("Lieu")).toHaveValue("");
    expect(resetButton).toBeDisabled();
  });

  it("[F11.4] affiche un message dédié quand aucun événement ne correspond aux filtres", async () => {
    mockedGetEvents
      .mockResolvedValueOnce([mockEvent])
      .mockResolvedValueOnce([]);

    renderPage();
    await screen.findByText("Conférence React");

    fireEvent.change(screen.getByLabelText("Mot-clé"), {
      target: { value: "Inexistant" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Filtrer" }));

    expect(
      await screen.findByText(
        "Aucun événement ne correspond à cette recherche.",
      ),
    ).toBeInTheDocument();
  });

  it("masque les anciens résultats si une recherche filtrée échoue après un premier chargement réussi", async () => {
    mockedGetEvents
      .mockResolvedValueOnce([mockEvent])
      .mockRejectedValueOnce(new Error("Erreur lors du filtrage"));

    renderPage();
    await screen.findByText("Conférence React");

    fireEvent.change(screen.getByLabelText("Mot-clé"), {
      target: { value: "React" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Filtrer" }));

    expect(
      await screen.findByText("Erreur lors du filtrage"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Conférence React")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Aucun événement ne correspond à cette recherche."),
    ).not.toBeInTheDocument();
  });

  it("[F11.5] refuse une plage de dates incohérente sans appeler l'API", async () => {
    renderPage();
    await screen.findByText("Conférence React");

    fireEvent.change(screen.getByLabelText("À partir du"), {
      target: { value: "2026-12-20" },
    });
    fireEvent.change(screen.getByLabelText("Jusqu'au"), {
      target: { value: "2026-12-10" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Filtrer" }));

    expect(
      screen.getByText(
        "La date « À partir du » ne peut pas être postérieure à la date « Jusqu'au ».",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("Conférence React")).not.toBeInTheDocument();
    expect(mockedGetEvents).toHaveBeenCalledTimes(1);
  });
});

describe("Basculeur Liste / Calendrier (F12)", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockedUseAuth.mockReturnValue({
      user: null,
      loading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    });

    mockedGetEvents.mockResolvedValue([mockEvent]);
    mockedGetCalendarEvents.mockResolvedValue([
      {
        id: 1,
        title: "Événement du calendrier",
        date: new Date().toISOString(),
      },
    ]);
  });

  it("bascule entre la vue Liste et la vue Calendrier dans la page Événements", async () => {
    renderPage();
    await screen.findByText("Conférence React");

    const listButton = screen.getByRole("button", { name: "Liste" });
    const calendarButton = screen.getByRole("button", { name: "Calendrier" });

    expect(listButton).toHaveAttribute("aria-pressed", "true");
    expect(calendarButton).toHaveAttribute("aria-pressed", "false");
    expect(mockedGetCalendarEvents).not.toHaveBeenCalled();

    fireEvent.click(calendarButton);

    expect(calendarButton).toHaveAttribute("aria-pressed", "true");
    expect(listButton).toHaveAttribute("aria-pressed", "false");
    expect(
      await screen.findByText("Événement du calendrier"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("form", {
        name: "Rechercher et filtrer les événements",
      }),
    ).not.toBeInTheDocument();

    fireEvent.click(listButton);

    expect(listButton).toHaveAttribute("aria-pressed", "true");
    expect(await screen.findByText("Conférence React")).toBeInTheDocument();
  });
});

describe("Tag « Réservé » sur la vue Liste et la vue Calendrier", () => {
  const secondEvent: Event = {
    ...mockEvent,
    id: 2,
    title: "Atelier Node.js",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockedGetEvents.mockResolvedValue([mockEvent, secondEvent]);
    mockedGetMyRegistrations.mockResolvedValue([mockEvent]);
    mockedGetCalendarEvents.mockResolvedValue([
      {
        id: 1,
        title: "Conférence React",
        date: new Date().toISOString(),
      },
      {
        id: 2,
        title: "Atelier Node.js",
        date: new Date().toISOString(),
      },
    ]);
  });

  it("affiche le tag « Réservé » sur les événements inscrits du participant en vue Liste et en vue Calendrier", async () => {
    mockedUseAuth.mockReturnValue({
      user: {
        id: 3,
        name: "Paula Participante",
        email: "paula@example.com",
        role: "participant",
        createdAt: "2026-11-01T10:00:00.000Z",
        updatedAt: "2026-11-01T10:00:00.000Z",
      },
      loading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    });

    renderPage();

    await screen.findByText("Conférence React");
    await waitFor(() => {
      expect(mockedGetMyRegistrations).toHaveBeenCalledTimes(1);
    });

    const cards = screen.getAllByRole("article");
    expect(await within(cards[0]).findByText("Réservé")).toBeInTheDocument();
    expect(within(cards[1]).queryByText("Réservé")).not.toBeInTheDocument();

    // Basculer sur la vue Calendrier : le tag « Réservé » est conservé sans nouvel appel à getMyRegistrations
    fireEvent.click(screen.getByRole("button", { name: "Calendrier" }));

    const reservedCalendarLink = await screen.findByRole("link", {
      name: /Conférence React/,
    });
    const unreservedCalendarLink = screen.getByRole("link", {
      name: /Atelier Node.js/,
    });

    expect(within(reservedCalendarLink).getByText("Réservé")).toBeInTheDocument();
    expect(
      within(unreservedCalendarLink).queryByText("Réservé"),
    ).not.toBeInTheDocument();
    expect(mockedGetMyRegistrations).toHaveBeenCalledTimes(1);
  });

  it("n'appelle pas getMyRegistrations et n'affiche aucun tag « Réservé » pour un visiteur ou un organisateur", async () => {
    mockedUseAuth.mockReturnValue({
      user: null,
      loading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    });

    renderPage();

    await screen.findByText("Conférence React");

    expect(mockedGetMyRegistrations).not.toHaveBeenCalled();
    expect(screen.queryByText("Réservé")).not.toBeInTheDocument();
  });

  it("affiche normalement la liste même si la récupération des réservations échoue", async () => {
    mockedUseAuth.mockReturnValue({
      user: {
        id: 3,
        name: "Paula Participante",
        email: "paula@example.com",
        role: "participant",
        createdAt: "2026-11-01T10:00:00.000Z",
        updatedAt: "2026-11-01T10:00:00.000Z",
      },
      loading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    });
    mockedGetMyRegistrations.mockRejectedValueOnce(new Error("Erreur réseau"));

    renderPage();

    expect(await screen.findByText("Conférence React")).toBeInTheDocument();
    expect(screen.queryByText("Réservé")).not.toBeInTheDocument();
  });
});
