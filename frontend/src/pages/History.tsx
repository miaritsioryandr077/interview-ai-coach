import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Filter,
  GitCompare,
  Loader2,
  Play,
  PlusCircle,
  RefreshCw,
} from 'lucide-react';
import { dashboardService } from '../services/dashboardService';
import { contextService } from '../services/contextService';
import { sessionService } from '../services/sessionService';
import { Context } from '../types/context';
import {
  SessionListResponse,
  SessionSort,
  SessionSummary,
  SortOrder,
} from '../types/session';

const DEFAULT_LIMIT = 20;

const formatDate = (value?: string | null): string =>
  value
    ? new Date(value).toLocaleString('fr-FR', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : '—';

const formatScore = (value?: number | null): string =>
  value != null ? `${value}/10` : '—';

const statusLabel = (status: SessionSummary['status']): string =>
  status === 'in_progress' ? 'En cours' : 'Terminée';

export const History: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const status = searchParams.get('status') ?? '';
  const contextId = searchParams.get('context_id') ?? '';
  const analyzed = searchParams.get('analyzed') ?? '';
  const dateFrom = searchParams.get('date_from') ?? '';
  const dateTo = searchParams.get('date_to') ?? '';
  const sort = (searchParams.get('sort') as SessionSort | null) ?? 'started_at';
  const order = (searchParams.get('order') as SortOrder | null) ?? 'desc';
  const limit = Number(searchParams.get('limit')) || DEFAULT_LIMIT;
  const offset = Number(searchParams.get('offset')) || 0;

  const [data, setData] = useState<SessionListResponse | null>(null);
  const [contexts, setContexts] = useState<Context[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState<Record<number, boolean>>({});
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  useEffect(() => {
    contextService
      .getMyContexts()
      .then(setContexts)
      .catch(() => setContexts([]));
  }, []);

  const loadSessions = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const result = await dashboardService.getSessions({
        limit,
        offset,
        status:
          status === 'in_progress' || status === 'completed'
            ? status
            : undefined,
        context_id: contextId ? Number(contextId) : undefined,
        analyzed: analyzed === 'true' ? true : analyzed === 'false' ? false : undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        sort,
        order,
      });
      setData(result);
    } catch (err: any) {
      setError(err.message || "Impossible de charger l'historique.");
    } finally {
      setLoading(false);
    }
  }, [limit, offset, status, contextId, analyzed, dateFrom, dateTo, sort, order]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) {
      next.set(key, value);
    } else {
      next.delete(key);
    }
    next.delete('offset');
    setSelectedIds([]);
    setSearchParams(next);
  };

  const goToOffset = (newOffset: number) => {
    const next = new URLSearchParams(searchParams);
    if (newOffset > 0) {
      next.set('offset', String(newOffset));
    } else {
      next.delete('offset');
    }
    setSelectedIds([]);
    setSearchParams(next);
  };

  const resetFilters = () => {
    setSelectedIds([]);
    setSearchParams(new URLSearchParams());
  };

  const toggleSelected = (sessionId: number) => {
    setSelectedIds((previous) => {
      if (previous.includes(sessionId)) {
        return previous.filter((id) => id !== sessionId);
      }
      if (previous.length >= 4) {
        return previous;
      }
      return [...previous, sessionId];
    });
  };

  const handleNewSession = async (sessionContextId: number) => {
    setStarting((previous) => ({ ...previous, [sessionContextId]: true }));
    setError(null);
    try {
      const session = await sessionService.startSession(sessionContextId);
      navigate(`/interview/${session.id}`);
    } catch (err: any) {
      setError(err.message || 'Impossible de démarrer une nouvelle simulation.');
    } finally {
      setStarting((previous) => ({ ...previous, [sessionContextId]: false }));
    }
  };

  const total = data?.total ?? 0;
  const currentLimit = data?.limit ?? limit;
  const currentOffset = data?.offset ?? offset;
  const pageStart = total === 0 ? 0 : currentOffset + 1;
  const pageEnd = Math.min(currentOffset + currentLimit, total);
  const canCompare = selectedIds.length >= 2 && selectedIds.length <= 4;

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-app-text flex items-center gap-2">
            <Clock className="w-7 h-7 text-brand-700 dark:text-brand-400" />
            Historique des entretiens
          </h1>
          <p className="text-app-muted mt-1">
            Filtrez, triez et comparez vos simulations. Les filtres sont
            conservés dans l'URL.
          </p>
        </div>
        <Link
          to="/dashboard"
          className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-app-hover-strong hover:bg-app-border-strong text-app-text rounded-lg text-sm font-medium transition"
        >
          <ArrowLeft className="w-4 h-4" /> Tableau de bord
        </Link>
      </header>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 text-red-600 dark:text-red-400 bg-red-500/10 dark:bg-red-950/30 border border-red-300/70 dark:border-red-900/50 rounded-lg px-4 py-3"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="w-5 h-5" />
            {error}
          </span>
          <button
            onClick={loadSessions}
            className="inline-flex items-center gap-1.5 text-sm text-red-600 dark:text-red-300 hover:text-red-700 dark:hover:text-red-200"
          >
            <RefreshCw className="w-4 h-4" /> Réessayer
          </button>
        </div>
      )}

      <section className="bg-app-surface border border-app-border rounded-xl p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-app-text font-semibold flex items-center gap-2">
            <Filter className="w-4 h-4 text-brand-700 dark:text-brand-400" /> Filtres
          </h2>
          <button
            onClick={resetFilters}
            className="text-sm text-app-muted hover:text-app-text"
          >
            Réinitialiser
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label
              htmlFor="filter-status"
              className="block text-xs text-app-muted mb-1"
            >
              Statut
            </label>
            <select
              id="filter-status"
              value={status}
              onChange={(event) => setFilter('status', event.target.value)}
              className="w-full bg-app-input border border-app-border rounded-lg px-3 py-2 text-sm text-app-text focus:border-brand-500 outline-none"
            >
              <option value="">Tous</option>
              <option value="in_progress">En cours</option>
              <option value="completed">Terminée</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-context"
              className="block text-xs text-app-muted mb-1"
            >
              Préparation
            </label>
            <select
              id="filter-context"
              value={contextId}
              onChange={(event) => setFilter('context_id', event.target.value)}
              className="w-full bg-app-input border border-app-border rounded-lg px-3 py-2 text-sm text-app-text focus:border-brand-500 outline-none"
            >
              <option value="">Toutes</option>
              {contexts.map((context) => (
                <option key={context.id} value={context.id}>
                  {context.job?.original_filename ?? `Préparation #${context.id}`}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-analyzed"
              className="block text-xs text-app-muted mb-1"
            >
              Analysée
            </label>
            <select
              id="filter-analyzed"
              value={analyzed}
              onChange={(event) => setFilter('analyzed', event.target.value)}
              className="w-full bg-app-input border border-app-border rounded-lg px-3 py-2 text-sm text-app-text focus:border-brand-500 outline-none"
            >
              <option value="">Toutes</option>
              <option value="true">Oui</option>
              <option value="false">Non</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-date-from"
              className="block text-xs text-app-muted mb-1"
            >
              Du
            </label>
            <input
              id="filter-date-from"
              type="date"
              value={dateFrom}
              onChange={(event) => setFilter('date_from', event.target.value)}
              className="w-full bg-app-input border border-app-border rounded-lg px-3 py-2 text-sm text-app-text focus:border-brand-500 outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="filter-date-to"
              className="block text-xs text-app-muted mb-1"
            >
              Au
            </label>
            <input
              id="filter-date-to"
              type="date"
              value={dateTo}
              onChange={(event) => setFilter('date_to', event.target.value)}
              className="w-full bg-app-input border border-app-border rounded-lg px-3 py-2 text-sm text-app-text focus:border-brand-500 outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="filter-sort"
                className="block text-xs text-app-muted mb-1"
              >
                Trier par
              </label>
              <select
                id="filter-sort"
                value={sort}
                onChange={(event) => setFilter('sort', event.target.value)}
                className="w-full bg-app-input border border-app-border rounded-lg px-3 py-2 text-sm text-app-text focus:border-brand-500 outline-none"
              >
                <option value="started_at">Date</option>
                <option value="score">Score</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="filter-order"
                className="block text-xs text-app-muted mb-1"
              >
                Ordre
              </label>
              <select
                id="filter-order"
                value={order}
                onChange={(event) => setFilter('order', event.target.value)}
                className="w-full bg-app-input border border-app-border rounded-lg px-3 py-2 text-sm text-app-text focus:border-brand-500 outline-none"
              >
                <option value="desc">Décroissant</option>
                <option value="asc">Croissant</option>
              </select>
            </div>
          </div>
        </div>
      </section>

      {loading ? (
        <div className="space-y-3" aria-busy="true">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="h-24 bg-app-surface border border-app-border rounded-xl animate-pulse"
            />
          ))}
        </div>
      ) : !data || data.items.length === 0 ? (
        <div className="text-center py-16 bg-app-surface-2 border border-app-border rounded-xl">
          <Clock className="w-10 h-10 text-app-subtle mx-auto mb-3" />
          <p className="text-app-text-2 font-medium">
            Aucun entretien ne correspond à ces filtres.
          </p>
          <p className="text-app-subtle text-sm mt-1">
            Modifiez les filtres ou lancez une nouvelle simulation depuis une
            préparation.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 mt-5">
            <button
              onClick={resetFilters}
              className="inline-flex items-center gap-2 px-4 py-2 bg-app-hover-strong hover:bg-app-border-strong text-app-text rounded-lg text-sm font-medium transition"
            >
              <RefreshCw className="w-4 h-4" /> Réinitialiser les filtres
            </button>
            <Link
              to="/preparations"
              className="inline-flex items-center gap-2 px-4 py-2 bg-brand-600 hover:bg-brand-500 text-slate-950 rounded-lg text-sm font-medium transition"
            >
              <PlusCircle className="w-4 h-4" /> Voir les préparations
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <p className="text-sm text-app-muted">
              {pageStart}–{pageEnd} sur {total} session(s)
              {selectedIds.length > 0 &&
                ` · ${selectedIds.length} sélectionnée(s)`}
            </p>
            <button
              onClick={() =>
                navigate(`/history/compare?ids=${selectedIds.join(',')}`)
              }
              disabled={!canCompare}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-brand-600 hover:bg-brand-500 text-slate-950 rounded-lg text-sm font-medium transition disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-brand-400"
            >
              <GitCompare className="w-4 h-4" />
              Comparer ({selectedIds.length}/4)
            </button>
          </div>

          <div className="space-y-3">
            {data.items.map((session) => {
              const isSelected = selectedIds.includes(session.id);
              const selectionFull = selectedIds.length >= 4 && !isSelected;
              return (
                <div
                  key={session.id}
                  className={`bg-app-surface border rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-4 ${
                    isSelected ? 'border-brand-500/60' : 'border-app-border'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleSelected(session.id)}
                    disabled={selectionFull}
                    aria-label={`Sélectionner la session ${session.id}`}
                    className="h-4 w-4 shrink-0 accent-brand-600 focus:ring-brand-400"
                  />

                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-app-text font-semibold truncate">
                        {session.preparation_title}
                      </p>
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full ${
                          session.status === 'in_progress'
                            ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                            : 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {statusLabel(session.status)}
                      </span>
                      {session.analyzed && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-brand-500/20 text-brand-700 dark:text-brand-400">
                          Analysée
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-app-muted">
                      {formatDate(session.started_at)}
                      {session.ended_at
                        ? ` · Terminée le ${formatDate(session.ended_at)}`
                        : ''}
                    </p>
                    <p className="text-xs text-app-subtle">
                      {session.total_questions} question(s) ·{' '}
                      {session.answered_count} réponse(s) · Score{' '}
                      {formatScore(session.overall_score)}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2 shrink-0">
                    {session.status === 'in_progress' ? (
                      <button
                        onClick={() => navigate(`/interview/${session.id}`)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-emerald-400"
                      >
                        <Play className="w-4 h-4" /> Reprendre
                      </button>
                    ) : (
                      <button
                        onClick={() =>
                          navigate(`/sessions/${session.id}/results`)
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-brand-600 hover:bg-brand-500 text-slate-950 rounded-lg text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-brand-400"
                      >
                        <Eye className="w-4 h-4" /> Résultats
                      </button>
                    )}
                    <button
                      onClick={() => handleNewSession(session.context_id)}
                      disabled={starting[session.context_id]}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-app-hover-strong hover:bg-app-border-strong text-app-text rounded-lg text-sm font-medium transition disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-gray-400"
                    >
                      {starting[session.context_id] ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <PlusCircle className="w-4 h-4" />
                      )}
                      Nouvelle simulation
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <nav
            className="flex items-center justify-between gap-3 pt-2"
            aria-label="Pagination de l'historique"
          >
            <button
              onClick={() => goToOffset(Math.max(0, currentOffset - currentLimit))}
              disabled={currentOffset === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-app-surface hover:bg-app-border-strong text-app-text rounded-lg text-sm font-medium transition disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-brand-400"
            >
              <ChevronLeft className="w-4 h-4" /> Précédent
            </button>
            <p className="text-sm text-app-muted">
              Page {Math.floor(currentOffset / currentLimit) + 1} sur{' '}
              {Math.max(1, Math.ceil(total / currentLimit))}
            </p>
            <button
              onClick={() => goToOffset(currentOffset + currentLimit)}
              disabled={currentOffset + currentLimit >= total}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-app-surface hover:bg-app-border-strong text-app-text rounded-lg text-sm font-medium transition disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-brand-400"
            >
              Suivant <ChevronRight className="w-4 h-4" />
            </button>
          </nav>
        </>
      )}

      {selectedIds.length > 0 && selectedIds.length < 2 && (
        <p className="text-xs text-app-subtle flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4" /> Sélectionnez au moins 2
          sessions (4 maximum) pour lancer une comparaison.
        </p>
      )}
    </div>
  );
};

export default History;
