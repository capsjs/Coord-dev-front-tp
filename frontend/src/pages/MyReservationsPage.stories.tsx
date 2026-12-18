import type { Meta, StoryObj } from "@storybook/react-vite";
import { MemoryRouter, Route, Routes } from "react-router";
import { mocked } from "storybook/test";
import {
  getMyRegistrations,
  unregisterFromEvent,
} from "../api/registrations";
import type { Event } from "../types/event";
import { MyReservationsPage } from "./MyReservationsPage";

const ONE_DAY = 24 * 60 * 60 * 1000;

const sampleReservations: Event[] = [
  {
    id: 1,
    title: "Atelier CSS moderne",
    description: "Rétrospective sur les nouveautés CSS.",
    date: new Date(Date.now() - 4 * ONE_DAY).toISOString(),
    location: "Paris",
    price: 0,
    currency: "EUR",
    capacity: 25,
    remainingSeats: 3,
    organizerId: 2,
    organizer: { id: 2, name: "Sacha Bernard" },
  },
  {
    id: 3,
    title: "Atelier Accessibilité Web",
    description: "Bonnes pratiques RGAA et navigation clavier.",
    date: new Date(Date.now() + 14 * ONE_DAY).toISOString(),
    location: "Lyon",
    price: 25,
    currency: "EUR",
    capacity: 30,
    remainingSeats: 8,
    organizerId: 2,
    organizer: { id: 2, name: "Sacha Bernard" },
  },
  {
    id: 2,
    title: "Conférence React",
    description: "Découverte des nouveautés de React 19.",
    date: new Date(Date.now() + 5 * ONE_DAY).toISOString(),
    location: "Montpellier",
    price: 15,
    currency: "EUR",
    capacity: 40,
    remainingSeats: 12,
    organizerId: 2,
    organizer: { id: 2, name: "Jean Dupont" },
  },
];

const meta = {
  title: "Pages/Mes réservations",
  component: MyReservationsPage,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <MemoryRouter initialEntries={["/reservations"]}>
        <main className="main">
          <Routes>
            <Route path="/reservations" element={<Story />} />
            <Route path="/events" element={<h1>Événements</h1>} />
            <Route path="/events/:id" element={<h1>Fiche événement</h1>} />
          </Routes>
        </main>
      </MemoryRouter>
    ),
  ],
  beforeEach: () => {
    mocked(getMyRegistrations).mockResolvedValue(sampleReservations);
    mocked(unregisterFromEvent).mockResolvedValue(undefined);
  },
} satisfies Meta<typeof MyReservationsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AvecReservations: Story = {
  name: "Avec réservations (passées et à venir)",
};

export const AucuneReservation: Story = {
  name: "Aucune réservation",
  beforeEach: () => {
    mocked(getMyRegistrations).mockResolvedValue([]);
  },
};

export const Chargement: Story = {
  beforeEach: () => {
    mocked(getMyRegistrations).mockReturnValue(new Promise(() => {}));
  },
};

export const ErreurChargement: Story = {
  name: "Erreur de chargement",
  beforeEach: () => {
    mocked(getMyRegistrations).mockRejectedValue(
      new Error("Impossible de récupérer vos réservations."),
    );
  },
};
