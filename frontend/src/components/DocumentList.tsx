import React, { useEffect } from 'react';
import { File, Trash2, Calendar, FileText, CheckCircle2 } from 'lucide-react';
import { Document, DocumentType } from '../types/document';

interface DocumentListProps {
  documents: Document[];
  onDelete: (id: number) => void;
  loading?: boolean;
  highlightId?: number | null;
}

export const DocumentList: React.FC<DocumentListProps> = ({
  documents,
  onDelete,
  loading,
  highlightId,
}) => {
  useEffect(() => {
    if (!highlightId || loading || documents.length === 0) return;
    document
      .getElementById(`document-${highlightId}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [highlightId, loading, documents]);

  const getIcon = (type: DocumentType) => {
    return type === DocumentType.CV ? <FileText className="w-5 h-5 text-brand-700 dark:text-brand-400" /> : <File className="w-5 h-5 text-brand-700 dark:text-brand-400" />;
  };

  const getTypeLabel = (type: DocumentType) => {
    return type === DocumentType.CV ? 'CV' : 'Offre d\'emploi';
  };

  if (loading) {
    return (
      <div className="text-center py-8 text-app-muted">
        Chargement des documents...
      </div>
    );
  }

  if (documents.length === 0) {
    return (
      <div className="text-center py-8 text-app-muted border border-app-border-subtle rounded-xl">
        <FileText className="w-12 h-12 text-app-subtle mx-auto mb-3" />
        <p>Aucun document enregistré</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {documents.map((doc) => (
        <div
          key={doc.id}
          id={`document-${doc.id}`}
          className={`scroll-mt-24 flex items-center justify-between p-4 bg-app-surface-2 rounded-xl border transition ${
            highlightId === doc.id
              ? 'border-brand-500 ring-2 ring-brand-500/40'
              : 'border-app-border-subtle hover:border-app-border-strong'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            {getIcon(doc.document_type)}
            <div className="min-w-0">
              <p className="text-app-text font-medium truncate">{doc.original_filename}</p>
              <div className="flex items-center gap-3 text-xs text-app-muted">
                <span className="capitalize">{getTypeLabel(doc.document_type)}</span>
                <span>•</span>
                <span>{(doc.file_size / 1024).toFixed(1)} KB</span>
                <span>•</span>
                <div className="flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  {new Date(doc.uploaded_at).toLocaleDateString('fr-FR')}
                </div>
                {doc.extracted_text && (
                  <>
                    <span>•</span>
                    <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 bg-emerald-400/10 px-1.5 py-0.5 rounded text-[10px] font-medium uppercase tracking-wider">
                      <CheckCircle2 className="w-3 h-3" />
                      Texte extrait
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
          <button
            onClick={() => onDelete(doc.id)}
            className="p-2 hover:bg-red-500/10 rounded-lg transition text-app-muted hover:text-red-700 dark:hover:text-red-400"
            title="Supprimer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
};