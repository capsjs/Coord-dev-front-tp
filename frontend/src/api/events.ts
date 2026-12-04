import { apiFetch } from "./client";
import type { CalendarEvent } from "../types/calendarEvent";
import type { Event } from "../types/event";
import type { EventFilters } from "../types/eventFilters";
import type { EventFormData } from "../types/eventFormData";

// Récupérer tous les événements (avec filtres optionnels — F11)
export async function getEvents(filters?: EventFilters): Promise<Event[]> {
  const params = new URLSearchParams();

  if (filters) {
    const q = filters.q?.trim();
    const location = filters.location?.trim();
    const dateFrom = filters.dateFrom?.trim();
    const dateTo = filters.dateTo?.trim();

    if (q) params.set("q", q);
    if (location) params.set("location", location);
    if (dateFrom) params.set("dateFrom", dateFrom);
    if (dateTo) params.set("dateTo", dateTo);
  }

  const query = params.toString();
  return apiFetch<Event[]>(query ? `/events?${query}` : "/events");
}

// Récupérer les événements du calendrier sur une période (passés et à venir — F12)
export async function getCalendarEvents(
  dateFrom: string,
  dateTo: string,
): Promise<CalendarEvent[]> {
  const params = new URLSearchParams({ dateFrom, dateTo });
  return apiFetch<CalendarEvent[]>(`/events/calendar?${params.toString()}`);
}

// Récupérer un événement
export async function getEventById(id: number): Promise<Event> {
  return apiFetch<Event>(`/events/${id}`);
}

// Créer un événement
export async function createEvent(event: EventFormData): Promise<Event> {
  return apiFetch<Event>("/events", {
    method: "POST",
    body: JSON.stringify(event),
  });
}

// Modifier un événement
export async function updateEvent(
  id: number,
  event: EventFormData,
): Promise<Event> {
  return apiFetch<Event>(`/events/${id}`, {
    method: "PUT",
    body: JSON.stringify(event),
  });
}

// Supprimer un événement
export async function deleteEvent(id: number): Promise<void> {
  return apiFetch<void>(`/events/${id}`, {
    method: "DELETE",
  });
}
