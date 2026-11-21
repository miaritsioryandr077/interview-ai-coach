import { SessionSummary } from './session';

export interface DashboardCounts {
  cv_documents: number;
  job_offer_documents: number;
  preparations: number;
  sessions_total: number;
  sessions_completed: number;
  sessions_in_progress: number;
  sessions_analyzed: number;
}

export interface DashboardPreparation {
  id: number;
  title: string;
  cv_filename: string | null;
  job_filename: string | null;
  questions_count: number;
  sessions_count: number;
  last_score: number | null;
  last_session_at: string | null;
}

export interface WeakestCriterion {
  criterion: 'pertinence' | 'structure' | 'clarte' | 'vocabulaire' | string;
  average_score: number;
}

export interface DashboardData {
  counts: DashboardCounts;
  average_score: number | null;
  recent_sessions: SessionSummary[];
  preparations: DashboardPreparation[];
  in_progress_sessions: SessionSummary[];
  weakest_criteria: WeakestCriterion[];
}
