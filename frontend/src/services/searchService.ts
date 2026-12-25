import { Context } from '../types/context';
import { Document } from '../types/document';
import { SessionSummary } from '../types/session';
import { contextService } from './contextService';
import { dashboardService } from './dashboardService';
import { documentService } from './documentService';

const SESSION_PAGE_SIZE = 100;
const MAX_SESSION_PAGES = 10;

export interface SearchIndexData {
  preparations: Context[];
  documents: Document[];
  sessions: SessionSummary[];
}

async function getAllSessions(): Promise<SessionSummary[]> {
  const firstPage = await dashboardService.getSessions({
    limit: SESSION_PAGE_SIZE,
    offset: 0,
    sort: 'started_at',
    order: 'desc',
  });

  const sessions = [...firstPage.items];
  const totalPages = Math.min(
    Math.ceil(firstPage.total / SESSION_PAGE_SIZE),
    MAX_SESSION_PAGES,
  );

  if (totalPages > 1) {
    const remainingPages = await Promise.all(
      Array.from({ length: totalPages - 1 }, (_, index) =>
        dashboardService.getSessions({
          limit: SESSION_PAGE_SIZE,
          offset: (index + 1) * SESSION_PAGE_SIZE,
          sort: 'started_at',
          order: 'desc',
        }),
      ),
    );
    remainingPages.forEach((page) => sessions.push(...page.items));
  }

  return sessions;
}

export const searchService = {
  /**
   * Charge l'index de recherche de l'utilisateur à partir des endpoints
   * existants. Une source indisponible n'empêche pas les autres de répondre.
   */
  getSearchIndex: async (): Promise<SearchIndexData> => {
    const [preparations, documents, sessions] = await Promise.allSettled([
      contextService.getMyContexts(),
      documentService.getMyDocuments(),
      getAllSessions(),
    ]);

    const results = [preparations, documents, sessions];
    if (results.every((result) => result.status === 'rejected')) {
      throw new Error('Impossible de charger les données de recherche.');
    }

    return {
      preparations:
        preparations.status === 'fulfilled' ? preparations.value : [],
      documents: documents.status === 'fulfilled' ? documents.value : [],
      sessions: sessions.status === 'fulfilled' ? sessions.value : [],
    };
  },
};
