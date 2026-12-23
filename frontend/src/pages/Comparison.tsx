import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  GitCompare,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { dashboardService } from '../services/dashboardService';
import { SessionComparisonResponse } from '../types/session';

const CRITERIA = ['pertinence', 'structure', 'clarte', 'vocabulaire'] as const;
const CRITERIA_LABELS: Record<string, string> = {
  pertinence: 'Pertinence',
  structure: 'Structure',
  clarte: 'Clarté',
  vocabulaire: 'Vocabulaire',
};

const parseIds = (raw: string): number[] =>
  raw
    .split(',')
    .map((value) => value.trim())
    .filter((value) => value.length > 0)
    .map((value) => Number(value));

const formatDate = (value: string): string =>
  new Date(value).toLocaleString('fr-FR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

const bestValue = (values: Array<number | null>): number | null => {
  const numbers = values.filter((value): value is number => value != null);
  return numbers.length > 0 ? Math.max(...numbers) : null;
};

export const Comparison: React.FC = () => {
  const [searchParams] = useSearchParams();
  const rawIds = searchParams.get('ids') ?? '';
  const ids = useMemo(() => parseIds(rawIds), [rawIds]);
  const validSelection =
    ids.length >= 2 &&
    ids.length <= 4 &&
    ids.every((value) => Number.isInteger(value) && value > 0);

  const [data, setData] = useState<SessionComparisonResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!validSelection) {
      setLoading(false);
      setError('Sélectionnez entre 2 et 4 sessions à comparer.');
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    dashboardService
      .compareSessions(ids)
      .then((result) => {
        if (!cancelled) {
          setData(result);
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          setError(err.message || 'Impossible de charger la comparaison.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [rawIds, validSelection, ids]);

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-16 flex items-center justify-center gap-3 text-app-muted">
        <Loader2 className="w-6 h-6 animate-spin" />
        Chargement de la comparaison...
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <AlertCircle className="w-10 h-10 text-red-600 dark:text-red-400 mx-auto" />
        <h1 className="text-xl font-bold text-app-text">
          Comparaison impossible
        </h1>
        <p className="text-app-muted">{error}</p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/history"
            className="inline-flex items-center gap-2 px-4 py-2 bg-brand-600 hover:bg-brand-500 text-slate-950 rounded-lg text-sm font-medium transition"
          >
            <ArrowLeft className="w-4 h-4" /> Retour à l'historique
          </Link>
          {validSelection && (
            <button
              onClick={() => {
                setLoading(true);
                setError(null);
                dashboardService
                  .compareSessions(ids)
                  .then(setData)
                  .catch((err: any) =>
                    setError(
                      err.message || 'Impossible de charger la comparaison.',
                    ),
                  )
                  .finally(() => setLoading(false));
              }}
              className="inline-flex items-center gap-2 px-4 py-2 bg-app-hover-strong hover:bg-app-border-strong text-app-text rounded-lg text-sm font-medium transition"
            >
              <RefreshCw className="w-4 h-4" /> Réessayer
            </button>
          )}
        </div>
      </div>
    );
  }

  if (!data || data.items.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center text-app-muted">
        Aucune session à comparer.
      </div>
    );
  }

  const items = data.items;
  const scoreValues = items.map((item) => item.analysis?.overall_score ?? null);
  const bestScore = bestValue(scoreValues);

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-app-text flex items-center gap-2">
            <GitCompare className="w-7 h-7 text-brand-700 dark:text-brand-400" />
            Comparaison de sessions
          </h1>
          <p className="text-app-muted mt-1">
            {items.length} session(s) · les meilleures valeurs sont mises en
            évidence.
          </p>
        </div>
        <Link
          to="/history"
          className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-app-hover-strong hover:bg-app-border-strong text-app-text rounded-lg text-sm font-medium transition"
        >
          <ArrowLeft className="w-4 h-4" /> Retour à l'historique
        </Link>
      </header>

      <div className="overflow-x-auto bg-app-surface border border-app-border rounded-xl">
        <table className="w-full text-sm">
          <caption className="sr-only">
            Comparaison des scores globaux et par critère
          </caption>
          <thead>
            <tr className="border-b border-app-border">
              <th
                scope="col"
                className="text-left text-app-muted font-medium px-4 py-3 min-w-32"
              >
                Critère
              </th>
              {items.map((item) => (
                <th
                  key={item.session_id}
                  scope="col"
                  className="text-left text-app-text-2 font-medium px-4 py-3 min-w-48"
                >
                  <span className="block text-app-text">
                    {item.preparation_title}
                  </span>
                  <span className="block text-xs text-app-subtle mt-0.5">
                    {formatDate(item.started_at)}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-app-border">
              <th scope="row" className="text-left text-app-text-2 px-4 py-3">
                Score global
              </th>
              {items.map((item) => {
                const value = item.analysis?.overall_score ?? null;
                const isBest = value != null && value === bestScore;
                return (
                  <td key={item.session_id} className="px-4 py-3">
                    {value != null ? (
                      <span
                        className={
                          isBest
                            ? 'text-emerald-600 dark:text-emerald-400 font-bold'
                            : 'text-app-text font-semibold'
                        }
                      >
                        {value}/10
                      </span>
                    ) : (
                      <span className="text-app-subtle">Non analysée</span>
                    )}
                  </td>
                );
              })}
            </tr>

            {CRITERIA.map((criterion) => {
              const values = items.map(
                (item) =>
                  item.analysis?.criteria?.[criterion] ?? null,
              );
              const best = bestValue(values);
              return (
                <tr key={criterion} className="border-b border-app-border last:border-0">
                  <th scope="row" className="text-left text-app-text-2 px-4 py-3">
                    {CRITERIA_LABELS[criterion]}
                  </th>
                  {items.map((item, index) => {
                    const value = values[index];
                    const isBest = value != null && value === best;
                    return (
                      <td key={item.session_id} className="px-4 py-3">
                        {value != null ? (
                          <span
                            className={
                              isBest
                                ? 'text-emerald-600 dark:text-emerald-400 font-bold'
                                : 'text-app-text'
                            }
                          >
                            {value}/10
                          </span>
                        ) : (
                          <span className="text-app-subtle">—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}

            <tr>
              <th scope="row" className="text-left text-app-text-2 px-4 py-3">
                Statut
              </th>
              {items.map((item) => (
                <td key={item.session_id} className="px-4 py-3">
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full ${
                      item.status === 'in_progress'
                        ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                        : 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {item.status === 'in_progress' ? 'En cours' : 'Terminée'}
                  </span>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      {items.some((item) => item.analysis == null) && (
        <p className="text-sm text-app-muted">
          Les sessions sans analyse sont incluses avec la mention « Non
          analysée ». Lancez l'analyse depuis les résultats d'une session pour
          la comparer sur les critères.
        </p>
      )}
    </div>
  );
};

export default Comparison;
