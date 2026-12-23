import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Loader2, ArrowLeft, Home, CheckCircle2, AlertCircle } from "lucide-react";
import { sessionService } from "../services/sessionService";
import { contextService } from "../services/contextService";
import { Context } from "../types/context";
import { InterviewSession as InterviewSessionData } from "../types/session";

export const SessionResults: React.FC = () => {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();
  const [session, setSession] = useState<InterviewSessionData | null>(null);
  const [context, setContext] = useState<Context | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      if (!sessionId) return;
      try {
        setLoading(true);
        const s = await sessionService.getSession(Number(sessionId));
        setSession(s);
        try {
          const ctxs = await contextService.getMyContexts();
          setContext(ctxs.find((c) => c.id === s.context_id) || null);
        } catch {
        }
      } catch (err: any) {
        setError(err.message || "Impossible de charger les résultats.");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [sessionId]);

  const handleAnalyze = async () => {
    if (!session) return;
    try {
      setAnalyzing(true);
      setAnalysisError(null);
      const a = await sessionService.analyzeSession(session.id);
      setSession({ ...session, analysis: a });
    } catch (err: any) {
      setAnalysisError(err.message || "L'analyse n'a pas pu être générée.");
    } finally {
      setAnalyzing(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh] text-app-muted gap-3">
        <Loader2 className="w-6 h-6 animate-spin" />
        Chargement des résultats...
      </div>
    );
  }

  if (error || !session) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-8">
        <div className="flex items-center gap-2 text-red-600 dark:text-red-400 bg-red-500/10 dark:bg-red-950/30 border border-red-300/70 dark:border-red-900/50 rounded-lg px-4 py-3">
          <AlertCircle className="w-5 h-5" />
          {error || "Session introuvable."}
        </div>
        <button
          onClick={() => navigate("/history")}
          className="mt-4 text-brand-700 dark:text-brand-400 hover:text-brand-800 dark:hover:text-brand-300 text-sm"
        >
          Retour à l'historique
        </button>
      </div>
    );
  }
  const answeredMap = new Map(
    session.responses
      .filter((r) => r.text && r.text.trim())
      .map((r) => [r.question_id, r]),
  );
  const answeredCount = session.responses.filter((r) => r.text && r.text.trim()).length;

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-bold text-app-text">Résultats de l'entretien</h1>
        <div className="flex gap-2">
          <button
            onClick={() => navigate("/history")}
            className="flex items-center gap-2 px-4 py-2 bg-app-hover-strong hover:bg-app-border-strong text-app-text rounded-lg text-sm font-medium transition"
          >
            <ArrowLeft className="w-4 h-4" /> Retour à l'historique
          </button>
          <button
            onClick={() => navigate("/dashboard")}
            className="flex items-center gap-2 px-4 py-2 bg-app-hover-strong hover:bg-app-border-strong text-app-text rounded-lg text-sm font-medium transition"
          >
            <Home className="w-4 h-4" /> Tableau de bord
          </button>
        </div>
      </div>

      <div className="bg-app-surface border border-app-border rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
        <div>
          <p className="text-app-muted">Préparation</p>
          <p className="text-app-text font-medium">{context?.job?.original_filename || `Préparation #${session.context_id}`}</p>
        </div>
        <div>
          <p className="text-app-muted">Statut</p>
          <p className="text-app-text font-medium">{session.status === "completed" ? "Terminée" : "En cours"}</p>
        </div>
        <div>
          <p className="text-app-muted">Date de début</p>
          <p className="text-app-text font-medium">{new Date(session.started_at).toLocaleString()}</p>
        </div>
        <div>
          <p className="text-app-muted">Date de fin</p>
          <p className="text-app-text font-medium">{session.ended_at ? new Date(session.ended_at).toLocaleString() : "—"}</p>
        </div>
        <div>
          <p className="text-app-muted">Questions</p>
          <p className="text-app-text font-medium">{session.total_questions}</p>
        </div>
        <div>
          <p className="text-app-muted">Réponses enregistrées</p>
          <p className="text-app-text font-medium">{answeredCount}</p>
        </div>
      </div>

      {/* Analyse IA */}
      <div className="bg-app-surface border border-app-border rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-app-text">Analyse IA</h2>
          {session.analysis ? (
            <button
              onClick={handleAnalyze}
              disabled={analyzing}
              className="flex items-center gap-2 px-4 py-2 bg-app-hover-strong hover:bg-app-border-strong text-app-text rounded-lg text-sm font-medium transition disabled:opacity-50"
            >
              {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              Relancer l'analyse
            </button>
          ) : (
            <button
              onClick={handleAnalyze}
              disabled={analyzing}
              className="flex items-center gap-2 px-4 py-2 bg-brand-600 hover:bg-brand-500 text-slate-950 rounded-lg text-sm font-medium transition disabled:opacity-50"
            >
              {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              Analyser cet entretien
            </button>
          )}
        </div>

        {analysisError && (
          <div className="flex items-center gap-2 text-red-600 dark:text-red-400 bg-red-500/10 dark:bg-red-950/30 border border-red-300/70 dark:border-red-900/50 rounded-lg px-4 py-3 text-sm">
            <AlertCircle className="w-5 h-5" />
            {analysisError}
          </div>
        )}

        {analyzing && (
          <p className="text-app-muted text-sm">Analyse en cours…</p>
        )}

        {!session.analysis && !analyzing && (
          <p className="text-app-muted text-sm">
            Analyse non disponible. Cliquez sur « Analyser cet entretien » pour la générer.
          </p>
        )}

        {session.analysis && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <span className="text-2xl font-bold text-brand-700 dark:text-brand-400">
                {session.analysis.overall_score}/10
              </span>
              <span className="text-app-muted text-sm">Score global</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {(["pertinence", "structure", "clarte", "vocabulaire"] as const).map((c) => (
                <div key={c} className="bg-app-surface-2 border border-app-border rounded-lg p-3 text-center">
                  <p className="text-app-muted text-xs capitalize">{c}</p>
                  <p className="text-app-text font-semibold">{session.analysis.criteria[c]}/10</p>
                </div>
              ))}
            </div>

            {session.analysis.strengths?.length > 0 && (
              <div>
                <p className="text-app-text-2 font-medium mb-1">Points forts</p>
                <ul className="list-disc list-inside text-app-muted text-sm space-y-1">
                  {session.analysis.strengths.map((s: string, i: number) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>
            )}

            {session.analysis.weaknesses?.length > 0 && (
              <div>
                <p className="text-app-text-2 font-medium mb-1">Points faibles</p>
                <ul className="list-disc list-inside text-app-muted text-sm space-y-1">
                  {session.analysis.weaknesses.map((s: string, i: number) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>
            )}

            {session.analysis.advice?.length > 0 && (
              <div>
                <p className="text-app-text-2 font-medium mb-1">Conseils</p>
                <ul className="list-disc list-inside text-app-muted text-sm space-y-1">
                  {session.analysis.advice.map((s: string, i: number) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>
            )}

            {session.analysis.responses?.length > 0 && (
              <div className="space-y-3 pt-2">
                <p className="text-app-text-2 font-medium">Détail par réponse</p>
                {session.questions.map((q) => {
                  const ra = session.analysis.responses.find((r: any) => r.question_id === q.id);
                  if (!ra) return null;
                  return (
                    <div key={q.id} className="bg-app-surface-2 border border-app-border rounded-lg p-3 space-y-2">
                      <p className="text-app-text text-sm font-medium">{q.text}</p>
                      {ra.answered ? (
                        <>
                          <p className="text-xs text-app-muted">Score : {ra.score}/10</p>
                          {ra.feedback && <p className="text-sm text-app-text-2">{ra.feedback}</p>}
                          {ra.improved_answer && (
                            <div className="bg-app-surface rounded p-2">
                              <p className="text-xs text-app-muted mb-1">Meilleure reformulation :</p>
                              <p className="text-sm text-app-text whitespace-pre-wrap">{ra.improved_answer}</p>
                            </div>
                          )}
                        </>
                      ) : (
                        <p className="text-sm text-amber-600 dark:text-amber-400 italic">Non répondue</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="space-y-4">
        {session.questions.map((q, idx) => {
          const resp = answeredMap.get(q.id);
          return (
            <div key={q.id} className="bg-app-surface border border-app-border rounded-xl p-5 space-y-3">
              <div className="flex items-start gap-2">
                <span className="text-brand-700 dark:text-brand-400 font-semibold">{idx + 1}.</span>
                <p className="text-app-text">{q.text}</p>
              </div>
              <div className="bg-app-surface-2 border border-app-border rounded-lg p-3">
                <p className="text-xs text-app-muted mb-1">Votre réponse :</p>
                {resp ? (
                  <p className="text-app-text whitespace-pre-wrap">{resp.text}</p>
                ) : (
                  <p className="text-app-subtle italic">Non répondue.</p>
                )}
              </div>
              <div className="flex items-center gap-2 text-xs">
                {resp ? (
                  <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Réponse enregistrée
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-amber-600 dark:text-amber-400">
                    <AlertCircle className="w-3.5 h-3.5" /> Sans réponse
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default SessionResults;