import { useEffect, useState } from "react";
import { Link } from "react-router";
import { getCalendarEvents } from "../api/events";
import type { CalendarEvent } from "../types/calendarEvent";

const WEEKDAYS = [
  { short: "Lun", full: "Lundi" },
  { short: "Mar", full: "Mardi" },
  { short: "Mer", full: "Mercredi" },
  { short: "Jeu", full: "Jeudi" },
  { short: "Ven", full: "Vendredi" },
  { short: "Sam", full: "Samedi" },
  { short: "Dim", full: "Dimanche" },
];

interface DisplayedMonth {
  year: number;
  monthIndex: number;
}

export interface EventsCalendarProps {
  initialMonth?: Date;
  fetchEvents?: (dateFrom: string, dateTo: string) => Promise<CalendarEvent[]>;
  registeredEventIds?: ReadonlySet<number>;
}

function padTwoDigits(value: number): string {
  return String(value).padStart(2, "0");
}

function formatUtcDate(date: Date): string {
  const utcYear = date.getUTCFullYear();
  const utcMonth = padTwoDigits(date.getUTCMonth() + 1);
  const utcDay = padTwoDigits(date.getUTCDate());
  return `${utcYear}-${utcMonth}-${utcDay}`;
}

// L'API filtre dateFrom/dateTo en UTC (openapi.yaml) alors que la grille affiche les jours
// en heure locale (comme la liste et la fiche) : convertir les bornes locales du mois en dates
// UTC évite de manquer un événement proche de minuit lors du décalage horaire.
function getMonthDateRange(
  year: number,
  monthIndex: number,
): { dateFrom: string; dateTo: string; daysInMonth: number } {
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const startOfMonthLocal = new Date(year, monthIndex, 1, 0, 0, 0, 0);
  const endOfMonthLocal = new Date(
    year,
    monthIndex,
    daysInMonth,
    23,
    59,
    59,
    999,
  );

  return {
    dateFrom: formatUtcDate(startOfMonthLocal),
    dateTo: formatUtcDate(endOfMonthLocal),
    daysInMonth,
  };
}

function buildMonthWeeks(
  year: number,
  monthIndex: number,
  daysInMonth: number,
): Array<Array<number | null>> {
  const firstDayOfWeek = new Date(year, monthIndex, 1).getDay();
  // Convertit dimanche=0..samedi=6 en lundi=0..dimanche=6
  const leadingEmptyCells = (firstDayOfWeek + 6) % 7;
  const cells: Array<number | null> = [];

  for (let i = 0; i < leadingEmptyCells; i += 1) {
    cells.push(null);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(day);
  }

  while (cells.length % 7 !== 0) {
    cells.push(null);
  }

  const weeks: Array<Array<number | null>> = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }

  return weeks;
}

function groupEventsByDay(
  events: CalendarEvent[],
  year: number,
  monthIndex: number,
): Map<number, CalendarEvent[]> {
  const grouped = new Map<number, CalendarEvent[]>();

  for (const event of events) {
    const parsed = new Date(event.date);

    if (
      !Number.isNaN(parsed.getTime()) &&
      parsed.getFullYear() === year &&
      parsed.getMonth() === monthIndex
    ) {
      const day = parsed.getDate();
      const dayEvents = grouped.get(day) ?? [];
      dayEvents.push(event);
      grouped.set(day, dayEvents);
    }
  }

  return grouped;
}

function formatMonthTitle(year: number, monthIndex: number): string {
  const formatted = new Intl.DateTimeFormat("fr-FR", {
    month: "long",
    year: "numeric",
  }).format(new Date(year, monthIndex, 1));

  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

function formatEventTime(date: string): string {
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return "";

  return parsed.toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function EventsCalendar({
  initialMonth,
  fetchEvents = getCalendarEvents,
  registeredEventIds,
}: EventsCalendarProps) {
  const [today] = useState(() => new Date());
  const [displayedMonth, setDisplayedMonth] = useState<DisplayedMonth>(() => {
    const referenceDate = initialMonth ?? new Date();
    return {
      year: referenceDate.getFullYear(),
      monthIndex: referenceDate.getMonth(),
    };
  });
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  const { year, monthIndex } = displayedMonth;
  const { dateFrom, dateTo, daysInMonth } = getMonthDateRange(year, monthIndex);
  const monthTitle = formatMonthTitle(year, monthIndex);

  useEffect(() => {
    let cancelled = false;

    async function loadMonthEvents() {
      try {
        setLoading(true);
        setError(null);
        setLoadFailed(false);

        const data = await fetchEvents(dateFrom, dateTo);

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
              : "Impossible de récupérer le calendrier des événements.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadMonthEvents();

    return () => {
      cancelled = true;
    };
  }, [dateFrom, dateTo, fetchEvents]);

  function handlePreviousMonth() {
    setDisplayedMonth((current) =>
      current.monthIndex === 0
        ? { year: current.year - 1, monthIndex: 11 }
        : { year: current.year, monthIndex: current.monthIndex - 1 },
    );
  }

  function handleNextMonth() {
    setDisplayedMonth((current) =>
      current.monthIndex === 11
        ? { year: current.year + 1, monthIndex: 0 }
        : { year: current.year, monthIndex: current.monthIndex + 1 },
    );
  }

  const isCurrentMonthToday =
    today.getFullYear() === year && today.getMonth() === monthIndex;
  const todayDay = isCurrentMonthToday ? today.getDate() : null;

  const weeks = buildMonthWeeks(year, monthIndex, daysInMonth);
  const eventsByDay = groupEventsByDay(events, year, monthIndex);

  return (
    <div className="calendar-card">
      <div className="calendar-toolbar">
        <button
          type="button"
          className="button-secondary"
          onClick={handlePreviousMonth}
        >
          Mois précédent
        </button>

        <h2 className="calendar-month-title">{monthTitle}</h2>

        <button
          type="button"
          className="button-secondary"
          onClick={handleNextMonth}
        >
          Mois suivant
        </button>
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <p>Chargement du calendrier...</p>
      ) : loadFailed ? null : (
        <>
          {eventsByDay.size === 0 && (
            <p className="calendar-empty">Aucun événement prévu ce mois-ci.</p>
          )}

          <div className="calendar-table-wrapper">
            <table
              className="calendar-table"
              aria-label={`Calendrier de ${monthTitle}`}
            >
              <thead>
                <tr>
                  {WEEKDAYS.map((weekday) => (
                    <th key={weekday.short} scope="col">
                      <abbr title={weekday.full}>{weekday.short}</abbr>
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {weeks.map((week, weekIndex) => (
                  <tr key={weekIndex}>
                    {week.map((day, dayIndex) => {
                      if (day === null) {
                        return (
                          <td
                            key={`empty-${weekIndex}-${dayIndex}`}
                            className="calendar-day calendar-day-outside"
                            aria-label="Jour hors du mois"
                          />
                        );
                      }

                      const dayEvents = eventsByDay.get(day) ?? [];
                      const isToday = day === todayDay;
                      const isoDate = `${year}-${padTwoDigits(monthIndex + 1)}-${padTwoDigits(day)}`;

                      return (
                        <td
                          key={isoDate}
                          data-date={isoDate}
                          aria-current={isToday ? "date" : undefined}
                          className={`calendar-day${isToday ? " calendar-day-today" : ""}`}
                        >
                          <span
                            className={`calendar-day-number${isToday ? " calendar-day-number-today" : ""}`}
                          >
                            {day}
                          </span>

                          {dayEvents.length > 0 && (
                            <ul className="calendar-day-events">
                              {dayEvents.map((event) => {
                                const time = formatEventTime(event.date);
                                const isReserved =
                                  registeredEventIds?.has(event.id) ?? false;
                                const tooltipParts = [
                                  time,
                                  event.title,
                                  isReserved ? "Réservé" : "",
                                ].filter(Boolean);

                                return (
                                  <li key={event.id}>
                                    <Link
                                      to={`/events/${event.id}`}
                                      className={`calendar-event-link${isReserved ? " calendar-event-link-reserved" : ""}`}
                                      title={tooltipParts.join(" — ")}
                                    >
                                      {(time || isReserved) && (
                                        <span className="calendar-event-meta">
                                          {time && (
                                            <time
                                              dateTime={event.date}
                                              className="calendar-event-time"
                                            >
                                              {time}
                                            </time>
                                          )}
                                          {isReserved && (
                                            <span className="calendar-event-tag">
                                              Réservé
                                            </span>
                                          )}
                                        </span>
                                      )}
                                      <span className="calendar-event-title">
                                        {event.title}
                                      </span>
                                    </Link>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
