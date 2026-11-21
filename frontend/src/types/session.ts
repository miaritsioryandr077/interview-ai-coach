import { Question } from './question';

export type SessionStatus = 'in_progress' | 'completed';

export interface InterviewResponse {
  id: number;
  session_id: number;
  question_id: number;
  text: string;
  created_at: string;
  /** Chemin serveur du fichier audio (réponse vocale), null si réponse textuelle. */
  answer_audio_path?: string | null;
}

export interface TranscriptionResult {
  question_id: number;
  text: string;
  response: InterviewResponse;
}

export interface InterviewSession {
  id: number;
  context_id: number;
  user_id: number;
  status: SessionStatus;
  started_at: string;
  ended_at: string | null;
  total_questions: number;
  questions: Question[];
  responses: InterviewResponse[];
  analysis?: any;
}

/** Résumé léger renvoyé par le dashboard et l'historique paginé. */
export interface SessionSummary {
  id: number;
  context_id: number;
  preparation_title: string;
  status: SessionStatus;
  started_at: string;
  ended_at: string | null;
  total_questions: number;
  answered_count: number;
  overall_score: number | null;
  analyzed: boolean;
}

export interface SessionListResponse {
  items: SessionSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface SessionComparisonAnalysis {
  overall_score: number;
  criteria: {
    pertinence: number;
    structure: number;
    clarte: number;
    vocabulaire: number;
  };
  generated_at: string;
}

export interface SessionComparisonItem {
  session_id: number;
  context_id: number;
  preparation_title: string;
  status: SessionStatus;
  started_at: string;
  ended_at: string | null;
  analysis: SessionComparisonAnalysis | null;
}

export interface SessionComparisonResponse {
  items: SessionComparisonItem[];
}

export type SessionSort = 'started_at' | 'score';
export type SortOrder = 'asc' | 'desc';
