import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, mocked } from "storybook/test";
import {
  exportEventRegistrationsCsv,
  getEventRegistrations,
} from "../api/registrations";
import type { EventRegistration } from "../types/registration";
import { EventParticipants } from "./EventParticipants";

const sampleRegistrations: EventRegistration[] = [
  {
    eventId: 42,
    userId: 3,
    createdAt: "2026-11-25T10:00:00.000Z",
    user: {
      id: 3,
      name: "Paula Participante",
      email: "paula@example.test",
    },
  },
  {
    eventId: 42,
    userId: 4,
    createdAt: "2026-11-26T14:30:00.000Z",
    user: {
      id: 4,
      name: "Marc Martin",
      email: "marc@example.test",
    },
  },
];

const meta = {
  title: "Composants/Liste des participants",
  component: EventParticipants,
  args: { eventId: 42 },
  beforeEach: () => {
    mocked(getEventRegistrations).mockResolvedValue(sampleRegistrations);
    mocked(exportEventRegistrationsCsv).mockResolvedValue({
      blob: new Blob(
        [
          "nom,email\r\nPaula Participante,paula@example.test\r\nMarc Martin,marc@example.test\r\n",
        ],
        { type: "text/csv;charset=utf-8" },
      ),
      filename: "participants-42.csv",
    });
  },
} satisfies Meta<typeof EventParticipants>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AvecInscrits: Story = {
  name: "Avec participants inscrits",
};

export const AucunInscrit: Story = {
  name: "Aucun participant inscrit",
  beforeEach: () => {
    mocked(getEventRegistrations).mockResolvedValue([]);
  },
};

export const Chargement: Story = {
  beforeEach: () => {
    mocked(getEventRegistrations).mockReturnValue(new Promise(() => {}));
  },
};

export const ErreurExportCsv: Story = {
  name: "Erreur lors de l’export CSV",
  beforeEach: () => {
    mocked(exportEventRegistrationsCsv).mockRejectedValue(
      new Error("Impossible d'exporter la liste des participants."),
    );
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Exporter en CSV" }),
    );
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Impossible d'exporter la liste des participants.",
    );
    await expect(await canvas.findByText("2 inscrits")).toBeInTheDocument();
  },
};
