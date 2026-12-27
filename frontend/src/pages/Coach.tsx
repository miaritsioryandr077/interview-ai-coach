import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  FileText,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { chatService } from '../services/chatService';
import { ChatMessage, ChatSource, Conversation } from '../types/chat';

const MAX_MESSAGE_LENGTH = 2000;

const SUGGESTIONS = [
  'Fais-moi une synthèse de mon parcours à partir de mon CV.',
  'Quelles compétences de mon CV correspondent le mieux à cette offre ?',
  'Quelles questions d’entretien pourrais-je préparer sur mes points forts ?',
];

const getErrorMessage = (err: unknown, fallback: string): string => {
  if (err instanceof Error && err.message) return err.message;
  return fallback;
};

const formatConversationDate = (value: string): string => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  const sameDay = date.toDateString() === today.toDateString();
  if (sameDay) {
    return date.toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return date.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
  });
};

const formatDocumentType = (value: string): string => {
  if (value === 'cv') return 'CV';
  if (value === 'job_offer') return "Offre d'emploi";
  return value || 'Document';
};

const AssistantAvatar: React.FC<{ className?: string }> = ({
  className = 'h-8 w-8',
}) => (
  <span
    className={`flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-600 to-brand-300 text-slate-950 ${className}`}
    aria-hidden="true"
  >
    <Sparkles className="h-4 w-4" />
  </span>
);

const SourceList: React.FC<{ sources: ChatSource[] }> = ({ sources }) => (
  <div className="mt-2 space-y-1.5">
    <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-app-subtle">
      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
      Sources
    </p>
    <ul className="space-y-1.5">
      {sources.map((source, index) => (
        <li
          key={`${source.document_id}-${index}`}
          className="rounded-xl border border-app-border bg-app-surface px-3 py-2"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="max-w-full truncate text-xs font-semibold text-app-text"
              title={source.filename}
            >
              {source.filename}
            </span>
            <span className="rounded-full bg-brand-500/15 px-2 py-0.5 text-[10px] font-medium text-brand-700 dark:text-brand-300">
              {formatDocumentType(source.document_type)}
            </span>
          </div>
          <p
            className="mt-1 line-clamp-3 break-words text-xs leading-relaxed text-app-muted"
            title={source.excerpt}
          >
            {source.excerpt}
          </p>
        </li>
      ))}
    </ul>
  </div>
);

const MessageBubble: React.FC<{ message: ChatMessage }> = ({ message }) => {
  const isUser = message.role === 'user';
  return (
    <div
      className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
      data-role={message.role}
    >
      <div
        className={`flex max-w-[92%] items-start gap-2.5 sm:max-w-[84%] ${
          isUser ? 'flex-row-reverse' : ''
        }`}
      >
        {!isUser && <AssistantAvatar className="mt-0.5 h-8 w-8" />}
        <div className="min-w-0">
          <div
            className={`rounded-2xl px-4 py-2.5 text-sm ${
              isUser
                ? 'rounded-tr-sm border border-brand-500/30 bg-brand-600/20 text-app-text'
                : 'rounded-tl-sm border border-app-border bg-app-surface-2 text-app-text'
            }`}
          >
            {/* Rendu strictement textuel : aucun HTML brut du modèle n'est interprété. */}
            <p className="whitespace-pre-wrap break-words leading-relaxed">
              {message.content}
            </p>
          </div>
          {!isUser && message.sources && message.sources.length > 0 && (
            <SourceList sources={message.sources} />
          )}
        </div>
      </div>
    </div>
  );
};

export const Coach: React.FC = () => {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [conversationsError, setConversationsError] = useState<string | null>(
    null,
  );
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [showListMobile, setShowListMobile] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const messageRequestRef = useRef(0);
  const skipNextLoadRef = useRef<number | null>(null);

  const loadConversations = useCallback(async (selectFirstIfNone = false) => {
    setLoadingConversations(true);
    setConversationsError(null);
    try {
      const items = await chatService.listConversations();
      setConversations(items);
      if (selectFirstIfNone && items.length > 0) {
        setActiveId((current) => current ?? items[0].id);
      }
    } catch (err) {
      setConversationsError(
        getErrorMessage(err, 'Impossible de charger vos conversations.'),
      );
    } finally {
      setLoadingConversations(false);
    }
  }, []);

  useEffect(() => {
    void loadConversations(true);
  }, [loadConversations]);

  const loadMessages = useCallback(async (conversationId: number) => {
    const requestId = ++messageRequestRef.current;
    setLoadingMessages(true);
    setMessagesError(null);
    try {
      const data = await chatService.getMessages(conversationId);
      if (messageRequestRef.current !== requestId) return;
      setMessages(data);
    } catch (err) {
      if (messageRequestRef.current !== requestId) return;
      setMessages([]);
      setMessagesError(
        getErrorMessage(err, 'Impossible de charger les messages.'),
      );
    } finally {
      if (messageRequestRef.current === requestId) {
        setLoadingMessages(false);
      }
    }
  }, []);

  useEffect(() => {
    if (activeId === null) {
      messageRequestRef.current += 1;
      setMessages([]);
      setMessagesError(null);
      setLoadingMessages(false);
      return;
    }
    // Une conversation créée à l'envoi d'un premier message n'a pas besoin
    // d'être rechargée : le message optimiste et la réponse sont déjà à jour.
    if (skipNextLoadRef.current === activeId) {
      skipNextLoadRef.current = null;
      setMessagesError(null);
      setLoadingMessages(false);
      return;
    }
    void loadMessages(activeId);
  }, [activeId, loadMessages]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
    });
  }, [messages, sending]);

  const activeConversation = useMemo(
    () => conversations.find((item) => item.id === activeId) ?? null,
    [conversations, activeId],
  );

  const handleNewConversation = () => {
    if (sending) return;
    messageRequestRef.current += 1;
    skipNextLoadRef.current = null;
    setActiveId(null);
    setMessages([]);
    setMessagesError(null);
    setSendError(null);
    setInput('');
    setShowListMobile(false);
    textareaRef.current?.focus();
  };

  const handleSelectConversation = (conversationId: number) => {
    if (sending) return;
    if (conversationId === activeId) {
      setShowListMobile(false);
      return;
    }
    setSendError(null);
    setActiveId(conversationId);
    setShowListMobile(false);
  };

  const handleDeleteConversation = async (
    conversationId: number,
    event: React.MouseEvent<HTMLButtonElement>,
  ) => {
    event.stopPropagation();
    if (sending || deletingId !== null) return;
    if (
      !window.confirm(
        'Supprimer cette conversation et tous ses messages ?',
      )
    ) {
      return;
    }
    setDeletingId(conversationId);
    setConversationsError(null);
    try {
      await chatService.deleteConversation(conversationId);
      setConversations((prev) =>
        prev.filter((item) => item.id !== conversationId),
      );
      if (activeId === conversationId) {
        messageRequestRef.current += 1;
        setActiveId(null);
        setMessages([]);
        setMessagesError(null);
        setSendError(null);
      }
    } catch (err) {
      setConversationsError(
        getErrorMessage(err, 'Impossible de supprimer la conversation.'),
      );
    } finally {
      setDeletingId(null);
    }
  };

  const sendContent = async (raw: string) => {
    const content = raw.trim();
    if (
      !content ||
      sending ||
      loadingConversations ||
      loadingMessages ||
      messagesError !== null
    ) {
      return;
    }
    if (content.length > MAX_MESSAGE_LENGTH) {
      setSendError(
        `Le message ne peut pas dépasser ${MAX_MESSAGE_LENGTH} caractères.`,
      );
      return;
    }

    setSending(true);
    setSendError(null);
    const tempId = -Date.now() - Math.floor(Math.random() * 1000);
    const optimisticMessage: ChatMessage = {
      id: tempId,
      role: 'user',
      content,
      sources: [],
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticMessage]);
    setInput('');

    let conversationId = activeId;
    let createdConversationId: number | null = null;

    try {
      if (conversationId === null) {
        const created = await chatService.createConversation();
        createdConversationId = created.id;
        conversationId = created.id;
        skipNextLoadRef.current = created.id;
        setConversations((prev) => [created, ...prev]);
        setActiveId(created.id);
      }

      const assistantMessage = await chatService.sendMessage(
        conversationId,
        content,
      );
      setMessages((prev) => [...prev, assistantMessage]);

      try {
        const items = await chatService.listConversations();
        setConversations(items);
      } catch {
        // La liste locale reste utilisable même si le rafraîchissement échoue.
      }
    } catch (err) {
      setMessages((prev) => prev.filter((item) => item.id !== tempId));
      setInput(content);
      setSendError(
        getErrorMessage(
          err,
          "Léo n'a pas pu répondre pour le moment. Veuillez réessayer.",
        ),
      );

      if (createdConversationId !== null) {
        // Échec du premier message : ne pas laisser de conversation vide.
        try {
          await chatService.deleteConversation(createdConversationId);
        } catch {
          // Suppression best-effort.
        }
        setConversations((prev) =>
          prev.filter((item) => item.id !== createdConversationId),
        );
        skipNextLoadRef.current = null;
        setActiveId(null);
        messageRequestRef.current += 1;
        setMessages([]);
      }
    } finally {
      setSending(false);
    }
  };

  const handleTextareaKeyDown = (
    event: React.KeyboardEvent<HTMLTextAreaElement>,
  ) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      if (event.nativeEvent.isComposing) return;
      event.preventDefault();
      void sendContent(input);
    }
  };

  const composerDisabled =
    sending ||
    loadingConversations ||
    loadingMessages ||
    messagesError !== null;
  const sendDisabled =
    composerDisabled || !input.trim() || input.length > MAX_MESSAGE_LENGTH;
  const showEmptyThread =
    !loadingMessages && messagesError === null && messages.length === 0 && !sending;

  return (
    <div className="mx-auto flex h-[calc(100dvh-4rem)] max-w-7xl flex-col px-3 py-4 sm:px-6 lg:px-8">
      <div className="mb-3 flex shrink-0 flex-wrap items-end justify-between gap-2 sm:mb-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-app-text sm:text-3xl">
            <MessageSquare
              className="h-7 w-7 text-brand-700 dark:text-brand-400"
              aria-hidden="true"
            />
            Coach Léo
          </h1>
          <p className="mt-1 text-sm text-app-muted">
            Votre coach d'entretien IA, appuyé sur vos CV et offres.
          </p>
        </div>
        <p className="max-w-md text-xs leading-relaxed text-app-subtle sm:text-right">
          Vos documents (CV, offres) et vos messages sont envoyés à un
          fournisseur d'IA pour générer les réponses de Léo.
        </p>
      </div>

      <div className="glass-card flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-app-border lg:flex-row">
        <aside
          aria-label="Conversations"
          className={`${
            showListMobile ? 'flex' : 'hidden'
          } max-h-[45%] min-h-0 shrink-0 flex-col border-b border-app-border lg:flex lg:max-h-none lg:w-72 lg:border-b-0 lg:border-r`}
        >
          <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-app-subtle">
              Conversations
            </h2>
            <button
              type="button"
              onClick={handleNewConversation}
              disabled={sending}
              className="inline-flex items-center gap-1 rounded-lg bg-brand-600/15 px-2.5 py-1.5 text-xs font-semibold text-brand-700 transition hover:bg-brand-600/25 disabled:cursor-not-allowed disabled:opacity-50 dark:text-brand-300"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Nouvelle
            </button>
          </div>

          {conversationsError && (
            <div className="mx-3 mb-2 flex items-start gap-2 rounded-lg border border-red-500/20 bg-red-500/10 px-2.5 py-2 text-xs text-red-600 dark:text-red-400">
              <AlertCircle
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              <p className="min-w-0 flex-1 break-words">
                {conversationsError}
              </p>
              <button
                type="button"
                onClick={() => void loadConversations(true)}
                disabled={loadingConversations}
                className="shrink-0 rounded px-1.5 py-0.5 font-medium underline underline-offset-2 transition hover:bg-red-500/10 disabled:opacity-50"
              >
                Réessayer
              </button>
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
            {loadingConversations && conversations.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-app-muted">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Chargement des conversations…
              </div>
            ) : conversations.length === 0 ? (
              <p className="px-3 py-6 text-xs leading-relaxed text-app-muted">
                {conversationsError
                  ? 'Réessayez le chargement pour retrouver vos conversations.'
                  : "Aucune conversation pour l'instant. Posez votre première question à Léo."}
              </p>
            ) : (
              <ul className="space-y-1">
                {conversations.map((conversation) => {
                  const isActive = conversation.id === activeId;
                  return (
                    <li
                      key={conversation.id}
                      className={`group flex items-center gap-1 rounded-xl border transition ${
                        isActive
                          ? 'border-brand-500/30 bg-brand-500/15 text-brand-700 dark:text-brand-300'
                          : 'border-transparent text-app-text-2 hover:bg-app-hover hover:text-app-text'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          handleSelectConversation(conversation.id)
                        }
                        disabled={sending}
                        aria-current={isActive ? 'true' : undefined}
                        className="flex min-w-0 flex-1 flex-col px-3 py-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <span className="truncate text-sm font-medium">
                          {conversation.title}
                        </span>
                        <span className="mt-0.5 text-[11px] text-app-subtle">
                          {formatConversationDate(conversation.updated_at)}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={(event) =>
                          void handleDeleteConversation(
                            conversation.id,
                            event,
                          )
                        }
                        disabled={sending || deletingId === conversation.id}
                        aria-label={`Supprimer la conversation ${conversation.title}`}
                        title="Supprimer"
                        className="mr-2 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-app-subtle transition hover:bg-red-500/10 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:text-red-400"
                      >
                        {deletingId === conversation.id ? (
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>

        <section
          aria-label="Conversation avec Léo"
          className="flex min-h-0 min-w-0 flex-1 flex-col"
        >
          <header className="flex h-14 shrink-0 items-center gap-2 border-b border-app-border px-3 sm:px-5">
            <button
              type="button"
              onClick={() => setShowListMobile((prev) => !prev)}
              aria-label="Afficher ou masquer les conversations"
              aria-expanded={showListMobile}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-app-border bg-app-surface px-2.5 text-xs font-medium text-app-text-2 transition hover:bg-app-hover lg:hidden"
            >
              <MessageSquare className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Conversations</span>
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-app-text">
                {activeConversation?.title ?? 'Nouvelle conversation'}
              </p>
              <p className="text-[11px] text-app-subtle">Léo · Coach IA</p>
            </div>
            <button
              type="button"
              onClick={handleNewConversation}
              disabled={sending}
              aria-label="Nouvelle conversation"
              title="Nouvelle conversation"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-app-border bg-app-surface text-app-text-2 transition hover:bg-app-hover disabled:cursor-not-allowed disabled:opacity-50 lg:hidden"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-5">
            {loadingMessages ? (
              <div className="flex h-full items-center justify-center gap-2 text-sm text-app-muted">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Chargement des messages…
              </div>
            ) : messagesError ? (
              <div className="flex h-full flex-col items-center justify-center px-4 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-red-500/10 text-red-600 dark:text-red-400">
                  <AlertCircle className="h-6 w-6" aria-hidden="true" />
                </span>
                <p className="mt-3 text-sm font-semibold text-app-text">
                  Impossible de charger cette conversation
                </p>
                <p className="mt-1 max-w-md text-xs text-app-muted">
                  {messagesError}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    if (activeId !== null) void loadMessages(activeId);
                  }}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-app-border bg-app-surface px-3 py-2 text-xs font-semibold text-app-text transition hover:bg-app-hover"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Réessayer
                </button>
              </div>
            ) : showEmptyThread ? (
              <div className="flex min-h-full flex-col items-center justify-center px-2 py-6 text-center sm:px-6">
                <AssistantAvatar className="h-14 w-14" />
                <h2 className="mt-3 text-xl font-bold text-app-text">
                  Bonjour, je suis Léo
                </h2>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-app-muted">
                  Posez-moi vos questions sur votre CV, votre offre ou votre
                  préparation d'entretien. Je m'appuie sur vos documents et je
                  cite mes sources.
                </p>
                <div className="mt-6 grid w-full max-w-2xl gap-2 sm:grid-cols-3">
                  {SUGGESTIONS.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => void sendContent(suggestion)}
                      disabled={composerDisabled}
                      className="rounded-xl border border-app-border bg-app-surface px-3 py-3 text-left text-xs leading-relaxed text-app-text-2 transition hover:border-brand-500/40 hover:bg-app-hover hover:text-app-text disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
                <p className="mt-5 max-w-xl text-xs leading-relaxed text-app-subtle">
                  Si une information n'est pas dans vos documents, Léo vous le
                  dira clairement et pourra vous proposer des conseils
                  généraux.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {messages.map((message) => (
                  <MessageBubble key={message.id} message={message} />
                ))}
                {sending && (
                  <div
                    className="flex items-start gap-2.5"
                    role="status"
                    aria-live="polite"
                  >
                    <AssistantAvatar className="mt-0.5 h-8 w-8" />
                    <div className="rounded-2xl rounded-tl-sm border border-app-border bg-app-surface-2 px-4 py-2.5 text-sm text-app-muted">
                      <span className="inline-flex items-center gap-2">
                        <Loader2
                          className="h-3.5 w-3.5 animate-spin"
                          aria-hidden="true"
                        />
                        Léo réfléchit…
                      </span>
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>
            )}
          </div>

          <div className="shrink-0 border-t border-app-border bg-app-surface p-3 sm:p-4">
            {sendError && (
              <div className="mb-3 flex items-start gap-2 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <p className="min-w-0 flex-1 break-words">{sendError}</p>
              </div>
            )}
            <div className="flex items-end gap-2">
              <label htmlFor="coach-message" className="sr-only">
                Écrivez votre message à Léo
              </label>
              <textarea
                id="coach-message"
                ref={textareaRef}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={handleTextareaKeyDown}
                rows={1}
                maxLength={MAX_MESSAGE_LENGTH}
                disabled={composerDisabled}
                placeholder="Écrivez votre question à Léo…"
                className="max-h-40 min-h-[44px] flex-1 resize-none rounded-xl border border-app-border bg-app-surface-2 px-3 py-2.5 text-sm text-app-text outline-none transition placeholder:text-app-subtle focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 disabled:cursor-not-allowed disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => void sendContent(input)}
                disabled={sendDisabled}
                aria-label="Envoyer le message"
                title="Envoyer"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-r from-brand-600 to-brand-300 text-slate-950 transition hover:from-brand-500 hover:to-brand-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {sending ? (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Send className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px] text-app-subtle">
              <span>
                Entrée pour envoyer · Maj+Entrée pour un retour à la ligne
              </span>
              <span>
                {input.length}/{MAX_MESSAGE_LENGTH}
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
