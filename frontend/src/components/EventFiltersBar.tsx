import type { ChangeEvent, FormEvent } from "react";
import type { EventFiltersValues } from "../types/eventFilters";

interface EventFiltersBarProps {
  filters: EventFiltersValues;
  canReset: boolean;
  loading?: boolean;
  onChange: (nextFilters: EventFiltersValues) => void;
  onSubmit: () => void;
  onReset: () => void;
}

export function EventFiltersBar({
  filters,
  canReset,
  loading = false,
  onChange,
  onSubmit,
  onReset,
}: EventFiltersBarProps) {
  function handleFieldChange(event: ChangeEvent<HTMLInputElement>) {
    const { name, value } = event.target;
    onChange({
      ...filters,
      [name]: value,
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit();
  }

  return (
    <form
      className="events-filters"
      aria-label="Rechercher et filtrer les événements"
      noValidate
      onSubmit={handleSubmit}
    >
      <div className="events-filters-fields">
        <div className="events-filter-field">
          <label htmlFor="events-filter-q">Mot-clé</label>
          <input
            id="events-filter-q"
            name="q"
            type="search"
            maxLength={255}
            placeholder="Titre ou description..."
            value={filters.q}
            onChange={handleFieldChange}
          />
        </div>

        <div className="events-filter-field">
          <label htmlFor="events-filter-location">Lieu</label>
          <input
            id="events-filter-location"
            name="location"
            type="text"
            maxLength={255}
            placeholder="Ville ou lieu..."
            value={filters.location}
            onChange={handleFieldChange}
          />
        </div>

        <div className="events-filter-field">
          <label htmlFor="events-filter-date-from">À partir du</label>
          <input
            id="events-filter-date-from"
            name="dateFrom"
            type="date"
            max={filters.dateTo || undefined}
            value={filters.dateFrom}
            onChange={handleFieldChange}
          />
        </div>

        <div className="events-filter-field">
          <label htmlFor="events-filter-date-to">Jusqu'au</label>
          <input
            id="events-filter-date-to"
            name="dateTo"
            type="date"
            min={filters.dateFrom || undefined}
            value={filters.dateTo}
            onChange={handleFieldChange}
          />
        </div>
      </div>

      <div className="events-filters-actions">
        <button type="submit" disabled={loading}>
          Filtrer
        </button>

        <button
          type="button"
          className="button-secondary"
          disabled={!canReset || loading}
          onClick={onReset}
        >
          Réinitialiser
        </button>
      </div>
    </form>
  );
}
