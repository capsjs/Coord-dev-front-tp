import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { getEvents, deleteEvent } from "../api/events";
import { getMyRegistrations } from "../api/registrations";
import { useAuth } from "../auth/useAuth";
import { EventFiltersBar } from "../components/EventFiltersBar";
import { EventsCalendar } from "../components/EventsCalendar";
import type { Event } from "../types/event";
import {
  EMPTY_EVENT_FILTERS,
  hasActiveEventFilters,
  type EventFiltersValues,
} from "../types/eventFilters";
import { usePageTitle } from "../hooks/usePageTitle";

const EMPTY_REGISTERED_IDS: ReadonlySet<number> = new Set();

export function EventsPage() {
  usePageTitle("Événements");
  const [viewMode, setViewMode] = useState<"list" | "calendar">("list");
  const [events, setEvents] = useState<Event[]>([]);
  const [registrationState, setRegistrationState] = useState<{
    participantId: number | null;
    ids: ReadonlySet<number>;
  }>({
    participantId: null,
    ids: EMPTY_REGISTERED_IDS,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [draftFilters, setDraftFilters] =
    useState<EventFiltersValues>(EMPTY_EVENT_FILTERS);
  const [appliedFilters, setAppliedFilters] =
    useState<EventFiltersValues>(EMPTY_EVENT_FILTERS);

  const { user } = useAuth();
  const navigate = useNavigate();

  // Seuls les organisateurs et administrateurs peuvent créer.
  const canCreate = user?.role === "organizer" || user?.role === "admin";
  const participantId = user?.role === "participant" ? user.id : null;
  const activeRegisteredIds =
    participantId !== null && registrationState.participantId === participantId
      ? registrationState.ids
      : EMPTY_REGISTERED_IDS;
  const hasAppliedFilters = hasActiveEventFilters(appliedFilters);
  const canReset = hasActiveEventFilters(draftFilters) || hasAppliedFilters;

  useEffect(() => {
    if (participantId === null) {
      return;
    }

    let cancelled = false;

    async function loadMyRegistrations() {
      try {
        const myEvents = await getMyRegistrations();
        if (!cancelled) {
          setRegistrationState({
            participantId,
            ids: new Set(myEvents.map((item) => item.id)),
          });
        }
      } catch {
        if (!cancelled) {
          setRegistrationState({
            participantId,
            ids: EMPTY_REGISTERED_IDS,
          });
        }
      }
    }

    loadMyRegistrations();

    return () => {
      cancelled = true;
    };
  }, [participantId]);

  useEffect(() => {
    let cancelled = false;

    async function loadEvents() {
      try {
        setLoading(true);
        setError(null);
        setLoadFailed(false);

        const data = hasActiveEventFilters(appliedFilters)
          ? await getEvents(appliedFilters)
          : await getEvents();

        if (!cancelled) {
          setEvents(data);
        }
      } catch (err) {
        if (!cancelled) {
          setEvents([]);
          setLoadFailed(true);
          setError(
            err instanceof Error
              ? err.message
              : "Impossible de récupérer les événements.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadEvents();

    return () => {
      cancelled = true;
    };
  }, [appliedFilters]);

  function handleApplyFilters() {
    const nextFilters: EventFiltersValues = {
      q: draftFilters.q.trim(),
      location: draftFilters.location.trim(),
      dateFrom: draftFilters.dateFrom.trim(),
      dateTo: draftFilters.dateTo.trim(),
    };

    if (
      nextFilters.dateFrom &&
      nextFilters.dateTo &&
      nextFilters.dateFrom > nextFilters.dateTo
    ) {
      setLoadFailed(true);
      setError(
        "La date « À partir du » ne peut pas être postérieure à la date « Jusqu'au ».",
      );
      return;
    }

    setLoadFailed(false);
    setError(null);
    setAppliedFilters(nextFilters);
  }

  function handleResetFilters() {
    setLoadFailed(false);
    setError(null);
    setDraftFilters(EMPTY_EVENT_FILTERS);
    setAppliedFilters(EMPTY_EVENT_FILTERS);
  }

  async function handleDelete(id: number) {
    const confirmed = window.confirm(
      "Es-tu sûr de vouloir supprimer cet événement ?",
    );

    if (!confirmed) return;

    try {
      setDeletingId(id);
      setError(null);

      await deleteEvent(id);

      setEvents((currentEvents) =>
        currentEvents.filter((event) => event.id !== id),
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Impossible de supprimer cet événement.",
      );
    } finally {
      setDeletingId(null);
    }
  }

  function formatPrice(price: number, currency: string) {
    return new Intl.NumberFormat("fr-FR", {
      style: "currency",
      currency,
    }).format(price);
  }

  function formatDate(date: string) {
    return new Date(date).toLocaleString("fr-FR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  return (
    <section>
      <div className="events-header">
        <div>
          <h1>Événements</h1>
          <p>Retrouve tous les événements disponibles.</p>
        </div>

        <div className="events-header-actions">
          <div
            className="events-view-switch"
            role="group"
            aria-label="Mode d'affichage"
          >
            <button
              type="button"
              className={
                viewMode === "list"
                  ? "events-view-button active"
                  : "events-view-button"
              }
              aria-pressed={viewMode === "list"}
              onClick={() => setViewMode("list")}
            >
              Liste
            </button>

            <button
              type="button"
              className={
                viewMode === "calendar"
                  ? "events-view-button active"
                  : "events-view-button"
              }
              aria-pressed={viewMode === "calendar"}
              onClick={() => setViewMode("calendar")}
            >
              Calendrier
            </button>
          </div>

          {canCreate && (
            <Link to="/events/new" className="button">
              Créer un événement
            </Link>
          )}
        </div>
      </div>

      {viewMode === "calendar" ? (
        <EventsCalendar registeredEventIds={activeRegisteredIds} />
      ) : (
        <>
          <EventFiltersBar
            filters={draftFilters}
            canReset={canReset}
            loading={loading}
            onChange={setDraftFilters}
            onSubmit={handleApplyFilters}
            onReset={handleResetFilters}
          />

          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}

          {loading ? (
            <p>Chargement des événements...</p>
          ) : loadFailed ? null : events.length === 0 ? (
            <p>
              {hasAppliedFilters
                ? "Aucun événement ne correspond à cette recherche."
                : "Aucun événement pour le moment."}
            </p>
          ) : (
            <div className="events-list">
              {events.map((event) => {
                // Seul le propriétaire ou un admin peut gérer l'événement.
                const canManage =
                  user?.role === "admin" ||
                  (user?.role === "organizer" &&
                    Number(user.id) === event.organizerId);
                const isReserved = activeRegisteredIds.has(event.id);

                return (
                  <article className="event-card" key={event.id}>
                    <div className="event-card-content">
                      <div className="event-card-header">
                        <h2>{event.title}</h2>
                        {isReserved && (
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

                      {canManage && (
                        <>
                          <Link
                            to={`/events/${event.id}/edit`}
                            className="button-secondary"
                          >
                            Modifier
                          </Link>

                          <button
                            type="button"
                            className="button-secondary"
                            disabled={deletingId === event.id}
                            onClick={() => handleDelete(event.id)}
                          >
                            {deletingId === event.id
                              ? "Suppression..."
                              : "Supprimer"}
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}
