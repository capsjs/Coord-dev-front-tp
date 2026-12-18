import { apiFetch, apiFetchBlob } from "./client";
import type { Event } from "../types/event";
import type { EventRegistration, Registration } from "../types/registration";

export interface CsvExportFile {
  blob: Blob;
  filename: string;
}

// S'inscrire à un événement (l'API identifie l'utilisateur grâce au token)
export async function registerToEvent(eventId: number): Promise<Registration> {
  return apiFetch<Registration>(`/events/${eventId}/registrations`, {
    method: "POST",
  });
}

// Se désinscrire d'un événement
export async function unregisterFromEvent(eventId: number): Promise<void> {
  return apiFetch<void>(`/events/${eventId}/registrations/me`, {
    method: "DELETE",
  });
}

// Lister les événements auxquels je suis inscrit
export async function getMyRegistrations(): Promise<Event[]> {
  return apiFetch<Event[]>("/auth/me/registrations");
}

export async function getEventRegistrations(
  eventId: number,
): Promise<EventRegistration[]> {
  return apiFetch<EventRegistration[]>(`/events/${eventId}/registrations`);
}

// Exporter la liste des participants d'un événement au format CSV
export async function exportEventRegistrationsCsv(
  eventId: number,
): Promise<CsvExportFile> {
  const { blob, filename } = await apiFetchBlob(
    `/events/${eventId}/registrations/export`,
  );

  return {
    blob,
    filename: filename ?? `participants-${eventId}.csv`,
  };
}
