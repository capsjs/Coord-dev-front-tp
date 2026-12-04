import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { EventFiltersBar } from "./EventFiltersBar";
import {
  EMPTY_EVENT_FILTERS,
  hasActiveEventFilters,
  type EventFiltersValues,
} from "../types/eventFilters";

const meta = {
  title: "Composants/Barre de filtres d'événements",
  component: EventFiltersBar,
  args: {
    filters: EMPTY_EVENT_FILTERS,
    canReset: false,
    loading: false,
    onChange: () => {},
    onSubmit: () => {},
    onReset: () => {},
  },
} satisfies Meta<typeof EventFiltersBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Vide: Story = {};

export const AvecFiltresCombinés: Story = {
  args: {
    filters: {
      q: "React",
      location: "Montpellier",
      dateFrom: "2026-12-01",
      dateTo: "2026-12-31",
    },
    canReset: true,
  },
};

export const EnChargement: Story = {
  args: {
    filters: {
      q: "Meetup",
      location: "Lyon",
      dateFrom: "",
      dateTo: "",
    },
    canReset: true,
    loading: true,
  },
};

export const Interactive: Story = {
  render: function RenderInteractive() {
    const [filters, setFilters] =
      useState<EventFiltersValues>(EMPTY_EVENT_FILTERS);

    return (
      <main className="main">
        <EventFiltersBar
          filters={filters}
          canReset={hasActiveEventFilters(filters)}
          onChange={setFilters}
          onSubmit={() => {}}
          onReset={() => setFilters(EMPTY_EVENT_FILTERS)}
        />
      </main>
    );
  },
};
