import type { Meta, StoryObj } from "@storybook/react-vite";
import { MemoryRouter } from "react-router";
import { EventsCalendar } from "./EventsCalendar";
import type { CalendarEvent } from "../types/calendarEvent";

const SAMPLE_EVENTS: CalendarEvent[] = [
  {
    id: 1,
    title: "Atelier TypeScript",
    date: "2026-12-04T09:30:00.000Z",
  },
  {
    id: 2,
    title: "Conférence React",
    date: "2026-12-15T17:00:00.000Z",
  },
  {
    id: 3,
    title: "Soirée networking dev",
    date: "2026-12-15T19:30:00.000Z",
  },
];

const meta = {
  title: "Composants/Calendrier des événements",
  component: EventsCalendar,
  decorators: [
    (Story) => (
      <MemoryRouter>
        <main className="main">
          <Story />
        </main>
      </MemoryRouter>
    ),
  ],
  args: {
    initialMonth: new Date(2026, 11, 1),
    fetchEvents: async (dateFrom, dateTo) =>
      dateFrom <= "2026-12-15" && dateTo >= "2026-12-15" ? SAMPLE_EVENTS : [],
  },
} satisfies Meta<typeof EventsCalendar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AvecÉvénements: Story = {};

export const AvecÉvénementRéservé: Story = {
  args: {
    registeredEventIds: new Set([2]),
  },
};

export const MoisVide: Story = {
  args: {
    fetchEvents: async () => [],
  },
};

export const EnChargement: Story = {
  args: {
    fetchEvents: () => new Promise(() => {}),
  },
};
