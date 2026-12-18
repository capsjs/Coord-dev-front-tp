import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ApiError } from "../api/client";
import {
  getMyRegistrations,
  unregisterFromEvent,
} from "../api/registrations";
import { usePageTitle } from "../hooks/usePageTitle";
import type { Event } from "../types/event";

function sortReservationsByDate(
  items: Event[],
  nowTimestamp: number,
): Event[] {
  return [...items].sort((first, second) => {
    const firstTime = new Date(first.date).getTime();
    const secondTime = new Date(second.date).getTime();
    const firstIsPast = firstTime <= nowTimestamp;
    const secondIsPast = secondTime <= nowTimestamp;

    if (firstIsPast !== secondIsPast) {
      return firstIsPast ? 1 : -1;
    }

    // À venir : du plus proche au plus lointain. Passés : du plus récent au plus ancien.
    const diff = firstIsPast
      ? secondTime - firstTime
      : firstTime - secondTime;

    return diff !== 0 ? diff : first.id - second.id;
  });
}

function formatPrice(price: number, currency: string): string {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency,
  }).format(price);
}

function formatDate(date: string): string {
  return new Date(date).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function MyReservationsPage() {
  usePageTitle("Mes réservations");
  const navigate = useNavigate();

  const [nowTimestamp] = useState(() => Date.now());
  const [reservations, setReservations] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [unregisteringId, setUnregisteringId] = useState<number | null>(null);
  const [unregisterError, setUnregisterError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadReservations() {
      try {
        setLoading(true);
        setError(null);
        setLoadFailed(false);

        const data = await getMyRegistrations();

        if (!cancelled) {
          setReservations(sortReservationsByDate(data, nowTimestamp));
        }
      } catch (err) {
        if (!cancelled) {
          setReservations([]);
          setLoadFailed(true);
          setError(
            err instanceof Error
              ? err.message
              : "Impossible de récupérer vos réservations.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadReservations();

    return () => {
      cancelled = true;
    };
  }, [nowTimestamp]);

  async function handleUnregister(eventId: number) {
    if (unregisteringId !== null) return;

    try {
      setUnregisteringId(eventId);
      setUnregisterError(null);

      await unregisterFromEvent(eventId);

      setReservations((current) =>
        current.filter((event) => event.id !== eventId),
      );
    } catch (err) {
      // 404 : déjà désinscrit (dans un autre onglet par exemple), on retire la carte obsolète
      if (err instanceof ApiError && err.status === 404) {
        setReservations((current) =>
          current.filter((event) => event.id !== eventId),
        );
      }
      setUnregisterError(
        err instanceof Error && err.message
          ? err.message
          : "Impossible d'annuler cette réservation.",
      );
    } finally {
      setUnregisteringId(null);
    }
  }

  return (
    <section>
      <div className="events-header">
        <div>
          <h1>Mes réservations</h1>
          <p>
            Retrouvez tous les événements auxquels vous êtes inscrit, triés par
            date.
          </p>
        </div>

        <Link to="/events" className="button-secondary">
          Parcourir les événements
        </Link>
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {unregisterError && (
        <p className="error" role="alert">
          {unregisterError}
        </p>
      )}

      {loading ? (
        <p>Chargement de vos réservations...</p>
      ) : loadFailed ? null : reservations.length === 0 ? (
        <p>Vous n'avez aucune réservation pour le moment.</p>
      ) : (
        <div className="events-list">
          {reservations.map((event) => {
            const isPast = new Date(event.date).getTime() <= nowTimestamp;

            return (
              <article className="event-card" key={event.id}>
                <div className="event-card-content">
                  <div className="event-card-header">
                    <h2>{event.title}</h2>
                    {isPast ? (
                      <span className="badge badge-past">Passé</span>
                    ) : (
                      <span className="badge badge-reserved">Réservé</span>
                    )}
                  </div>

                  <p>{event.description}</p>

                  <p>
                    <strong>Date :</strong> {formatDate(event.date)}
                  </p>

                  <p>
                    <strong>Lieu :</strong> {event.location}
                  </p>

                  <p>
                    <strong>Organisateur :</strong> {event.organizer.name}
                  </p>

                  <p>
                    <strong>Prix :</strong>{" "}
                    {formatPrice(event.price, event.currency)}
                  </p>
                </div>

                <div className="event-card-actions">
                  <button
                    type="button"
                    onClick={() => navigate(`/events/${event.id}`)}
                  >
                    Voir le détail
                  </button>

                  {!isPast && (
                    <button
                      type="button"
                      className="button-secondary"
                      disabled={unregisteringId !== null}
                      onClick={() => handleUnregister(event.id)}
                    >
                      {unregisteringId === event.id
                        ? "Désinscription..."
                        : "Se désinscrire"}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
