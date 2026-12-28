import React, { useEffect, useRef } from 'react';
import { Link, useLocation, useNavigationType } from 'react-router-dom';
import { LayoutGroup, MotionConfig, motion } from 'framer-motion';
import {
  BookOpen, Clock, FileText, LayoutDashboard, TrendingUp,
  User as UserIcon, X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { RobotIcon } from './RobotIcon';

interface BrandProps {
  onClick?: () => void;
}

export const Brand: React.FC<BrandProps> = ({ onClick }) => (
  <Link to="/dashboard" onClick={onClick} className="flex min-w-0 items-center">
    <img src="/logoclair.png" alt="InterviewAI Coach"
      className="h-11 w-auto max-w-full object-contain dark:hidden" />
    <img src="/logosombre.png" alt="InterviewAI Coach"
      className="hidden h-11 w-auto max-w-full object-contain dark:block" />
  </Link>
);

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
  { to: '/coach', label: 'Coach', icon: RobotIcon },
  { to: '/preparations', label: 'Préparations', icon: BookOpen },
  { to: '/documents', label: 'Documents', icon: FileText },
  { to: '/history', label: 'Historique', icon: Clock },
  { to: '/progress', label: 'Progression', icon: TrendingUp },
  { to: '/profile', label: 'Profil', icon: UserIcon },
];

/** Section principale correspondant directement à l'URL (ou à ses sous-chemins). */
const getDirectSection = (pathname: string): string | null => {
  const match = NAV_ITEMS.find(
    ({ to }) => pathname === to || pathname.startsWith(`${to}/`),
  );
  return match?.to ?? null;
};

/** Section logique par défaut des pages de détail sans entrée dédiée au menu. */
const getFallbackSection = (pathname: string): string | null => {
  if (pathname === '/sessions' || pathname.startsWith('/sessions/')) return '/history';
  if (pathname === '/interview' || pathname.startsWith('/interview/')) return '/preparations';
  return null;
};

const getInitials = (value?: string): string => {
  if (!value) return '?';
  const parts = value.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
};

interface SidebarProps {
  open: boolean;
  onClose: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ open, onClose }) => {
  const { user } = useAuth();
  const location = useLocation();
  const navigationType = useNavigationType();
  const directSection = getDirectSection(location.pathname);
  const lastDirectSectionRef = useRef<string | null>(directSection);

  useEffect(() => {
    if (directSection) lastDirectSectionRef.current = directSection;
  }, [directSection]);

  // Sur une page de détail, on conserve la section d'origine. Sur un accès
  // direct (rechargement, retour navigateur), on retombe sur la section logique.
  const fallbackSection = getFallbackSection(location.pathname);
  const activeSection =
    directSection ??
    (navigationType === 'POP'
      ? fallbackSection
      : lastDirectSectionRef.current ?? fallbackSection) ??
    '/dashboard';

  const displayName =
    user?.full_name ||
    [user?.first_name, user?.last_name].filter(Boolean).join(' ') ||
    user?.email ||
    'Mon compte';

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-sm lg:hidden dark:bg-black/60"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Navigation principale"
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-app-border bg-app-surface transition-transform duration-200 ease-out lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-app-border px-5">
          <Brand onClick={onClose} />
          <button type="button" onClick={onClose} aria-label="Fermer la navigation"
            className="ml-2 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-app-muted transition hover:bg-app-hover hover:text-app-text lg:hidden">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* reducedMotion="user" respecte le réglage système "réduire les animations" */}
        <MotionConfig reducedMotion="user">
          <LayoutGroup id="sidebar">
            {/* layoutScroll : garde l'animation juste même si le menu est défilé */}
            <motion.nav layoutScroll className="flex-1 space-y-1 overflow-y-auto px-3 py-5">
              <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-app-subtle">
                Espace de travail
              </p>
              {NAV_ITEMS.map(({ to, label, icon: Icon }) => {
                const isActive = activeSection === to;
                return (
                  <Link key={to} to={to} onClick={onClose}
                    aria-current={isActive ? 'page' : undefined}
                    className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-brand-500 ${
                      isActive
                        ? 'font-semibold text-brand-700 dark:text-brand-300'
                        : 'font-medium text-app-muted hover:bg-app-hover hover:text-app-text'
                    }`}>
                    {isActive && (
                      <motion.span layoutId="active-pill" aria-hidden="true"
                        className="absolute inset-0 bg-brand-500/15 dark:bg-brand-500/20"
                        style={{ borderRadius: 12 }}
                        transition={{ type: 'spring', stiffness: 420, damping: 34 }} />
                    )}
                    <Icon aria-hidden="true"
                      className={`relative z-10 h-[18px] w-[18px] shrink-0 transition-colors ${
                        isActive
                          ? 'text-brand-700 dark:text-brand-300'
                          : 'text-app-subtle group-hover:text-app-text-2'
                      }`} />
                    <span className="relative z-10">{label}</span>
                  </Link>
                );
              })}
            </motion.nav>
          </LayoutGroup>
        </MotionConfig>

        <div className="shrink-0 border-t border-app-border p-4">
          <div className="flex items-center gap-3 rounded-xl bg-app-surface-2 p-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-600 to-brand-300 text-xs font-semibold text-slate-950">
              {getInitials(displayName)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-app-text">{displayName}</p>
              <p className="truncate text-xs text-app-subtle">{user?.email}</p>
            </div>
          </div>
          <p className="mt-3 px-1 text-[11px] text-app-subtle">InterviewAI Coach · v1.0</p>
        </div>
      </aside>
    </>
  );
};