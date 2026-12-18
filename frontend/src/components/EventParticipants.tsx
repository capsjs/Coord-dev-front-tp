import { useEffect, useState } from "react";
import {
  exportEventRegistrationsCsv,
  getEventRegistrations,
} from "../api/registrations";
import type { EventRegistration } from "../types/registration";

interface EventParticipantsProps {
  eventId: number;
}

function formatParticipantCount(count: number): string {
  return `${count} inscrit${count > 1 ? "s" : ""}`;
}

function triggerFileDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Libération différée : une révocation immédiate peut annuler
  // le téléchargement dans certains navigateurs (Firefox, Safari).
  setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
}

export function EventParticipants({ eventId }: EventParticipantsProps) {
  const [registrations, setRegistrations] = useState<EventRegistration[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    async function loadRegistrations() {
      try {
        setLoading(true);
        setError(null);
        setExportError(null);
        setRegistrations(await getEventRegistrations(eventId));
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Impossible de récupérer la liste des participants.",
        );
      } finally {
        setLoading(false);
      }
    }

    loadRegistrations();
  }, [eventId]);

  async function handleExport() {
    try {
      setExporting(true);
      setExportError(null);
      const { blob, filename } = await exportEventRegistrationsCsv(eventId);
      triggerFileDownload(blob, filename);
    } catch (err) {
      setExportError(
        err instanceof Error && err.message
          ? err.message
          : "Impossible d'exporter la liste des participants.",
      );
    } finally {
      setExporting(false);
    }
  }

  return (
    <section
      className="event-participants"
      aria-labelledby="participants-title"
    >
      <div className="event-participants-header">
        <h2 id="participants-title">Participants</h2>

        {!loading && !error && (
          <button
            type="button"
            className="button-secondary"
            onClick={handleExport}
            disabled={exporting}
          >
            {exporting ? "Export en cours..." : "Exporter en CSV"}
          </button>
        )}
      </div>

      {exportError && (
        <p className="error" role="alert">
          {exportError}
        </p>
      )}

      {loading ? (
        <p>Chargement des participants...</p>
      ) : error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : registrations.length === 0 ? (
        <p>Aucun participant inscrit pour le moment.</p>
      ) : (
        <>
          <p className="event-participants-count">
            {formatParticipantCount(registrations.length)}
          </p>
          <ul className="event-participants-list">
            {registrations.map(({ user }) => (
              <li key={user.id}>
                <span>{user.name}</span>
                <a href={`mailto:${user.email}`}>{user.email}</a>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
