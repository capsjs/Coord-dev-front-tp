import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Layout } from "../../src/components/Layout";
import { useAuth } from "../../src/auth/useAuth";
import type { Role, User } from "../../src/types/user";

vi.mock("../../src/auth/useAuth", () => ({
  useAuth: vi.fn(),
}));

const mockedUseAuth = vi.mocked(useAuth);

function makeUser(role: Role): User {
  return {
    id: 1,
    name: "Camille Martin",
    email: "camille@example.com",
    role,
    createdAt: "2026-11-01T10:00:00.000Z",
    updatedAt: "2026-11-01T10:00:00.000Z",
  };
}

function renderLayout(user: User | null) {
  mockedUseAuth.mockReturnValue({
    user,
    loading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
  });

  return render(
    <MemoryRouter initialEntries={["/events"]}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/events" element={<h1>Événements</h1>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe("Layout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("affiche le lien « Mes réservations » pour un participant connecté", () => {
    renderLayout(makeUser("participant"));

    const link = screen.getByRole("link", { name: "Mes réservations" });
    expect(link).toHaveAttribute("href", "/reservations");
  });

  it("masque le lien « Mes réservations » pour un visiteur, un organisateur et un administrateur", () => {
    const nonParticipants: Array<User | null> = [
      null,
      makeUser("organizer"),
      makeUser("admin"),
    ];

    for (const user of nonParticipants) {
      const { unmount } = renderLayout(user);

      expect(
        screen.queryByRole("link", { name: "Mes réservations" }),
      ).not.toBeInTheDocument();

      unmount();
    }
  });
});
