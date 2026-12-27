import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  BookOpen,
  Briefcase,
  ChevronDown,
  Clock,
  FileText,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  MessageSquare,
  Search,
  TrendingUp,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { searchService, SearchIndexData } from '../services/searchService';
import { ThemeToggle } from './ThemeToggle';

const SEARCH_CACHE_TTL_MS = 30_000;

type IconComponent = React.ComponentType<{ className?: string }>;

interface SearchPage {
  label: string;
  description: string;
  to: string;
  keywords: string;
  icon: IconComponent;
}

const SEARCH_PAGES: SearchPage[] = [
  {
    label: 'Tableau de bord',
    description: "Vue d'ensemble de votre espace",
    to: '/dashboard',
    keywords: 'accueil dashboard vue ensemble statistiques',
    icon: LayoutDashboard,
  },
  {
    label: 'Coach Léo',
    description: 'Discuter avec Léo à partir de vos documents',
    to: '/coach',
    keywords: 'coach leo chat conversation ia rag question reponse entretien',
    icon: MessageSquare,
  },
  {
    label: 'Préparations',
    description: 'CV, offres et questions générées',
    to: '/preparations',
    keywords: 'preparation preparations entretien cv offre questions',
    icon: BookOpen,
  },
  {
    label: 'Documents',
    description: 'Gérer vos CV et offres d’emploi',
    to: '/documents',
    keywords: 'document documents cv offre emploi pdf fichier upload',
    icon: FileText,
  },
  {
    label: 'Historique',
    description: 'Retrouver et comparer vos entretiens',
    to: '/history',
    keywords: 'historique sessions entretiens resultats comparaison',
    icon: Clock,
  },
  {
    label: 'Progression',
    description: 'Suivre vos scores et votre évolution',
    to: '/progress',
    keywords: 'progression statistiques scores evolution performances',
    icon: TrendingUp,
  },
  {
    label: 'Profil',
    description: 'Gérer vos informations personnelles',
    to: '/profile',
    keywords: 'profil compte parametres utilisateur',
    icon: UserIcon,
  },
];

interface SearchResult {
  id: string;
  label: string;
  description: string;
  to: string;
  icon: IconComponent;
}

interface SearchGroup {
  id: string;
  label: string;
  items: SearchResult[];
}

const normalizeSearchText = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const formatSearchDate = (value?: string | null): string =>
  value
    ? new Date(value).toLocaleDateString('fr-FR', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '';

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
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchData, setSearchData] = useState<SearchIndexData | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const searchRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchDataRef = useRef<SearchIndexData | null>(null);
  const searchLoadedAtRef = useRef(0);
  const searchRequestInFlightRef = useRef(false);

  const isMac =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

  const loadSearchData = useCallback(async (force = false) => {
    if (searchRequestInFlightRef.current) return;

    const isFresh =
      searchDataRef.current !== null &&
      Date.now() - searchLoadedAtRef.current < SEARCH_CACHE_TTL_MS;
    if (!force && isFresh) return;

    searchRequestInFlightRef.current = true;
    setSearchLoading(true);
    setSearchError(null);

    try {
      const result = await searchService.getSearchIndex();
      searchDataRef.current = result;
      searchLoadedAtRef.current = Date.now();
      setSearchData(result);
    } catch (err: any) {
      if (!searchDataRef.current) {
        setSearchError(
          err?.message || 'Impossible de charger les données de recherche.',
        );
      }
    } finally {
      searchRequestInFlightRef.current = false;
      setSearchLoading(false);
    }
  }, []);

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

  useEffect(() => {
    if (!searchOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        searchRef.current &&
        !searchRef.current.contains(event.target as Node)
      ) {
        setSearchOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [searchOpen]);

  useEffect(() => {
    window.addEventListener('keydown', handleGlobalShortcut);
    return () => {
      window.removeEventListener('keydown', handleGlobalShortcut);
    };

    function handleGlobalShortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setMenuOpen(false);
        setSearchOpen(true);
        void loadSearchData();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }
    }
  }, [loadSearchData]);

  useEffect(() => {
    setMenuOpen(false);
    setSearchOpen(false);
  }, [location.pathname, location.search]);

  const queryTokens = useMemo(
    () =>
      normalizeSearchText(searchQuery).split(' ').filter(Boolean),
    [searchQuery],
  );
  const queryIsEmpty = queryTokens.length === 0;

  const matchesQuery = useCallback(
    (...values: Array<string | null | undefined>): boolean => {
      if (queryTokens.length === 0) return true;
      const haystack = normalizeSearchText(values.filter(Boolean).join(' '));
      return queryTokens.every((token) => haystack.includes(token));
    },
    [queryTokens],
  );

  const groups = useMemo<SearchGroup[]>(() => {
    if (queryIsEmpty) {
      return [
        {
          id: 'pages',
          label: 'Accès rapide',
          items: SEARCH_PAGES.map((page) => ({
            id: `page-${page.to}`,
            label: page.label,
            description: page.description,
            to: page.to,
            icon: page.icon,
          })),
        },
      ];
    }

    const nextGroups: SearchGroup[] = [];

    const pageResults = SEARCH_PAGES.filter((page) =>
      matchesQuery(page.label, page.description, page.keywords),
    )
      .slice(0, 3)
      .map<SearchResult>((page) => ({
        id: `page-${page.to}`,
        label: page.label,
        description: page.description,
        to: page.to,
        icon: page.icon,
      }));
    if (pageResults.length > 0) {
      nextGroups.push({ id: 'pages', label: 'Pages', items: pageResults });
    }

    if (searchData) {
      const preparationResults = searchData.preparations
        .filter((preparation) =>
          matchesQuery(
            preparation.job?.original_filename,
            preparation.cv?.original_filename,
            preparation.notes,
            `préparation ${preparation.id}`,
            `preparation #${preparation.id}`,
          ),
        )
        .slice(0, 4)
        .map<SearchResult>((preparation) => {
          const jobFilename = preparation.job?.original_filename;
          const cvFilename = preparation.cv?.original_filename;
          const label =
            jobFilename || cvFilename || `Préparation #${preparation.id}`;
          const description = jobFilename
            ? cvFilename
              ? `CV : ${cvFilename}`
              : `Préparation #${preparation.id}`
            : `Préparation #${preparation.id}`;

          return {
            id: `preparation-${preparation.id}`,
            label,
            description,
            to: `/preparations?context=${preparation.id}`,
            icon: BookOpen,
          };
        });
      if (preparationResults.length > 0) {
        nextGroups.push({
          id: 'preparations',
          label: 'Préparations',
          items: preparationResults,
        });
      }

      const documentResults = searchData.documents
        .filter((document) => {
          const typeLabel =
            document.document_type === 'cv' ? 'CV' : "Offre d'emploi";
          return matchesQuery(
            document.original_filename,
            typeLabel,
            document.extracted_text,
          );
        })
        .slice(0, 4)
        .map<SearchResult>((document) => {
          const typeLabel =
            document.document_type === 'cv' ? 'CV' : "Offre d'emploi";
          return {
            id: `document-${document.id}`,
            label: document.original_filename,
            description: `${typeLabel} · ${formatSearchDate(document.uploaded_at)}`,
            to: `/documents?document=${document.id}`,
            icon: document.document_type === 'cv' ? FileText : Briefcase,
          };
        });
      if (documentResults.length > 0) {
        nextGroups.push({
          id: 'documents',
          label: 'Documents',
          items: documentResults,
        });
      }

      const sessionResults = searchData.sessions
        .filter((session) => {
          const statusLabel =
            session.status === 'in_progress' ? 'En cours' : 'Terminée';
          return matchesQuery(
            session.preparation_title,
            statusLabel,
            `session ${session.id}`,
            `#${session.id}`,
            formatSearchDate(session.started_at),
          );
        })
        .slice(0, 5)
        .map<SearchResult>((session) => {
          const statusLabel =
            session.status === 'in_progress' ? 'En cours' : 'Terminée';
          const score =
            session.overall_score != null
              ? ` · ${session.overall_score}/10`
              : '';
          return {
            id: `session-${session.id}`,
            label: session.preparation_title,
            description: `${statusLabel} · ${formatSearchDate(session.started_at)}${score}`,
            to:
              session.status === 'in_progress'
                ? `/interview/${session.id}`
                : `/sessions/${session.id}/results`,
            icon: Clock,
          };
        });
      if (sessionResults.length > 0) {
        nextGroups.push({
          id: 'sessions',
          label: 'Entretiens',
          items: sessionResults,
        });
      }
    }

    return nextGroups;
  }, [matchesQuery, queryIsEmpty, searchData]);

  const flatResults = useMemo(
    () => groups.flatMap((group) => group.items),
    [groups],
  );
  const resultIndexById = useMemo(
    () => new Map(flatResults.map((item, index) => [item.id, index])),
    [flatResults],
  );

  useEffect(() => {
    setActiveIndex((current) => {
      if (flatResults.length === 0) return 0;
      return current >= flatResults.length ? 0 : current;
    });
  }, [flatResults.length]);

  useEffect(() => {
    if (!searchOpen) return;
    document
      .getElementById(`topbar-search-option-${activeIndex}`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, searchOpen, flatResults.length, searchData]);

  const handleLogout = () => {
    setMenuOpen(false);
    logout();
    navigate('/login');
  };

  const selectResult = (result: SearchResult) => {
    setSearchOpen(false);
    setSearchQuery('');
    setActiveIndex(0);
    searchInputRef.current?.blur();
    navigate(result.to);
  };

  const handleSearchFocus = () => {
    setMenuOpen(false);
    setSearchOpen(true);
    void loadSearchData();
  };

  const handleSearchChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setSearchQuery(event.target.value);
    setActiveIndex(0);
    setSearchOpen(true);
    if (!searchDataRef.current) {
      void loadSearchData();
    }
  };

  const clearSearch = () => {
    setSearchQuery('');
    setActiveIndex(0);
    searchInputRef.current?.focus();
  };

  const handleSearchKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement>,
  ) => {
    if (event.nativeEvent.isComposing) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      setSearchOpen(false);
      setSearchQuery('');
      setActiveIndex(0);
      searchInputRef.current?.blur();
      return;
    }

    if (!searchOpen) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        setSearchOpen(true);
        void loadSearchData();
      }
      return;
    }

    if (event.key === 'ArrowDown' && flatResults.length > 0) {
      event.preventDefault();
      setActiveIndex((current) => (current + 1) % flatResults.length);
      return;
    }

    if (event.key === 'ArrowUp' && flatResults.length > 0) {
      event.preventDefault();
      setActiveIndex((current) =>
        current <= 0 ? flatResults.length - 1 : current - 1,
      );
      return;
    }

    if (event.key === 'Enter') {
      const result = flatResults[activeIndex];
      if (result) {
        event.preventDefault();
        selectResult(result);
      }
    }
  };

  const hasResults = flatResults.length > 0;
  const showEmptyState =
    !queryIsEmpty && !searchLoading && !searchError && !hasResults;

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

      {/* Recherche globale dans les préparations, documents et entretiens. */}
      <div ref={searchRef} className="relative min-w-0 w-full max-w-md">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-app-subtle"
        />
        <input
          ref={searchInputRef}
          type="search"
          value={searchQuery}
          onChange={handleSearchChange}
          onFocus={handleSearchFocus}
          onKeyDown={handleSearchKeyDown}
          placeholder="Rechercher..."
          aria-label="Rechercher dans votre espace"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={searchOpen}
          aria-controls="topbar-search-results"
          aria-activedescendant={
            searchOpen && hasResults
              ? `topbar-search-option-${activeIndex}`
              : undefined
          }
          aria-keyshortcuts="Control+K Meta+K"
          autoComplete="off"
          className={`h-10 w-full rounded-xl border border-app-border bg-app-surface-2 pl-9 text-sm text-app-text outline-none transition placeholder:text-app-subtle focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 [&::-webkit-search-cancel-button]:hidden ${
            searchQuery ? 'pr-10' : 'pr-10 sm:pr-16'
          }`}
        />

        {searchQuery ? (
          <button
            type="button"
            onClick={clearSearch}
            aria-label="Effacer la recherche"
            className="absolute right-2.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-app-subtle transition hover:bg-app-hover hover:text-app-text"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : (
          <span className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded-md border border-app-border bg-app-surface px-1.5 py-0.5 text-[10px] font-medium text-app-subtle sm:inline-block">
            {isMac ? '⌘K' : 'Ctrl K'}
          </span>
        )}

        {searchOpen && (
          <div
            id="topbar-search-results"
            role="listbox"
            aria-label="Résultats de recherche"
            className="fixed left-3 right-3 top-[4.5rem] z-50 max-h-[min(70vh,32rem)] overflow-y-auto rounded-2xl border border-app-border bg-app-surface p-1.5 shadow-xl shadow-slate-900/10 dark:shadow-black/40 lg:absolute lg:left-0 lg:right-0 lg:top-full lg:mt-2"
          >
            {searchError && !searchData && (
              <div className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs text-red-600 dark:text-red-400">
                <span className="flex min-w-0 items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{searchError}</span>
                </span>
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => void loadSearchData(true)}
                  className="shrink-0 rounded-md px-2 py-1 font-medium text-app-text underline-offset-2 hover:bg-app-hover hover:underline"
                >
                  Réessayer
                </button>
              </div>
            )}

            {searchLoading && (
              <div className="flex items-center gap-2 px-3 py-2 text-xs text-app-muted">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Chargement de votre espace...
              </div>
            )}

            {groups.map((group) => (
              <div
                key={group.id}
                role="group"
                aria-labelledby={`topbar-search-group-${group.id}`}
                className="py-0.5"
              >
                <p
                  id={`topbar-search-group-${group.id}`}
                  className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-app-subtle"
                >
                  {group.label}
                </p>
                {group.items.map((item) => {
                  const index = resultIndexById.get(item.id) ?? 0;
                  const active = index === activeIndex;
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      id={`topbar-search-option-${index}`}
                      type="button"
                      role="option"
                      aria-selected={active}
                      tabIndex={-1}
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => selectResult(item)}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                        active
                          ? 'bg-app-hover-strong text-app-text'
                          : 'text-app-text-2 hover:bg-app-hover'
                      }`}
                    >
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition ${
                          active
                            ? 'bg-brand-500/20 text-brand-700 dark:text-brand-300'
                            : 'bg-app-surface-2 text-app-muted'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {item.label}
                        </span>
                        <span className="block truncate text-xs text-app-muted">
                          {item.description}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}

            {showEmptyState && (
              <div className="px-4 py-8 text-center">
                <Search
                  aria-hidden="true"
                  className="mx-auto h-7 w-7 text-app-subtle"
                />
                <p className="mt-3 text-sm font-medium text-app-text">
                  Aucun résultat pour « {searchQuery.trim()} »
                </p>
                <p className="mt-1 text-xs text-app-muted">
                  Essayez un nom de fichier, une compétence ou une page.
                </p>
              </div>
            )}

            {queryIsEmpty && (
              <div className="mt-1 flex items-center gap-2 border-t border-app-border px-3 py-2.5 text-xs text-app-subtle">
                <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Tapez pour rechercher dans vos préparations, documents et
                entretiens.
              </div>
            )}

            {!queryIsEmpty && hasResults && (
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-app-border px-3 py-2 text-[11px] text-app-subtle">
                <span className="flex items-center gap-1">
                  <kbd className="rounded border border-app-border bg-app-surface-2 px-1 font-sans">
                    ↑
                  </kbd>
                  <kbd className="rounded border border-app-border bg-app-surface-2 px-1 font-sans">
                    ↓
                  </kbd>
                  naviguer
                </span>
                <span className="flex items-center gap-1">
                  <kbd className="rounded border border-app-border bg-app-surface-2 px-1 font-sans">
                    ↵
                  </kbd>
                  ouvrir
                </span>
                <span className="flex items-center gap-1">
                  <kbd className="rounded border border-app-border bg-app-surface-2 px-1 font-sans">
                    Échap
                  </kbd>
                  fermer
                </span>
              </div>
            )}
          </div>
        )}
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
