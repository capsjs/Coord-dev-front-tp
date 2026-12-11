import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ApiError,
  SESSION_EXPIRED_EVENT,
  apiFetch,
  apiFetchBlob,
  getToken,
  saveToken,
} from "../../src/api/client";

describe("apiFetch", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("récupère les données lorsque l'API répond 200", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: 1, title: "Concert" }), {
        status: 200,
      }),
    );

    vi.stubGlobal("fetch", fetchMock);

    const result = await apiFetch("/events/1");

    expect(result).toEqual({
      id: 1,
      title: "Concert",
    });
  });

  it("ajoute le token JWT dans les headers", async () => {
    saveToken("test-token");

    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify([]), { status: 200 }));

    vi.stubGlobal("fetch", fetchMock);

    await apiFetch("/events");

    const options = fetchMock.mock.calls[0][1] as RequestInit;
    const headers = new Headers(options.headers);

    expect(headers.get("Authorization")).toBe("Bearer test-token");
  });

  it("remonte le message d'erreur 400 du backend", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: "La date doit être future.",
          }),
          { status: 400 },
        ),
      ),
    );

    await expect(apiFetch("/events")).rejects.toThrow(
      "La date doit être future.",
    );
  });

  it("conserve le statut HTTP dans ApiError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: "Accès interdit" }), {
          status: 403,
        }),
      ),
    );

    await expect(apiFetch("/events")).rejects.toMatchObject({
      status: 403,
      message: "Accès interdit",
    } satisfies Partial<ApiError>);
  });

  it("gère une réponse 204 sans contenu", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 204 })),
    );

    await expect(apiFetch("/events/1")).resolves.toBeUndefined();
  });

  it("signale une API inaccessible", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("Network error")),
    );

    await expect(apiFetch("/events")).rejects.toMatchObject({
      status: 0,
    });
  });

  it("[F08b.3] supprime le token et signale une session expirée après un 401", async () => {
    saveToken("jwt-expire");

    const sessionExpiredHandler = vi.fn();

    window.addEventListener(SESSION_EXPIRED_EVENT, sessionExpiredHandler);

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: "Token expiré" }), {
          status: 401,
        }),
      ),
    );

    try {
      await expect(apiFetch("/auth/me")).rejects.toMatchObject({
        status: 401,
        message: "Token expiré",
      });

      expect(getToken()).toBeNull();
      expect(sessionExpiredHandler).toHaveBeenCalledOnce();
    } finally {
      window.removeEventListener(SESSION_EXPIRED_EVENT, sessionExpiredHandler);
    }
  });
});

describe("apiFetchBlob", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("récupère le Blob et extrait le nom du fichier depuis Content-Disposition", async () => {
    saveToken("test-token");

    const csvContent = "nom,email\r\nPaula,paula@example.com\r\n";
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(csvContent, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="participants-1.csv"',
        },
      }),
    );

    vi.stubGlobal("fetch", fetchMock);

    const { blob, filename } = await apiFetchBlob(
      "/events/1/registrations/export",
    );

    const options = fetchMock.mock.calls[0][1] as RequestInit;
    const headers = new Headers(options.headers);

    expect(headers.get("Authorization")).toBe("Bearer test-token");
    expect(filename).toBe("participants-1.csv");
    await expect(blob.text()).resolves.toBe(csvContent);
  });

  it("renvoie filename à null si Content-Disposition n'est pas exposé", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("nom,email\r\n", {
          status: 200,
          headers: { "Content-Type": "text/csv; charset=utf-8" },
        }),
      ),
    );

    const { blob, filename } = await apiFetchBlob(
      "/events/1/registrations/export",
    );

    expect(filename).toBeNull();
    await expect(blob.text()).resolves.toBe("nom,email\r\n");
  });

  it("remonte l'erreur JSON 403 en ApiError lorsque l'export est refusé", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error:
              "Seul l'organisateur de l'événement peut voir la liste des participants",
          }),
          { status: 403 },
        ),
      ),
    );

    await expect(
      apiFetchBlob("/events/1/registrations/export"),
    ).rejects.toMatchObject({
      status: 403,
      message:
        "Seul l'organisateur de l'événement peut voir la liste des participants",
    } satisfies Partial<ApiError>);
  });
});
