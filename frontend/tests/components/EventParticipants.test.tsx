import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";

import { EventParticipants } from "../../src/components/EventParticipants";
import { ApiError } from "../../src/api/client";
import {
  exportEventRegistrationsCsv,
  getEventRegistrations,
} from "../../src/api/registrations";
import type { EventRegistration } from "../../src/types/registration";

vi.mock("../../src/api/registrations", () => ({
  getEventRegistrations: vi.fn(),
  exportEventRegistrationsCsv: vi.fn(),
}));

const mockedGetEventRegistrations = vi.mocked(getEventRegistrations);
const mockedExportEventRegistrationsCsv = vi.mocked(
  exportEventRegistrationsCsv,
);

function registration(
  id: number,
  name: string,
  email: string,
): EventRegistration {
  return {
    eventId: 1,
    userId: id,
    createdAt: "2026-11-25T10:00:00.000Z",
    user: { id, name, email },
  };
}

describe("EventParticipants", () => {
  const createObjectUrlMock = vi.fn(() => "blob:coord-events/participants");
  const revokeObjectUrlMock = vi.fn();
  const originalCreateObjectUrl = URL.createObjectURL;
  const originalRevokeObjectUrl = URL.revokeObjectURL;

  beforeEach(() => {
    vi.clearAllMocks();
    mockedGetEventRegistrations.mockResolvedValue([]);
    // jsdom n'implémente pas createObjectURL / revokeObjectURL
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: createObjectUrlMock,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: revokeObjectUrlMock,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: originalCreateObjectUrl,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: originalRevokeObjectUrl,
    });
  });

  it("affiche un indicateur de chargement sans le bouton d'export", () => {
    mockedGetEventRegistrations.mockReturnValue(new Promise(() => {}));

    render(<EventParticipants eventId={1} />);

    expect(
      screen.getByText("Chargement des participants..."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Exporter en CSV" }),
    ).not.toBeInTheDocument();
  });

  it("[F09.1] affiche le nom et l'e-mail de chaque inscrit et le nombre total", async () => {
    mockedGetEventRegistrations.mockResolvedValue([
      registration(3, "Paula Participante", "paula@example.com"),
      registration(4, "Marc Martin", "marc@example.com"),
    ]);

    render(<EventParticipants eventId={1} />);

    expect(await screen.findByText("2 inscrits")).toBeInTheDocument();
    expect(mockedGetEventRegistrations).toHaveBeenCalledWith(1);

    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(
      within(items[0]).getByText("Paula Participante"),
    ).toBeInTheDocument();
    expect(
      within(items[0]).getByRole("link", { name: "paula@example.com" }),
    ).toHaveAttribute("href", "mailto:paula@example.com");
    expect(within(items[1]).getByText("Marc Martin")).toBeInTheDocument();
    expect(within(items[1]).getByText("marc@example.com")).toBeInTheDocument();
  });

  it("[F09.1] accorde le total au singulier pour un seul inscrit", async () => {
    mockedGetEventRegistrations.mockResolvedValue([
      registration(3, "Paula Participante", "paula@example.com"),
    ]);

    render(<EventParticipants eventId={1} />);

    expect(await screen.findByText("1 inscrit")).toBeInTheDocument();
  });

  it("[F09.3] indique que personne n'est inscrit", async () => {
    render(<EventParticipants eventId={1} />);

    expect(
      await screen.findByText("Aucun participant inscrit pour le moment."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("[F09.2] affiche le message de l'API en cas de refus (403) et masque le bouton d'export", async () => {
    mockedGetEventRegistrations.mockRejectedValue(
      new ApiError(
        403,
        "Seul l'organisateur de l'événement peut voir la liste des participants",
      ),
    );

    render(<EventParticipants eventId={1} />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Seul l'organisateur de l'événement peut voir la liste des participants",
    );
    expect(
      screen.queryByRole("button", { name: "Exporter en CSV" }),
    ).not.toBeInTheDocument();
  });

  it("[F13.1] déclenche le téléchargement du fichier CSV des participants au clic sur « Exporter en CSV »", async () => {
    const csvBlob = new Blob(
      ["nom,email\r\nPaula Participante,paula@example.com\r\n"],
      { type: "text/csv;charset=utf-8" },
    );
    mockedGetEventRegistrations.mockResolvedValue([
      registration(3, "Paula Participante", "paula@example.com"),
    ]);
    mockedExportEventRegistrationsCsv.mockResolvedValue({
      blob: csvBlob,
      filename: "participants-1.csv",
    });

    let downloadedHref = "";
    let downloadedFilename = "";
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        downloadedHref = this.getAttribute("href") ?? "";
        downloadedFilename = this.download;
      });

    render(<EventParticipants eventId={1} />);

    const exportButton = await screen.findByRole("button", {
      name: "Exporter en CSV",
    });
    fireEvent.click(exportButton);

    await waitFor(() => {
      expect(mockedExportEventRegistrationsCsv).toHaveBeenCalledWith(1);
    });
    expect(createObjectUrlMock).toHaveBeenCalledWith(csvBlob);
    expect(anchorClickSpy).toHaveBeenCalledOnce();
    expect(downloadedHref).toBe("blob:coord-events/participants");
    expect(downloadedFilename).toBe("participants-1.csv");
    await waitFor(() => {
      expect(revokeObjectUrlMock).toHaveBeenCalledWith(
        "blob:coord-events/participants",
      );
    });
  });

  it("[F13.2] permet d'exporter le CSV même lorsqu'aucun participant n'est inscrit", async () => {
    const emptyCsvBlob = new Blob(["nom,email\r\n"], {
      type: "text/csv;charset=utf-8",
    });
    mockedExportEventRegistrationsCsv.mockResolvedValue({
      blob: emptyCsvBlob,
      filename: "participants-1.csv",
    });
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    render(<EventParticipants eventId={1} />);

    expect(
      await screen.findByText("Aucun participant inscrit pour le moment."),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Exporter en CSV" }));

    await waitFor(() => {
      expect(mockedExportEventRegistrationsCsv).toHaveBeenCalledWith(1);
    });
    expect(anchorClickSpy).toHaveBeenCalledOnce();
  });

  it("désactive le bouton pendant que l'export CSV est en cours", async () => {
    let resolveExport!: (value: { blob: Blob; filename: string }) => void;
    mockedExportEventRegistrationsCsv.mockReturnValue(
      new Promise((resolve) => {
        resolveExport = resolve;
      }),
    );
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    render(<EventParticipants eventId={1} />);

    const exportButton = await screen.findByRole("button", {
      name: "Exporter en CSV",
    });
    fireEvent.click(exportButton);

    expect(
      screen.getByRole("button", { name: "Export en cours..." }),
    ).toBeDisabled();

    resolveExport({
      blob: new Blob(["nom,email\r\n"]),
      filename: "participants-1.csv",
    });

    expect(
      await screen.findByRole("button", { name: "Exporter en CSV" }),
    ).toBeEnabled();
  });

  it("[F13.3] affiche un message d'erreur si l'export CSV échoue tout en conservant la liste des participants", async () => {
    mockedGetEventRegistrations.mockResolvedValue([
      registration(3, "Paula Participante", "paula@example.com"),
    ]);
    mockedExportEventRegistrationsCsv
      .mockRejectedValueOnce(
        new ApiError(403, "Export refusé pour cet utilisateur."),
      )
      .mockResolvedValueOnce({
        blob: new Blob(["nom,email\r\nPaula Participante,paula@example.com\r\n"]),
        filename: "participants-1.csv",
      });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    render(<EventParticipants eventId={1} />);

    expect(await screen.findByText("Paula Participante")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Exporter en CSV" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Export refusé pour cet utilisateur.",
    );
    // La liste des participants reste affichée malgré l'échec de l'export
    expect(screen.getByText("1 inscrit")).toBeInTheDocument();
    expect(screen.getByText("Paula Participante")).toBeInTheDocument();

    // Une nouvelle tentative réussie efface le message d'erreur
    fireEvent.click(screen.getByRole("button", { name: "Exporter en CSV" }));

    await waitFor(() => {
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });
});
