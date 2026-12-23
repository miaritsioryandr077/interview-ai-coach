import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  FileText,
  LogOut,
  Menu,
  Search,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ThemeToggle } from './ThemeToggle';

const getInitials = (value?: string): string => {
  if (!value) return '?';
  const parts = value.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
};

interface TopbarProps {
  onOpenSidebar: () => void;
}

export const Topbar: React.FC<TopbarProps> = ({ onOpenSidebar }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const handleLogout = () => {
    setMenuOpen(false);
    logout();
    navigate('/login');
  };

  const displayName =
    user?.full_name ||
    [user?.first_name, user?.last_name].filter(Boolean).join(' ') ||
    user?.email ||
    'Utilisateur';

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b border-app-border bg-app-surface/80 px-4 backdrop-blur-md sm:px-6">
      <button
        type="button"
        onClick={onOpenSidebar}
        aria-label="Ouvrir la navigation"
        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-app-border bg-app-surface text-app-muted transition hover:bg-app-hover hover:text-app-text lg:hidden"
      >
        <Menu className="h-5 w-5" />
      </button>

      {/* Barre de recherche — volontairement non fonctionnelle pour l'instant. */}
      <div className="relative w-full max-w-md">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-app-subtle"
        />
        <input
          type="search"
          placeholder="Rechercher..."
          aria-label="Rechercher (fonctionnalité à venir)"
          className="h-10 w-full rounded-xl border border-app-border bg-app-surface-2 pl-9 pr-16 text-sm text-app-text outline-none transition placeholder:text-app-subtle focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
        />
        <span className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded-md border border-app-border bg-app-surface px-1.5 py-0.5 text-[10px] font-medium text-app-subtle sm:inline-block">
          Bientôt
        </span>
      </div>

      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        <ThemeToggle />

        <div className="hidden h-8 w-px bg-app-border sm:block" />

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((previous) => !previous)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            className="flex items-center gap-2.5 rounded-xl border border-transparent p-1.5 text-left transition hover:border-app-border hover:bg-app-hover focus:outline-none focus:ring-2 focus:ring-brand-500/40"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-600 to-brand-300 text-sm font-semibold text-slate-950 shadow-sm">
              {getInitials(displayName)}
            </span>
            <span className="hidden min-w-0 sm:block">
              <span className="block max-w-[160px] truncate text-sm font-semibold leading-tight text-app-text">
                {displayName}
              </span>
              <span className="block max-w-[160px] truncate text-xs leading-tight text-app-subtle">
                {user?.email}
              </span>
            </span>
            <ChevronDown
              aria-hidden="true"
              className={`hidden h-4 w-4 text-app-subtle transition-transform sm:block ${
                menuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label="Menu du compte"
              className="absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-2xl border border-app-border bg-app-surface shadow-xl shadow-slate-900/10 dark:shadow-black/40"
            >
              <div className="border-b border-app-border px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-600 to-brand-300 text-sm font-semibold text-slate-950">
                    {getInitials(displayName)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-app-text">
                      {displayName}
                    </p>
                    <p className="truncate text-xs text-app-subtle">
                      {user?.email}
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-1.5">
                <Link
                  to="/profile"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-app-text-2 transition hover:bg-app-hover hover:text-app-text"
                >
                  <UserIcon className="h-4 w-4 text-app-muted" />
                  Mon profil
                </Link>
                <Link
                  to="/documents"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-app-text-2 transition hover:bg-app-hover hover:text-app-text"
                >
                  <FileText className="h-4 w-4 text-app-muted" />
                  Mes documents
                </Link>
              </div>

              <div className="border-t border-app-border p-1.5">
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleLogout}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-red-600 transition hover:bg-red-500/10 dark:text-red-400"
                >
                  <LogOut className="h-4 w-4" />
                  Se déconnecter
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
