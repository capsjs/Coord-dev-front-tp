import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";

import { EventDetailPage } from "../../src/pages/EventDetailPage";
import { getEventById, deleteEvent } from "../../src/api/events";
import {
  getEventRegistrations,
  getMyRegistrations,
  registerToEvent,
} from "../../src/api/registrations";
import { useAuth } from "../../src/auth/useAuth";
import type { Event } from "../../src/types/event";
import type { User } from "../../src/types/user";

// Simulation des appels API
vi.mock("../../src/api/events", () => ({
  getEventById: vi.fn(),
  deleteEvent: vi.fn(),
}));

vi.mock("../../src/api/registrations", () => ({
  getEventRegistrations: vi.fn(),
  exportEventRegistrationsCsv: vi.fn(),
  getMyRegistrations: vi.fn(),
  registerToEvent: vi.fn(),
  unregisterFromEvent: vi.fn(),
}));

// Simulation du système d'authentification
vi.mock("../../src/auth/useAuth", () => ({
  useAuth: vi.fn(),
}));

const mockedGetEventById = vi.mocked(getEventById);
const mockedDeleteEvent = vi.mocked(deleteEvent);
const mockedUseAuth = vi.mocked(useAuth);
const mockedGetEventRegistrations = vi.mocked(getEventRegistrations);
const mockedGetMyRegistrations = vi.mocked(getMyRegistrations);
const mockedRegisterToEvent = vi.mocked(registerToEvent);

const ONE_DAY = 24 * 60 * 60 * 1000;

const mockEvent: Event = {
  id: 1,
  title: "Conférence React",
  description: "Découverte de React",
  date: new Date(Date.now() + 7 * ONE_DAY).toISOString(),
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

const organizer: User = {
  id: 2,
  name: "Jean Dupont",
  email: "jean@example.com",
  role: "organizer",
  createdAt: "2026-11-01T10:00:00.000Z",
  updatedAt: "2026-11-01T10:00:00.000Z",
};

// Simuler une session utilisateur
function mockUser(user: User | null) {
  mockedUseAuth.mockReturnValue({
    user,
    loading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
  });
}

// Simuler l'organisateur propriétaire
function mockOrganizer() {
  mockUser(organizer);
}

// Afficher le composant dans un routeur de test
function renderPage(path = "/events/1") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/events/:id" element={<EventDetailPage />} />
        <Route path="/events" element={<p>Liste des événements</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("EventDetailPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // Par défaut : visiteur non connecté
    mockUser(null);

    mockedGetEventById.mockResolvedValue(mockEvent);
    mockedDeleteEvent.mockResolvedValue(undefined);
    mockedGetEventRegistrations.mockResolvedValue([]);
    mockedGetMyRegistrations.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("affiche un indicateur de chargement", () => {
    mockedGetEventById.mockReturnValue(new Promise(() => {}));

    renderPage();

    expect(
      screen.getByText("Chargement de l'événement..."),
    ).toBeInTheDocument();
  });

  it("[F05.1] affiche les informations de l'événement", async () => {
    renderPage();

    expect(
      await screen.findByRole("heading", {
        name: "Conférence React",
      }),
    ).toBeInTheDocument();

    expect(screen.getByText("Découverte de React")).toBeInTheDocument();

    expect(screen.getByText("Montpellier")).toBeInTheDocument();

    expect(screen.getByText("Jean Dupont")).toBeInTheDocument();

    expect(screen.getByText("15,00 €")).toBeInTheDocument();

    expect(mockedGetEventById).toHaveBeenCalledWith(1);
  });

  it("affiche le titre de l'événement dans l'onglet du navigateur", async () => {
    renderPage();

    await screen.findByRole("heading", { name: "Conférence React" });

    expect(document.title).toBe("Conférence React · Coord Events");
  });

  it("[F05.3] affiche le message d'erreur 404 de l'API", async () => {
    mockedGetEventById.mockRejectedValue(new Error("Événement introuvable"));

    renderPage("/events/999");

    expect(
      await screen.findByText("Événement introuvable"),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("link", {
        name: "Retour aux événements",
      }),
    ).toHaveAttribute("href", "/events");
  });

  it("refuse un identifiant invalide", async () => {
    renderPage("/events/abc");

    expect(
      await screen.findByText("Identifiant invalide."),
    ).toBeInTheDocument();

    expect(mockedGetEventById).not.toHaveBeenCalled();
  });

  it("[F02.3] masque les actions Modifier et Supprimer pour un visiteur", async () => {
    renderPage();

    await screen.findByText("Conférence React");

    expect(
      screen.queryByRole("link", { name: "Modifier" }),
    ).not.toBeInTheDocument();

    expect(
      screen.queryByRole("button", { name: "Supprimer" }),
    ).not.toBeInTheDocument();

    expect(mockedDeleteEvent).not.toHaveBeenCalled();
  });

  it("[F03.1] annule la suppression si l'utilisateur refuse", async () => {
    mockOrganizer();

    const confirmMock = vi.spyOn(window, "confirm").mockReturnValue(false);

    renderPage();

    await screen.findByText("Conférence React");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Supprimer",
      }),
    );

    expect(confirmMock).toHaveBeenCalledOnce();
    expect(mockedDeleteEvent).not.toHaveBeenCalled();
  });

  it("supprime l'événement et redirige vers la liste", async () => {
    mockOrganizer();

    vi.spyOn(window, "confirm").mockReturnValue(true);

    renderPage();

    await screen.findByText("Conférence React");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Supprimer",
      }),
    );

    await waitFor(() => {
      expect(mockedDeleteEvent).toHaveBeenCalledWith(1);
    });

    expect(await screen.findByText("Liste des événements")).toBeInTheDocument();
  });

  it("affiche une erreur si la suppression échoue", async () => {
    mockOrganizer();

    vi.spyOn(window, "confirm").mockReturnValue(true);

    mockedDeleteEvent.mockRejectedValue(new Error("Suppression non autorisée"));

    renderPage();

    await screen.findByText("Conférence React");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Supprimer",
      }),
    );

    expect(
      await screen.findByText("Suppression non autorisée"),
    ).toBeInTheDocument();

    expect(mockedDeleteEvent).toHaveBeenCalledWith(1);

    expect(screen.queryByText("Liste des événements")).not.toBeInTheDocument();
  });

  it("[F02.3] masque les actions pour un participant connecté", async () => {
    mockUser({
      ...organizer,
      id: 3,
      role: "participant",
    });

    renderPage();

    await screen.findByRole("heading", {
      name: "Conférence React",
    });

    expect(
      screen.queryByRole("link", { name: "Modifier" }),
    ).not.toBeInTheDocument();

    expect(
      screen.queryByRole("button", { name: "Supprimer" }),
    ).not.toBeInTheDocument();
  });

  it("[F02.3] [F08b.2] masque les actions pour un organisateur non propriétaire", async () => {
    mockUser({
      ...organizer,
      id: 99,
      role: "organizer",
    });

    renderPage();

    await screen.findByRole("heading", {
      name: "Conférence React",
    });

    expect(
      screen.queryByRole("link", { name: "Modifier" }),
    ).not.toBeInTheDocument();

    expect(
      screen.queryByRole("button", { name: "Supprimer" }),
    ).not.toBeInTheDocument();
  });

  it("[F02.3] autorise les actions pour l'organisateur propriétaire", async () => {
    mockOrganizer();

    renderPage();

    await screen.findByRole("heading", {
      name: "Conférence React",
    });

    expect(screen.getByRole("link", { name: "Modifier" })).toHaveAttribute(
      "href",
      "/events/1/edit",
    );

    expect(
      screen.getByRole("button", { name: "Supprimer" }),
    ).toBeInTheDocument();
  });

  it("[F02.3] autorise les actions pour un administrateur", async () => {
    mockUser({
      ...organizer,
      id: 99,
      role: "admin",
    });

    renderPage();

    await screen.findByRole("heading", {
      name: "Conférence React",
    });

    expect(screen.getByRole("link", { name: "Modifier" })).toHaveAttribute(
      "href",
      "/events/1/edit",
    );

    expect(
      screen.getByRole("button", { name: "Supprimer" }),
    ).toBeInTheDocument();
  });

  it("[F09.2] affiche la liste des participants à l'organisateur propriétaire", async () => {
    mockOrganizer();

    renderPage();

    expect(
      await screen.findByRole("heading", { name: "Participants" }),
    ).toBeInTheDocument();
    expect(mockedGetEventRegistrations).toHaveBeenCalledWith(1);
  });

  it("[F09.2] affiche la liste des participants à un administrateur", async () => {
    mockUser({ ...organizer, id: 99, role: "admin" });

    renderPage();

    expect(
      await screen.findByRole("heading", { name: "Participants" }),
    ).toBeInTheDocument();
  });

  it("[F09.2] masque la liste des participants aux autres utilisateurs", async () => {
    const others: (User | null)[] = [
      null,
      { ...organizer, id: 3, role: "participant" },
      { ...organizer, id: 99, role: "organizer" },
    ];

    for (const user of others) {
      mockUser(user);
      const { unmount } = renderPage();

      await screen.findByRole("heading", { name: "Conférence React" });
      expect(
        screen.queryByRole("heading", { name: "Participants" }),
      ).not.toBeInTheDocument();

      unmount();
    }

    expect(mockedGetEventRegistrations).not.toHaveBeenCalled();
  });

  it("[F13.3] affiche le bouton « Exporter en CSV » à l'organisateur propriétaire et à un administrateur", async () => {
    const managers: User[] = [
      organizer,
      { ...organizer, id: 99, role: "admin" },
    ];

    for (const manager of managers) {
      mockUser(manager);
      const { unmount } = renderPage();

      expect(
        await screen.findByRole("button", { name: "Exporter en CSV" }),
      ).toBeInTheDocument();

      unmount();
    }
  });

  it("[F13.3] masque le bouton « Exporter en CSV » aux autres utilisateurs", async () => {
    const others: (User | null)[] = [
      null,
      { ...organizer, id: 3, role: "participant" },
      { ...organizer, id: 99, role: "organizer" },
    ];

    for (const user of others) {
      mockUser(user);
      const { unmount } = renderPage();

      await screen.findByRole("heading", { name: "Conférence React" });
      expect(
        screen.queryByRole("button", { name: "Exporter en CSV" }),
      ).not.toBeInTheDocument();

      unmount();
    }
  });

  it("[F10.2] affiche Sans limite si aucune capacité n'est fixée", async () => {
    renderPage();

    expect(await screen.findByText("Sans limite")).toBeInTheDocument();
  });

  it("[F10.2] affiche le nombre de places restantes", async () => {
    mockedGetEventById.mockResolvedValue({
      ...mockEvent,
      capacity: 10,
      remainingSeats: 2,
    });

    renderPage();

    expect(
      await screen.findByText("2 places restantes sur 10"),
    ).toBeInTheDocument();
  });

  it("[F10.2] accorde au singulier une seule place restante", async () => {
    mockedGetEventById.mockResolvedValue({
      ...mockEvent,
      capacity: 10,
      remainingSeats: 1,
    });

    renderPage();

    expect(
      await screen.findByText("1 place restante sur 10"),
    ).toBeInTheDocument();
  });

  it("[F10.3] affiche Complet quand il ne reste aucune place", async () => {
    mockedGetEventById.mockResolvedValue({
      ...mockEvent,
      capacity: 10,
      remainingSeats: 0,
    });

    renderPage();

    expect(await screen.findByText("Complet (10 places)")).toBeInTheDocument();
  });

  it("accorde au singulier un événement complet d'une seule place", async () => {
    mockedGetEventById.mockResolvedValue({
      ...mockEvent,
      capacity: 1,
      remainingSeats: 0,
    });

    renderPage();

    expect(await screen.findByText("Complet (1 place)")).toBeInTheDocument();
  });

  it("[F10.2] met à jour les places restantes après une inscription", async () => {
    mockUser({ ...organizer, id: 3, role: "participant" });
    mockedGetEventById
      .mockResolvedValueOnce({ ...mockEvent, capacity: 10, remainingSeats: 1 })
      .mockResolvedValueOnce({ ...mockEvent, capacity: 10, remainingSeats: 0 });
    mockedRegisterToEvent.mockResolvedValue({
      eventId: 1,
      userId: 3,
      createdAt: "2026-11-25T10:00:00.000Z",
    });

    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "S'inscrire" }));

    expect(await screen.findByText("Complet (10 places)")).toBeInTheDocument();
    expect(mockedGetEventById).toHaveBeenCalledTimes(2);
  });
});
