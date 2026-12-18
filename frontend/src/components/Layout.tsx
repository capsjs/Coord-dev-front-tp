import { Link, NavLink, Outlet } from "react-router";
import { useAuth } from "../auth/useAuth";
import { RoleBadge } from "./RoleBadge";

const CURRENT_YEAR = new Date().getFullYear();

export function Layout() {
  const { user, logout } = useAuth();

  return (
    <div className="app-shell">
      <header className="header">
        <div className="header-content">
          <Link to="/" className="logo">
            Coord<span>Events</span>
          </Link>

          <nav className="nav">
            <NavLink to="/events">Événements</NavLink>

            {user?.role === "participant" && (
              <NavLink to="/reservations">Mes réservations</NavLink>
            )}

            {user ? (
              <>
                <NavLink to="/profile" className="nav-user">
                  {user.name}
                  <RoleBadge role={user.role} />
                </NavLink>

                <button
                  type="button"
                  className="button-secondary"
                  onClick={logout}
                >
                  Déconnexion
                </button>
              </>
            ) : (
              <>
                <NavLink to="/login">Connexion</NavLink>
                <Link to="/register" className="button">
                  Inscription
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="main">
        <Outlet />
      </main>

      <footer className="footer">
        <p>© {CURRENT_YEAR} CoordEvents — Tous droits réservés.</p>
      </footer>
    </div>
  );
}
