import { Link, useLocation } from "react-router-dom";
import { ShieldCheck, Cube, Plus, Gear } from "@phosphor-icons/react";
import NotificationBell from "@/components/NotificationBell";

export default function Layout({ children }) {
  const location = useLocation();
  const isNew = location.pathname === "/new";

  return (
    <div className="min-h-screen bg-white text-zinc-950 font-body">
      <header
        className="border-b border-zinc-950 bg-white sticky top-0 z-40"
        data-testid="app-header"
      >
        <div className="max-w-screen-2xl mx-auto px-6 lg:px-10 py-4 flex items-center justify-between">
          <Link
            to="/"
            className="flex items-center gap-3"
            data-testid="header-home-link"
          >
            <div className="w-9 h-9 bg-zinc-950 text-white grid place-items-center">
              <Cube size={18} weight="fill" />
            </div>
            <div>
              <div className="font-display text-lg font-bold leading-none tracking-tight">
                SIGNAL/DQ
              </div>
              <div className="overline text-[10px] leading-tight mt-1">
                Privacy · Pattern · Rules
              </div>
            </div>
          </Link>

          <nav className="flex items-center gap-2">
            <div
              className="hidden md:flex items-center gap-2 border border-zinc-950 px-3 py-1.5 mr-4"
              data-testid="privacy-badge"
            >
              <ShieldCheck
                size={14}
                weight="fill"
                className="text-emerald-600"
              />
              <span className="font-mono text-[11px] font-semibold tracking-wide">
                METADATA-ONLY MODE
              </span>
            </div>
            <Link
              to="/"
              className="brutal-btn"
              data-testid="nav-dashboard"
            >
              Dashboard
            </Link>
            <NotificationBell />
            <Link
              to="/settings"
              className="brutal-btn"
              data-testid="nav-settings"
              aria-label="Settings"
            >
              <Gear size={14} weight="bold" />
              Settings
            </Link>
            {!isNew && (
              <Link
                to="/new"
                className="brutal-btn brutal-btn-primary"
                data-testid="nav-new-analysis"
              >
                <Plus size={14} weight="bold" />
                New Analysis
              </Link>
            )}
          </nav>
        </div>
      </header>
      <main className="max-w-screen-2xl mx-auto px-6 lg:px-10 py-8">
        {children}
      </main>
      <footer className="border-t border-zinc-950 mt-16">
        <div className="max-w-screen-2xl mx-auto px-6 lg:px-10 py-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
          <div className="overline">
            Privacy-Preserving Pattern Recognition · Engine v1
          </div>
          <div className="font-mono text-xs text-zinc-500">
            Raw values never leave the profiler. Only metadata is enriched.
          </div>
        </div>
      </footer>
    </div>
  );
}
