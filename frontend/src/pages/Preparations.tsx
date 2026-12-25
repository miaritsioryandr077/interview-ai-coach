import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Document } from '../types/document';
import { Context } from '../types/context';
import { InterviewSession as InterviewSessionData } from '../types/session';
import { Question } from '../types/question';
import { documentService } from '../services/documentService';
import { contextService } from '../services/contextService';
import { sessionService } from '../services/sessionService';
import { progressService } from '../services/progressService';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Loader2,
  Play,
  PlusCircle,
  Sparkles,
} from 'lucide-react';

/**
 * Page de gestion des préparations.
 *
 * Le tableau de bord est désormais une vue d'ensemble (un seul appel API).
 * La création d'une préparation et la génération des questions vivent ici,
 * car elles nécessitent la liste des documents et plusieurs actions.
 */
export const Preparations: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const highlightedContextId = Number(searchParams.get('context')) || null;
  const [starting, setStarting] = useState<Record<number, boolean>>({});
  const [cvs, setCvs] = useState<Document[]>([]);
  const [jobs, setJobs] = useState<Document[]>([]);
  const [contexts, setContexts] = useState<Context[]>([]);
  const [questionsMap, setQuestionsMap] = useState<Record<number, Question[]>>({});
  const [sessionsMap, setSessionsMap] = useState<Record<number, InterviewSessionData>>({});
  const [progressMap, setProgressMap] = useState<Record<number, any>>({});
  const [generating, setGenerating] = useState<Record<number, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  const [selectedCv, setSelectedCv] = useState<string>('');
  const [selectedJob, setSelectedJob] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const docs = await documentService.getMyDocuments();
        setCvs(docs.filter((d) => d.document_type === 'cv'));
        setJobs(docs.filter((d) => d.document_type === 'job_offer'));

        const ctxs = await contextService.getMyContexts();
        setContexts(ctxs);

        try {
          const sessions = await sessionService.getMySessions();
          const smap: Record<number, InterviewSessionData> = {};
          for (const s of sessions) {
            if (s.status === 'in_progress') {
              if (
                !smap[s.context_id] ||
                new Date(s.started_at) > new Date(smap[s.context_id].started_at)
              ) {
                smap[s.context_id] = s;
              }
            }
          }
          setSessionsMap(smap);
        } catch {
          // Non bloquant.
        }

        const qMap: Record<number, Question[]> = {};
        for (const ctx of ctxs) {
          try {
            const qs = await contextService.getContextQuestions(ctx.id);
            const containsMockQuestion = qs.some((q) => q.text.startsWith('[Mock]'));
            if (qs.length > 0 && !containsMockQuestion) {
              qMap[ctx.id] = qs;
            }
          } catch {
            // Les questions ne sont pas encore générées.
          }
        }
        setQuestionsMap(qMap);

        const pMap: Record<number, any> = {};
        await Promise.all(
          ctxs.map(async (ctx) => {
            try {
              const p = await progressService.getPreparationProgress(ctx.id);
              pMap[ctx.id] = p;
            } catch {
              // Ignoré : la progression est un bonus.
            }
          }),
        );
        setProgressMap(pMap);
      } catch (err) {
        console.error('Erreur lors du chargement des données', err);
        setError('Impossible de charger les préparations.');
      }
    };
    fetchData();
  }, []);

  useEffect(() => {
    if (!highlightedContextId || contexts.length === 0) return;
    document
      .getElementById(`preparation-${highlightedContextId}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [highlightedContextId, contexts]);

  const handleCreateContext = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCv || !selectedJob) return;

    try {
      setLoading(true);
      await contextService.createContext({
        cv_id: parseInt(selectedCv),
        job_id: parseInt(selectedJob),
        notes,
      });
      const ctxs = await contextService.getMyContexts();
      setContexts(ctxs);

      setSelectedCv('');
      setSelectedJob('');
      setNotes('');
    } catch {
      setError('Erreur lors de la création de la préparation.');
    } finally {
      setLoading(false);
    }
  };

  const handleStartInterview = async (contextId: number) => {
    try {
      setStarting((prev) => ({ ...prev, [contextId]: true }));
      setError(null);
      const existing = sessionsMap[contextId];
      if (existing) {
        navigate(`/interview/${existing.id}`);
        return;
      }
      const session = await sessionService.startSession(contextId);
      navigate(`/interview/${session.id}`);
    } catch (err: any) {
      console.error(err);
      setError(err.message || "Impossible de démarrer l'entretien.");
    } finally {
      setStarting((prev) => ({ ...prev, [contextId]: false }));
    }
  };

  const handleGenerateQuestions = async (contextId: number) => {
    try {
      setGenerating((prev) => ({ ...prev, [contextId]: true }));
      setError(null);
      const generatedQs = await contextService.generateQuestions(contextId);
      setQuestionsMap((prev) => ({ ...prev, [contextId]: generatedQs }));
    } catch (err: any) {
      console.error(err);
      setError(
        "Erreur lors de la génération des questions. Vérifiez que la clé API est bien configurée.",
      );
    } finally {
      setGenerating((prev) => ({ ...prev, [contextId]: false }));
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold text-app-text">
            Préparations d'entretien
          </h1>
          <p className="text-app-muted mt-1">
            Associez un CV et une offre, générez les questions puis lancez la
            simulation.
          </p>
        </div>
        <Link
          to="/dashboard"
          className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-app-hover-strong hover:bg-app-border-strong text-app-text rounded-lg text-sm font-medium transition"
        >
          <ArrowLeft className="w-4 h-4" /> Tableau de bord
        </Link>
      </div>

      {error && (
        <div className="flex items-center gap-2 text-red-600 dark:text-red-400 text-sm bg-red-500/10 px-4 py-3 rounded-lg border border-red-500/20">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Colonne gauche : formulaire de création */}
        <div className="glass-card p-6 rounded-2xl border border-app-border-subtle self-start">
          <h2 className="text-xl font-bold text-app-text flex items-center gap-2 mb-4">
            <PlusCircle className="w-5 h-5 text-brand-700 dark:text-brand-400" />
            Créer une préparation
          </h2>
          <form onSubmit={handleCreateContext} className="space-y-4">
            <div>
              <label
                htmlFor="prep-cv"
                className="block text-sm font-medium text-app-muted mb-1"
              >
                Sélectionner votre CV
              </label>
              <select
                id="prep-cv"
                value={selectedCv}
                onChange={(e) => setSelectedCv(e.target.value)}
                className="w-full bg-app-input border border-app-border rounded-lg px-4 py-2 text-app-text focus:border-brand-500 outline-none"
                required
              >
                <option value="">-- Choisir un CV --</option>
                {cvs.map((cv) => (
                  <option key={cv.id} value={cv.id}>
                    {cv.original_filename}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="prep-job"
                className="block text-sm font-medium text-app-muted mb-1"
              >
                Sélectionner l'offre d'emploi
              </label>
              <select
                id="prep-job"
                value={selectedJob}
                onChange={(e) => setSelectedJob(e.target.value)}
                className="w-full bg-app-input border border-app-border rounded-lg px-4 py-2 text-app-text focus:border-brand-500 outline-none"
                required
              >
                <option value="">-- Choisir une offre --</option>
                {jobs.map((job) => (
                  <option key={job.id} value={job.id}>
                    {job.original_filename}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="prep-notes"
                className="block text-sm font-medium text-app-muted mb-1"
              >
                Notes (optionnel)
              </label>
              <textarea
                id="prep-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full bg-app-input border border-app-border rounded-lg px-4 py-2 text-app-text focus:border-brand-500 outline-none"
                rows={3}
                placeholder="Ex. : je veux insister sur mes compétences cloud..."
              />
            </div>
            <button
              type="submit"
              disabled={loading || !selectedCv || !selectedJob}
              className="w-full py-3 bg-brand-600 hover:bg-brand-500 text-slate-950 font-semibold rounded-xl transition disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-brand-400"
            >
              {loading ? 'Création en cours...' : 'Créer la préparation'}
            </button>
          </form>
        </div>

        {/* Colonne droite : liste des préparations */}
        <div className="space-y-4">
          <h2 className="text-xl font-bold text-app-text flex items-center gap-2 mb-4">
            <BookOpen className="w-5 h-5 text-brand-700 dark:text-brand-400" />
            Mes préparations
          </h2>
          {contexts.length === 0 ? (
            <div className="text-app-muted p-4 border border-app-border-subtle rounded-xl bg-app-surface-2">
              Aucune préparation pour l'instant.
            </div>
          ) : (
            contexts.map((ctx) => (
              <div
                key={ctx.id}
                id={`preparation-${ctx.id}`}
                className={`scroll-mt-24 p-5 bg-app-surface-2 rounded-xl border space-y-4 transition ${
                  highlightedContextId === ctx.id
                    ? 'border-brand-500 ring-2 ring-brand-500/40'
                    : 'border-app-border-subtle'
                }`}
              >
                <div className="text-sm text-app-muted flex justify-between">
                  <span>
                    Créée le {new Date(ctx.created_at).toLocaleDateString()}
                  </span>
                  <span>ID : #{ctx.id}</span>
                </div>
                <div className="text-app-text bg-app-surface-2 p-3 rounded-lg text-sm">
                  <p>
                    <strong>CV :</strong> {ctx.cv?.original_filename}
                  </p>
                  <p>
                    <strong>Offre :</strong> {ctx.job?.original_filename}
                  </p>
                  {ctx.notes && (
                    <p className="italic text-app-muted mt-2">"{ctx.notes}"</p>
                  )}
                </div>

                {!questionsMap[ctx.id] ? (
                  <button
                    onClick={() => handleGenerateQuestions(ctx.id)}
                    disabled={generating[ctx.id]}
                    className="w-full py-2.5 bg-brand-600/20 text-brand-700 dark:text-brand-400 hover:bg-brand-600/30 font-semibold rounded-lg transition flex items-center justify-center gap-2 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-brand-400"
                  >
                    {generating[ctx.id] ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" /> Génération
                        en cours...
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" /> Générer les questions
                      </>
                    )}
                  </button>
                ) : (
                  <div className="mt-4 pt-4 border-t border-app-border-subtle">
                    <h3 className="text-lg font-bold text-app-text mb-3 flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      Questions générées
                    </h3>
                    {progressMap[ctx.id] && (
                      <div className="mb-3 text-xs text-app-muted">
                        {progressMap[ctx.id].total_completed} entretien(s)
                        terminé(s)
                        {progressMap[ctx.id].average_overall != null
                          ? ` · Score moyen ${progressMap[ctx.id].average_overall}/10`
                          : ''}
                      </div>
                    )}
                    <button
                      onClick={() => handleStartInterview(ctx.id)}
                      disabled={starting[ctx.id]}
                      className="w-full mb-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-lg transition flex items-center justify-center gap-2 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                    >
                      {starting[ctx.id] ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />{' '}
                          Démarrage...
                        </>
                      ) : sessionsMap[ctx.id] ? (
                        <>
                          <Play className="w-4 h-4" /> Reprendre l'entretien
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4" /> Commencer l'entretien
                        </>
                      )}
                    </button>
                    <div className="space-y-3">
                      {questionsMap[ctx.id].map((q, idx) => (
                        <div
                          key={q.id || idx}
                          className="bg-app-surface p-3 rounded-lg border border-app-border"
                        >
                          <div className="flex gap-2 mb-2 text-xs font-semibold uppercase tracking-wider">
                            <span className="bg-brand-500/20 text-brand-700 dark:text-brand-400 px-2 py-0.5 rounded">
                              {q.category}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded ${
                                q.difficulty === 'hard'
                                  ? 'bg-red-500/20 text-red-600 dark:text-red-400'
                                  : q.difficulty === 'easy'
                                    ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                                    : 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {q.difficulty}
                            </span>
                          </div>
                          <p className="text-app-text text-sm">
                            {idx + 1}. {q.text}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export default Preparations;
