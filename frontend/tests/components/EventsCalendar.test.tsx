import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { EventsCalendar } from "../../src/components/EventsCalendar";
import { getCalendarEvents } from "../../src/api/events";
import type { CalendarEvent } from "../../src/types/calendarEvent";

vi.mock("../../src/api/events", () => ({
  getCalendarEvents: vi.fn(),
}));

const mockedGetCalendarEvents = vi.mocked(getCalendarEvents);

function expectedUtcRange(year: number, monthIndex: number): [string, string] {
  const pad = (n: number) => String(n).padStart(2, "0");
  const toUtc = (d: Date) =>
    `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  return [
    toUtc(new Date(year, monthIndex, 1, 0, 0, 0, 0)),
    toUtc(new Date(year, monthIndex, lastDay, 23, 59, 59, 999)),
  ];
}

const mockDecemberEvents: CalendarEvent[] = [
  {
    id: 1,
    title: "Atelier TypeScript",
    date: new Date(2026, 11, 1, 0, 30).toISOString(),
  },
  {
    id: 2,
    title: "Conférence React",
    date: "2026-12-15T17:00:00.000Z",
  },
];

function renderCalendar(
  initialMonth = new Date(2026, 11, 1),
  registeredEventIds?: ReadonlySet<number>,
) {
  return render(
    <MemoryRouter initialEntries={["/events"]}>
      <Routes>
        <Route
          path="/events"
          element={
            <EventsCalendar
              initialMonth={initialMonth}
              registeredEventIds={registeredEventIds}
            />
          }
        />
        <Route
          path="/events/:id"
          element={<h1>Fiche événement détaillée</h1>}
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Calendrier mensuel des événements (F12)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedGetCalendarEvents.mockResolvedValue(mockDecemberEvents);
  });

  it("affiche un état de chargement initial", () => {
    mockedGetCalendarEvents.mockReturnValue(new Promise(() => {}));

    renderCalendar();

    expect(
      screen.getByText("Chargement du calendrier..."),
    ).toBeInTheDocument();
  });

  it("[F12.1] [F12.2] charge le mois affiché et place chaque événement à sa date avec son titre et son heure", async () => {
    const { container } = renderCalendar();

    expect(
      await screen.findByRole("heading", { level: 2, name: "Décembre 2026" }),
    ).toBeInTheDocument();

    expect(mockedGetCalendarEvents).toHaveBeenCalledWith(
      ...expectedUtcRange(2026, 11),
    );

    const link = await screen.findByRole("link", { name: /Conférence React/ });
    expect(link).toHaveAttribute("href", "/events/2");

    // Y compris un événement à 00h30 locale le 1er du mois (veille en UTC hors fuseau UTC)
    const december1Cell = container.querySelector(
      'td[data-date="2026-12-01"]',
    );
    expect(december1Cell).not.toBeNull();
    expect(
      within(december1Cell as HTMLElement).getByText("Atelier TypeScript"),
    ).toBeInTheDocument();

    const december15Cell = container.querySelector(
      'td[data-date="2026-12-15"]',
    );
    expect(december15Cell).not.toBeNull();
    expect(
      within(december15Cell as HTMLElement).getByText("Conférence React"),
    ).toBeInTheDocument();
  });

  it("[F12.3] affiche un message dédié lorsqu'aucun événement n'est prévu sur le mois", async () => {
    mockedGetCalendarEvents.mockResolvedValue([]);

    renderCalendar();

    expect(
      await screen.findByText("Aucun événement prévu ce mois-ci."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("table", { name: "Calendrier de Décembre 2026" }),
    ).toBeInTheDocument();
  });

  it("[F12.5] permet de naviguer vers le mois précédent et le mois suivant", async () => {
    mockedGetCalendarEvents
      .mockResolvedValueOnce(mockDecemberEvents)
      .mockResolvedValueOnce([
        {
          id: 10,
          title: "Rétrospective Novembre",
          date: "2026-11-12T14:00:00.000Z",
        },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: 11,
          title: "Kickoff Janvier",
          date: "2027-01-08T10:00:00.000Z",
        },
      ]);

    renderCalendar();
    await screen.findByText("Conférence React");

    fireEvent.click(screen.getByRole("button", { name: "Mois précédent" }));

    expect(
      await screen.findByRole("heading", { level: 2, name: "Novembre 2026" }),
    ).toBeInTheDocument();
    expect(mockedGetCalendarEvents).toHaveBeenLastCalledWith(
      ...expectedUtcRange(2026, 10),
    );
    expect(
      await screen.findByText("Rétrospective Novembre"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Mois suivant" }));
    await waitFor(() => {
      expect(mockedGetCalendarEvents).toHaveBeenLastCalledWith(
        ...expectedUtcRange(2026, 11),
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "Mois suivant" }));

    expect(
      await screen.findByRole("heading", { level: 2, name: "Janvier 2027" }),
    ).toBeInTheDocument();
    expect(mockedGetCalendarEvents).toHaveBeenLastCalledWith(
      ...expectedUtcRange(2027, 0),
    );
    expect(await screen.findByText("Kickoff Janvier")).toBeInTheDocument();
  });

  it("[F12.6] ouvre la fiche détaillée au clic sur un événement du calendrier", async () => {
    renderCalendar();

    const eventLink = await screen.findByRole("link", {
      name: /Conférence React/,
    });
    fireEvent.click(eventLink);

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Fiche événement détaillée",
      }),
    ).toBeInTheDocument();
  });

  it("masque les anciens événements si le chargement du mois suivant échoue", async () => {
    mockedGetCalendarEvents
      .mockResolvedValueOnce(mockDecemberEvents)
      .mockRejectedValueOnce(new Error("Erreur serveur calendrier"));

    renderCalendar();
    await screen.findByText("Conférence React");

    fireEvent.click(screen.getByRole("button", { name: "Mois suivant" }));

    expect(
      await screen.findByText("Erreur serveur calendrier"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Conférence React")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Aucun événement prévu ce mois-ci."),
    ).not.toBeInTheDocument();
  });

  it("gère les années bissextiles, l'alignement lundi-dimanche et plusieurs événements le même jour", async () => {
    mockedGetCalendarEvents.mockResolvedValue([
      {
        id: 20,
        title: "Café matinal",
        date: "2024-02-29T08:00:00.000Z",
      },
      {
        id: 21,
        title: "Meetup du soir",
        date: "2024-02-29T18:30:00.000Z",
      },
    ]);

    const { container } = renderCalendar(new Date(2024, 1, 1));

    expect(
      await screen.findByRole("heading", { level: 2, name: "Février 2024" }),
    ).toBeInTheDocument();
    expect(mockedGetCalendarEvents).toHaveBeenCalledWith(
      ...expectedUtcRange(2024, 1),
    );

    // Le 1er février 2024 est un jeudi : 3 cases vides (Lun, Mar, Mer) en début de première semaine
    const firstRowCells = container.querySelectorAll(
      "tbody tr:first-child td",
    );
    expect(firstRowCells[0]).toHaveAttribute("aria-label", "Jour hors du mois");
    expect(firstRowCells[1]).toHaveAttribute("aria-label", "Jour hors du mois");
    expect(firstRowCells[2]).toHaveAttribute("aria-label", "Jour hors du mois");
    expect(firstRowCells[3]).toHaveAttribute("data-date", "2024-02-01");

    const feb29Cell = container.querySelector('td[data-date="2024-02-29"]');
    expect(feb29Cell).not.toBeNull();
    const links = within(feb29Cell as HTMLElement).getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveTextContent("Café matinal");
    expect(links[1]).toHaveTextContent("Meetup du soir");
  });

  it("affiche le tag « Réservé » uniquement sur les événements auxquels le participant est inscrit", async () => {
    renderCalendar(new Date(2026, 11, 1), new Set([2]));

    const reservedLink = await screen.findByRole("link", {
      name: /Conférence React/,
    });
    const unreservedLink = screen.getByRole("link", {
      name: /Atelier TypeScript/,
    });

    expect(within(reservedLink).getByText("Réservé")).toBeInTheDocument();
    expect(reservedLink).toHaveClass("calendar-event-link-reserved");
    expect(
      within(unreservedLink).queryByText("Réservé"),
    ).not.toBeInTheDocument();
    expect(unreservedLink).not.toHaveClass("calendar-event-link-reserved");
  });
});
