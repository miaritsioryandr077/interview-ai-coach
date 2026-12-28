import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle, ArrowUp, FileText, MessageSquare, Plus, RefreshCw, Trash2,
} from 'lucide-react';
import { RobotIcon } from '../components/RobotIcon';
import { CoachLoader } from '../components/CoachLoader';
import { FormattedMessage } from '../components/FormattedMessage';
import { chatService } from '../services/chatService';
import { ChatMessage, ChatSource, Conversation } from '../types/chat';

const MAX_MESSAGE_LENGTH = 2000;

const SUGGESTIONS = [
  'Fais-moi une synthèse de mon parcours à partir de mon CV.',
  'Quelles compétences de mon CV correspondent le mieux à cette offre ?',
  'Quelles questions d’entretien pourrais-je préparer sur mes points forts ?',
];

const getErrorMessage = (err: unknown, fallback: string): string =>
  err instanceof Error && err.message ? err.message : fallback;

const formatConversationDate = (value: string): string => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
};

const formatDocumentType = (value: string): string => {
  if (value === 'cv') return 'CV';
  if (value === 'job_offer') return "Offre d'emploi";
  return value || 'Document';
};

const AssistantAvatar: React.FC<{ className?: string; icon?: string }> = ({
  className = 'h-8 w-8',
  icon = 'h-5 w-5',
}) => (
  <span aria-hidden="true"
    className={`flex shrink-0 items-center justify-center rounded-full bg-brand-500/15 text-brand-700 dark:text-brand-300 ${className}`}>
    <RobotIcon className={icon} />
  </span>
);

const SourceList: React.FC<{ sources: ChatSource[] }> = ({ sources }) => (
  <details className="mt-2">
    <summary className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-app-border px-3 py-1 text-xs text-app-muted hover:bg-app-hover">
      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
      {sources.length} source{sources.length > 1 ? 's' : ''}
    </summary>
    <ul className="mt-2 space-y-1.5">
      {sources.map((source, index) => (
        <li key={`${source.document_id}-${index}`}
          className="rounded-xl border border-app-border bg-app-surface px-3 py-2">
          <p className="truncate text-xs font-semibold text-app-text" title={source.filename}>
            {source.filename}
            <span className="ml-2 font-normal text-brand-700 dark:text-brand-300">
              {formatDocumentType(source.document_type)}
            </span>
          </p>
          <p className="mt-1 line-clamp-3 break-words text-xs leading-relaxed text-app-muted"
            title={source.excerpt}>
            {source.excerpt}
          </p>
        </li>
      ))}
    </ul>
  </details>
);

const MessageBubble: React.FC<{ message: ChatMessage }> = ({ message }) => {
  const isUser = message.role === 'user';
  return (
    <div className={`flex gap-3 ${isUser ? 'justify-end' : ''}`} data-role={message.role}>
      {!isUser && <AssistantAvatar />}
      <div className={`min-w-0 ${isUser ? 'max-w-[85%] sm:max-w-[75%]' : 'flex-1'}`}>
        {/* Rendu strictement textuel : aucun HTML brut du modèle n'est interprété. */}
        {isUser ? (
          <p className="whitespace-pre-wrap break-words text-[15px] leading-7 text-app-text rounded-3xl rounded-br-md bg-brand-500/15 px-4 py-2.5">
            {message.content}
          </p>
        ) : (
          <div className="break-words text-[15px] leading-7 text-app-text pt-0.5">
            <FormattedMessage content={message.content} />
          </div>
        )}
        {!isUser && message.sources && message.sources.length > 0 && (
          <SourceList sources={message.sources} />
        )}
      </div>
    </div>
  );
};

export const Coach: React.FC = () => {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [conversationsError, setConversationsError] = useState<string | null>(null);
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
      setConversationsError(getErrorMessage(err, 'Impossible de charger vos conversations.'));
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
      setMessagesError(getErrorMessage(err, 'Impossible de charger les messages.'));
    } finally {
      if (messageRequestRef.current === requestId) setLoadingMessages(false);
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
    // Conversation créée à l'envoi du premier message : déjà à jour.
    if (skipNextLoadRef.current === activeId) {
      skipNextLoadRef.current = null;
      setMessagesError(null);
      setLoadingMessages(false);
      return;
    }
    void loadMessages(activeId);
  }, [activeId, loadMessages]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, sending]);

  // La zone de saisie grandit avec le texte.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [input]);

  const activeConversation = useMemo(
    () => conversations.find((item) => item.id === activeId) ?? null,
    [conversations, activeId],
  );

  const resetThread = () => {
    messageRequestRef.current += 1;
    setActiveId(null);
    setMessages([]);
    setMessagesError(null);
  };

  const handleNewConversation = () => {
    if (sending) return;
    skipNextLoadRef.current = null;
    resetThread();
    setSendError(null);
    setInput('');
    setShowListMobile(false);
    textareaRef.current?.focus();
  };

  const handleSelectConversation = (conversationId: number) => {
    if (sending) return;
    setShowListMobile(false);
    if (conversationId === activeId) return;
    setSendError(null);
    setActiveId(conversationId);
  };

  const handleDeleteConversation = async (conversationId: number) => {
    if (sending || deletingId !== null) return;
    if (!window.confirm('Supprimer cette conversation et tous ses messages ?')) return;
    setDeletingId(conversationId);
    setConversationsError(null);
    try {
      await chatService.deleteConversation(conversationId);
      setConversations((prev) => prev.filter((item) => item.id !== conversationId));
      if (activeId === conversationId) {
        resetThread();
        setSendError(null);
      }
    } catch (err) {
      setConversationsError(getErrorMessage(err, 'Impossible de supprimer la conversation.'));
    } finally {
      setDeletingId(null);
    }
  };

  const composerDisabled =
    sending || loadingConversations || loadingMessages || messagesError !== null;

  const sendContent = async (raw: string) => {
    const content = raw.trim();
    if (!content || composerDisabled) return;
    if (content.length > MAX_MESSAGE_LENGTH) {
      setSendError(`Le message ne peut pas dépasser ${MAX_MESSAGE_LENGTH} caractères.`);
      return;
    }

    setSending(true);
    setSendError(null);
    const tempId = -Date.now() - Math.floor(Math.random() * 1000);
    setMessages((prev) => [
      ...prev,
      { id: tempId, role: 'user', content, sources: [], created_at: new Date().toISOString() },
    ]);
    setInput('');

    let conversationId = activeId;
    let createdId: number | null = null;

    try {
      if (conversationId === null) {
        const created = await chatService.createConversation();
        createdId = created.id;
        conversationId = created.id;
        skipNextLoadRef.current = created.id;
        setConversations((prev) => [created, ...prev]);
        setActiveId(created.id);
      }
      const reply = await chatService.sendMessage(conversationId, content);
      setMessages((prev) => [...prev, reply]);
      try {
        setConversations(await chatService.listConversations());
      } catch {
        // La liste locale reste utilisable.
      }
    } catch (err) {
      setMessages((prev) => prev.filter((item) => item.id !== tempId));
      setInput(content);
      setSendError(
        getErrorMessage(err, "Léo n'a pas pu répondre pour le moment. Veuillez réessayer."),
      );
      if (createdId !== null) {
        // Échec du premier message : ne pas laisser de conversation vide.
        try {
          await chatService.deleteConversation(createdId);
        } catch {
          // Suppression best-effort.
        }
        setConversations((prev) => prev.filter((item) => item.id !== createdId));
        skipNextLoadRef.current = null;
        resetThread();
      }
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void sendContent(input);
    }
  };

  const showEmptyThread =
    !loadingMessages && messagesError === null && messages.length === 0 && !sending;

  return (
    <div className="mx-auto flex h-[calc(100dvh-4rem)] max-w-7xl flex-col px-3 py-3 sm:px-6">
      <div className="glass-card flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl border border-app-border lg:flex-row">
        <aside aria-label="Conversations"
          className={`${showListMobile ? 'flex' : 'hidden'} max-h-[45%] min-h-0 shrink-0 flex-col border-b border-app-border bg-app-surface-2 lg:flex lg:max-h-none lg:w-72 lg:border-b-0 lg:border-r`}>
          <div className="shrink-0 p-3">
            <button type="button" onClick={handleNewConversation} disabled={sending}
              className="flex w-full items-center justify-center gap-2 rounded-full border border-app-border bg-app-surface py-2.5 text-sm font-semibold text-app-text transition hover:border-brand-500/50 disabled:opacity-50">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Nouvelle conversation
            </button>
          </div>

          {conversationsError && (
            <div role="alert" className="mx-3 mb-2 rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">
              <p className="break-words">{conversationsError}</p>
              <button type="button" onClick={() => void loadConversations(true)}
                disabled={loadingConversations} className="mt-1 font-semibold underline">
                Réessayer
              </button>
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
            {loadingConversations && conversations.length === 0 ? (
              <div className="flex justify-center py-8">
                <CoachLoader size={14} />
              </div>
            ) : conversations.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs text-app-muted">
                {conversationsError
                  ? 'Réessayez pour retrouver vos conversations.'
                  : 'Vos conversations apparaîtront ici.'}
              </p>
            ) : (
              <ul className="space-y-0.5">
                {conversations.map((conversation) => {
                  const isActive = conversation.id === activeId;
                  return (
                    <li key={conversation.id}
                      className={`group flex items-center rounded-xl transition ${
                        isActive ? 'bg-brand-500/15' : 'hover:bg-app-hover'
                      }`}>
                      <button type="button" disabled={sending}
                        onClick={() => handleSelectConversation(conversation.id)}
                        aria-current={isActive ? 'true' : undefined}
                        className="flex min-w-0 flex-1 flex-col rounded-xl px-3 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-60">
                        <span className="truncate text-sm font-medium text-app-text">
                          {conversation.title}
                        </span>
                        <span className="text-[11px] text-app-subtle">
                          {formatConversationDate(conversation.updated_at)}
                        </span>
                      </button>
                      <button type="button" title="Supprimer"
                        onClick={() => void handleDeleteConversation(conversation.id)}
                        disabled={sending || deletingId !== null}
                        aria-label={`Supprimer la conversation ${conversation.title}`}
                        className="mr-1 inline-flex h-8 w-9 items-center justify-center rounded-lg text-app-subtle hover:bg-red-500/10 hover:text-red-600 focus:opacity-100 lg:opacity-0 lg:group-hover:opacity-100">
                        {deletingId === conversation.id ? (
                          <CoachLoader size={9} />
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

        <section aria-label="Conversation avec Léo" className="flex min-h-0 min-w-0 flex-1 flex-col">
          <header className="flex h-16 shrink-0 items-center gap-3 border-b border-app-border px-4">
            <AssistantAvatar className="h-10 w-10" icon="h-6 w-6" />
            <div className="min-w-0 flex-1">
              <h1 className="text-base font-bold text-app-text">Coach</h1>
              <p className="truncate text-xs text-app-subtle">
                {activeConversation?.title ?? 'Léo, votre coach d’entretien'}
              </p>
            </div>
            <button type="button" onClick={() => setShowListMobile((prev) => !prev)}
              aria-label="Afficher ou masquer les conversations" aria-expanded={showListMobile}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-app-border text-app-text-2 hover:bg-app-hover lg:hidden">
              <MessageSquare className="h-4 w-4" aria-hidden="true" />
            </button>
            <button type="button" onClick={handleNewConversation} disabled={sending}
              aria-label="Nouvelle conversation"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-app-border text-app-text-2 hover:bg-app-hover disabled:opacity-50 lg:hidden">
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6">
            <div className="mx-auto h-full max-w-3xl">
              {loadingMessages ? (
                <div className="flex h-full items-center justify-center">
                  <CoachLoader size={28} />
                </div>
              ) : messagesError ? (
                <div role="alert" className="flex h-full flex-col items-center justify-center text-center">
                  <AlertCircle className="h-8 w-8 text-red-500" aria-hidden="true" />
                  <p className="mt-3 text-sm text-app-muted">{messagesError}</p>
                  <button type="button"
                    onClick={() => { if (activeId !== null) void loadMessages(activeId); }}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-app-border px-4 py-2 text-xs font-semibold text-app-text hover:bg-app-hover">
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Réessayer
                  </button>
                </div>
              ) : showEmptyThread ? (
                <div className="flex min-h-full flex-col items-center justify-center text-center">
                  <AssistantAvatar className="h-20 w-20" icon="h-11 w-11" />
                  <h2 className="mt-4 text-2xl font-bold text-app-text">Bonjour, je suis Léo</h2>
                  <p className="mt-2 max-w-md text-sm text-app-muted">
                    Préparons votre entretien à partir de votre CV et de vos offres.
                  </p>
                  <div className="mt-6 flex w-full max-w-lg flex-col gap-2">
                    {SUGGESTIONS.map((suggestion) => (
                      <button key={suggestion} type="button" disabled={composerDisabled}
                        onClick={() => void sendContent(suggestion)}
                        className="rounded-2xl border border-app-border bg-app-surface px-4 py-3 text-left text-sm text-app-text-2 transition hover:border-brand-500/50 hover:bg-app-hover disabled:opacity-50">
                        {suggestion}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  {messages.map((message) => (
                    <MessageBubble key={message.id} message={message} />
                  ))}
                  {sending && (
                    <div className="flex items-center gap-3 text-sm text-app-muted">
                      <AssistantAvatar />
                      <CoachLoader size={16} label="Léo réfléchit…" />
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </div>
              )}
            </div>
          </div>

          <div className="shrink-0 px-3 pb-3 sm:px-4">
            <div className="mx-auto max-w-3xl">
              {sendError && (
                <p role="alert" className="mb-2 rounded-xl bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">
                  {sendError}
                </p>
              )}
              <div className="flex items-end gap-2 rounded-[26px] border border-app-border bg-app-surface-2 p-1.5 pl-4 transition focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/20">
                <label htmlFor="coach-message" className="sr-only">Écrivez votre message à Léo</label>
                <textarea id="coach-message" ref={textareaRef} rows={1} value={input}
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={handleKeyDown} maxLength={MAX_MESSAGE_LENGTH}
                  disabled={composerDisabled} placeholder="Écrivez votre question à Léo…"
                  className="max-h-40 flex-1 resize-none border-0 bg-transparent py-2 text-sm text-app-text outline-none placeholder:text-app-subtle focus:ring-0 disabled:opacity-60" />
                <button type="button" onClick={() => void sendContent(input)}
                  disabled={composerDisabled || !input.trim()} aria-label="Envoyer le message"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-500 text-slate-950 transition hover:bg-brand-400 disabled:opacity-40">
                  <ArrowUp className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-1.5 flex justify-between gap-3 px-2 text-[11px] text-app-subtle">
                <span>Vos documents et messages sont envoyés à un fournisseur d’IA.</span>
                <span className="shrink-0">{input.length}/{MAX_MESSAGE_LENGTH}</span>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};