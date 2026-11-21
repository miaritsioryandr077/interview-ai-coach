import { fetchApi } from '../lib/api';
import { DashboardData } from '../types/dashboard';
import {
  SessionComparisonResponse,
  SessionListResponse,
  SessionSort,
  SortOrder,
} from '../types/session';

export interface SessionQueryParams {
  limit?: number;
  offset?: number;
  status?: 'in_progress' | 'completed';
  context_id?: number;
  analyzed?: boolean;
  date_from?: string;
  date_to?: string;
  sort?: SessionSort;
  order?: SortOrder;
}

function buildQuery(params: SessionQueryParams): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  });
  const query = search.toString();
  return query ? `?${query}` : '';
}

export const dashboardService = {
  /** Vue d'ensemble agrégée en un seul appel réseau. */
  getDashboard: async (): Promise<DashboardData> => {
    return fetchApi<DashboardData>('/dashboard');
  },

  /** Historique paginé, filtré et triable. */
  getSessions: async (
    params: SessionQueryParams = {},
  ): Promise<SessionListResponse> => {
    return fetchApi<SessionListResponse>(`/sessions${buildQuery(params)}`);
  },

  /** Comparaison de 2 à 4 sessions. */
  compareSessions: async (
    ids: number[],
  ): Promise<SessionComparisonResponse> => {
    return fetchApi<SessionComparisonResponse>(
      `/sessions/compare?ids=${ids.join(',')}`,
    );
  },
};
