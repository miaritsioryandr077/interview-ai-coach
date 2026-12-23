import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  BookOpen,
  Clock,
  Eye,
  FileText,
  Loader2,
  Play,
  RefreshCw,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import { dashboardService } from '../services/dashboardService';
import { sessionService } from '../services/sessionService';
import { DashboardData } from '../types/dashboard';
import { SessionSummary } from '../types/session';

const CRITERIA_LABELS: Record<string, string> = {
  pertinence: 'Pertinence',
  structure: 'Structure',
  clarte: 'Clarté',
  vocabulaire: 'Vocabulaire',
};

const formatDate = (value?: string | null): string =>
  value
    ? new Date(value).toLocaleString('fr-FR', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : '—';

const formatScore = (value?: number | null): string =>
  value != null ? `${value}/10` : '—';

const StatusBadge: React.FC<{ status: SessionSummary['status'] }> = ({
  status,
}) => (
  <span
    className={`text-xs px-2 py-0.5 rounded-full ${
      status === 'in_progress'
        ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
        : 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
    }`}
  >
    {status === 'in_progress' ? 'En cours' : 'Terminée'}
  </span>
);

const StatCard: React.FC<{
  icon: React.ReactNode;
  label: string;
  value: string;
  hint?: string;
}> = ({ icon, label, value, hint }) => (
  <div className="bg-app-surface border border-app-border rounded-xl p-5">
    <div className="flex items-center gap-2 text-app-muted text-sm">
      <span className="text-brand-700 dark:text-brand-400">{icon}</span>
      {label}
    </div>
    <p className="text-2xl font-bold text-app-text mt-2">{value}</p>
    {hint && <p className="text-xs text-app-subtle mt-1">{hint}</p>}
  </div>
);

const SessionRow: React.FC<{
  session: SessionSummary;
  onResume: (session: SessionSummary) => void;
  onResults: (sessionId: number) => void;
}> = ({ session, onResume, onResults }) => (
  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-app-surface-2 border border-app-border rounded-xl p-4">
    <div className="space-y-1 min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-app-text font-medium truncate">
          {session.preparation_title}
        </p>
        <StatusBadge status={session.status} />
        {session.analyzed && (
          <span className="text-xs px-2 py-0.5 rounded-full bg-brand-500/20 text-brand-700 dark:text-brand-400">
            Analysée
          </span>
        )}
      </div>
      <p className="text-xs text-app-muted">
        {formatDate(session.started_at)} · {session.answered_count}/
        {session.total_questions} réponse(s)
      </p>
    </div>
    <div className="flex items-center gap-3 shrink-0">
      <span className="text-brand-700 dark:text-brand-400 font-semibold">
        {formatScore(session.overall_score)}
      </span>
      {session.status === 'in_progress' ? (
        <button
          onClick={() => onResume(session)}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-emerald-400"
        >
          <Play className="w-4 h-4" /> Reprendre
        </button>
      ) : (
        <button
          onClick={() => onResults(session.id)}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-600 hover:bg-brand-500 text-slate-950 rounded-lg text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-brand-400"
        >
          <Eye className="w-4 h-4" /> Résultats
        </button>
      )}
    </div>
  </div>
);

const DashboardSkeleton: React.FC = () => (
  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
    <div className="h-9 w-72 bg-app-surface rounded animate-pulse" />
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {Array.from({ length: 4 }).map((_, index) => (
        <div
          key={index}
          className="h-28 bg-app-surface border border-app-border rounded-xl animate-pulse"
        />
      ))}
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2 space-y-4">
        <div className="h-56 bg-app-surface border border-app-border rounded-xl animate-pulse" />
        <div className="h-56 bg-app-surface border border-app-border rounded-xl animate-pulse" />
      </div>
      <div className="space-y-4">
        <div className="h-56 bg-app-surface border border-app-border rounded-xl animate-pulse" />
        <div className="h-56 bg-app-surface border border-app-border rounded-xl animate-pulse" />
      </div>
    </div>
  </div>
);

export const Dashboard: React.FC = () => {
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState<Record<number, boolean>>({});

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const dashboard = await dashboardService.getDashboard();
      setData(dashboard);
    } catch (err: any) {
      setError(err.message || 'Impossible de charger le tableau de bord.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleResume = (session: SessionSummary) => {
    navigate(`/interview/${session.id}`);
  };

  const handleResults = (sessionId: number) => {
    navigate(`/sessions/${sessionId}/results`);
  };

  const handleStart = async (contextId: number) => {
    setStarting((prev) => ({ ...prev, [contextId]: true }));
    setError(null);
    try {
      const session = await sessionService.startSession(contextId);
      navigate(`/interview/${session.id}`);
    } catch (err: any) {
      setError(err.message || "Impossible de démarrer l'entretien.");
    } finally {
      setStarting((prev) => ({ ...prev, [contextId]: false }));
    }
  };

  if (loading) {
    return <DashboardSkeleton />;
  }

  if (error && !data) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <AlertCircle className="w-10 h-10 text-red-600 dark:text-red-400 mx-auto" />
        <h1 className="text-xl font-bold text-app-text">
          Impossible de charger le tableau de bord
        </h1>
        <p className="text-app-muted">{error}</p>
        <button
          onClick={load}
          className="inline-flex items-center gap-2 px-4 py-2 bg-brand-600 hover:bg-brand-500 text-slate-950 rounded-lg text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-brand-400"
        >
          <RefreshCw className="w-4 h-4" /> Réessayer
        </button>
      </div>
    );
  }

  if (!data) {
    return null;
  }

  const {
    counts,
    average_score,
    recent_sessions,
    preparations,
    in_progress_sessions,
    weakest_criteria,
  } = data;

  const isEmpty = counts.preparations === 0 && counts.sessions_total === 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold text-app-text">
            Tableau de bord
          </h1>
          <p className="text-app-muted mt-1">
            Vue d'ensemble de vos documents, préparations et entretiens.
          </p>
        </div>
        <Link
          to="/preparations"
          className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-brand-600 hover:bg-brand-500 text-slate-950 rounded-lg text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-brand-400"
        >
          <Sparkles className="w-4 h-4" /> Nouvelle préparation
        </Link>
      </header>

      {error && data && (
        <div
          role="alert"
          className="flex items-center gap-2 text-red-600 dark:text-red-400 text-sm bg-red-500/10 px-4 py-3 rounded-lg border border-red-500/20"
        >
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          {error}
        </div>
      )}

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          icon={<FileText className="w-4 h-4" />}
          label="Documents"
          value={String(counts.cv_documents + counts.job_offer_documents)}
          hint={`${counts.cv_documents} CV · ${counts.job_offer_documents} offre(s)`}
        />
        <StatCard
          icon={<BookOpen className="w-4 h-4" />}
          label="Préparations"
          value={String(counts.preparations)}
        />
        <StatCard
          icon={<Clock className="w-4 h-4" />}
          label="Sessions"
          value={String(counts.sessions_total)}
          hint={`${counts.sessions_completed} terminée(s) · ${counts.sessions_in_progress} en cours`}
        />
        <StatCard
          icon={<TrendingUp className="w-4 h-4" />}
          label="Score moyen"
          value={formatScore(average_score)}
          hint={`${counts.sessions_analyzed} session(s) analysée(s)`}
        />
      </section>

      {isEmpty ? (
        <section className="text-center py-16 bg-app-surface-2 border border-app-border rounded-xl">
          <Sparkles className="w-10 h-10 text-app-subtle mx-auto mb-3" />
          <p className="text-app-text-2 font-medium">
            Votre tableau de bord est encore vide.
          </p>
          <p className="text-app-subtle text-sm mt-1">
            Importez un CV et une offre d'emploi, puis créez votre première
            préparation pour démarrer un entretien.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 mt-5">
            <Link
              to="/documents"
              className="inline-flex items-center gap-2 px-4 py-2 bg-app-hover-strong hover:bg-app-border-strong text-app-text rounded-lg text-sm font-medium transition"
            >
              <FileText className="w-4 h-4" /> Importer des documents
            </Link>
            <Link
              to="/preparations"
              className="inline-flex items-center gap-2 px-4 py-2 bg-brand-600 hover:bg-brand-500 text-slate-950 rounded-lg text-sm font-medium transition"
            >
              <ArrowRight className="w-4 h-4" /> Créer une préparation
            </Link>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 min-w-0 space-y-6">
            {in_progress_sessions.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-xl font-bold text-app-text flex items-center gap-2">
                  <Play className="w-5 h-5 text-emerald-600 dark:text-emerald-400" /> Sessions à
                  reprendre
                </h2>
                {in_progress_sessions.map((session) => (
                  <SessionRow
                    key={session.id}
                    session={session}
                    onResume={handleResume}
                    onResults={handleResults}
                  />
                ))}
              </section>
            )}

            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold text-app-text flex items-center gap-2">
                  <Clock className="w-5 h-5 text-brand-700 dark:text-brand-400" /> Dernières
                  sessions
                </h2>
                <Link
                  to="/history"
                  className="text-sm text-brand-700 dark:text-brand-400 hover:text-brand-800 dark:hover:text-brand-300"
                >
                  Tout l'historique
                </Link>
              </div>
              {recent_sessions.length === 0 ? (
                <div className="bg-app-surface-2 border border-app-border rounded-xl p-6 text-sm text-app-muted">
                  Aucune session pour le moment. Choisissez une préparation
                  ci-contre pour commencer.
                </div>
              ) : (
                recent_sessions.map((session) => (
                  <SessionRow
                    key={session.id}
                    session={session}
                    onResume={handleResume}
                    onResults={handleResults}
                  />
                ))
              )}
            </section>
          </div>

          <div className="min-w-0 space-y-6">
            <section className="space-y-3">
              <h2 className="text-xl font-bold text-app-text flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-brand-700 dark:text-brand-400" /> Préparations
              </h2>
              {preparations.length === 0 ? (
                <div className="bg-app-surface-2 border border-app-border rounded-xl p-6 text-sm text-app-muted">
                  Aucune préparation.{' '}
                  <Link
                    to="/preparations"
                    className="text-brand-700 dark:text-brand-400 hover:text-brand-800 dark:hover:text-brand-300"
                  >
                    Créer la première
                  </Link>
                  .
                </div>
              ) : (
                preparations.map((preparation) => {
                  const inProgress = in_progress_sessions.find(
                    (session) => session.context_id === preparation.id,
                  );
                  return (
                    <div
                      key={preparation.id}
                      className="bg-app-surface border border-app-border rounded-xl p-4 space-y-3"
                    >
                      <div>
                        <p
                          className="text-app-text font-semibold line-clamp-2"
                          title={preparation.title}
                        >
                          {preparation.title}
                        </p>
                        <p
                          className="text-xs text-app-muted mt-0.5 truncate"
                          title={`${preparation.cv_filename ?? 'CV'} · ${preparation.job_filename ?? 'Offre'}`}
                        >
                          {preparation.cv_filename ?? 'CV'} ·{' '}
                          {preparation.job_filename ?? 'Offre'}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2 text-xs">
                        <span className="px-2 py-0.5 rounded bg-app-surface-2 text-app-text-2">
                          {preparation.questions_count} question(s)
                        </span>
                        <span className="px-2 py-0.5 rounded bg-app-surface-2 text-app-text-2">
                          {preparation.sessions_count} session(s)
                        </span>
                        {preparation.last_score != null && (
                          <span className="px-2 py-0.5 rounded bg-brand-500/20 text-brand-700 dark:text-brand-400">
                            Dernier score {preparation.last_score}/10
                          </span>
                        )}
                      </div>
                      {preparation.last_session_at && (
                        <p className="text-xs text-app-subtle">
                          Dernière session :{' '}
                          {formatDate(preparation.last_session_at)}
                        </p>
                      )}
                      {preparation.questions_count === 0 ? (
                        <Link
                          to="/preparations"
                          className="inline-flex items-center gap-1.5 text-sm text-brand-700 dark:text-brand-400 hover:text-brand-800 dark:hover:text-brand-300"
                        >
                          <Sparkles className="w-4 h-4" /> Générer les questions
                        </Link>
                      ) : inProgress ? (
                        <button
                          onClick={() => handleResume(inProgress)}
                          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-emerald-400"
                        >
                          <Play className="w-4 h-4" /> Reprendre
                        </button>
                      ) : (
                        <button
                          onClick={() => handleStart(preparation.id)}
                          disabled={starting[preparation.id]}
                          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 bg-brand-600 hover:bg-brand-500 text-slate-950 rounded-lg text-sm font-medium transition disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-brand-400"
                        >
                          {starting[preparation.id] ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Play className="w-4 h-4" />
                          )}
                          Commencer
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </section>

            <section className="space-y-3">
              <h2 className="text-xl font-bold text-app-text flex items-center gap-2">
                <Target className="w-5 h-5 text-amber-600 dark:text-amber-400" /> Critères à
                améliorer
              </h2>
              <div className="bg-app-surface border border-app-border rounded-xl p-4 space-y-3">
                {weakest_criteria.length === 0 ? (
                  <p className="text-sm text-app-muted">
                    Aucune analyse disponible pour le moment. Terminez un
                    entretien et lancez l'analyse pour identifier vos axes de
                    progression.
                  </p>
                ) : (
                  weakest_criteria.map((criterion) => (
                    <div key={criterion.criterion}>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-app-text-2">
                          {CRITERIA_LABELS[criterion.criterion] ??
                            criterion.criterion}
                        </span>
                        <span className="text-amber-600 dark:text-amber-400 font-medium">
                          {criterion.average_score}/10
                        </span>
                      </div>
                      <div className="mt-1 h-2 bg-app-surface-2 rounded-full overflow-hidden">
                        <div
                          className="h-2 bg-amber-500 rounded-full"
                          style={{
                            width: `${(criterion.average_score / 10) * 100}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))
                )}
                <Link
                  to="/progress"
                  className="inline-flex items-center gap-1.5 text-sm text-brand-700 dark:text-brand-400 hover:text-brand-800 dark:hover:text-brand-300 pt-1"
                >
                  <BarChart3 className="w-4 h-4" /> Voir ma progression
                </Link>
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;
