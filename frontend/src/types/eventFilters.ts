export interface EventFilters {
  q?: string;
  location?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface EventFiltersValues {
  q: string;
  location: string;
  dateFrom: string;
  dateTo: string;
}

export const EMPTY_EVENT_FILTERS: EventFiltersValues = {
  q: "",
  location: "",
  dateFrom: "",
  dateTo: "",
};

export function hasActiveEventFilters(filters: EventFilters): boolean {
  return Boolean(
    filters.q?.trim() ||
      filters.location?.trim() ||
      filters.dateFrom?.trim() ||
      filters.dateTo?.trim(),
  );
}
