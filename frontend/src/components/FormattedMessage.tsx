import React, { useMemo } from 'react';

/**
 * Rendu texte des réponses de Léo.
 *
 * Les modèles renvoient parfois du Markdown (`**gras**`, `### titres`,
 * `* listes`…). Ce composant l'affiche proprement sans jamais interpréter de
 * HTML brut : seuls des éléments React sûrs sont créés.
 */

type Block =
  | { type: 'paragraph'; text: string }
  | { type: 'heading'; text: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'code'; text: string };

const INLINE_PATTERN_SOURCE = [
  '`[^`\\n]+`', // code inline
  '\\*\\*[^\\n]+?\\*\\*', // gras **
  '__[^\\n]+?__', // gras __
  '~~[^~\\n]+?~~', // barré
  '\\*[^*\\n]+?\\*', // italique *
  '_[^_\\n]+?_', // italique _
  '\\[[^\\]\\n]+\\]\\([^)\\s]+\\)', // lien [texte](url)
].join('|');

// Marqueurs isolés restés après analyse (ex. `****`, `######`).
const stripStrayMarkers = (text: string): string =>
  text.replace(/\*{2,}/g, '').replace(/#{2,}/g, '').replace(/~{2,}/g, '');

const cleanLooseText = (text: string): string => stripStrayMarkers(text);

const isWordChar = (char: string | undefined): boolean =>
  Boolean(char && /[A-Za-zÀ-ÖØ-öø-ÿ0-9]/.test(char));

const renderInline = (text: string, keyPrefix: string): React.ReactNode[] => {
  if (!text) return [];
  const regex = new RegExp(INLINE_PATTERN_SOURCE, 'g');
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let tokenIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      const loose = cleanLooseText(text.slice(lastIndex, match.index));
      if (loose) nodes.push(loose);
    }

    const token = match[0];
    const key = `${keyPrefix}-${tokenIndex++}`;
    const before = text[match.index - 1];
    const after = text[match.index + token.length];

    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key}
          className="rounded bg-app-hover px-1 py-0.5 font-mono text-[0.9em]"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (
      (token.startsWith('**') && token.endsWith('**')) ||
      (token.startsWith('__') && token.endsWith('__'))
    ) {
      const inner = token.slice(2, -2).trim();
      if (inner) {
        nodes.push(
          <strong key={key} className="font-semibold">
            {renderInline(inner, key)}
          </strong>,
        );
      }
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      const inner = token.slice(2, -2).trim();
      if (inner) {
        nodes.push(<del key={key}>{renderInline(inner, key)}</del>);
      }
    } else if (
      token.startsWith('*') &&
      token.endsWith('*') &&
      token.length > 2
    ) {
      const inner = token.slice(1, -1);
      const looksLikeMarkup =
        inner.trim().length > 0 &&
        inner === inner.trim() &&
        !(isWordChar(before) && isWordChar(after));
      if (looksLikeMarkup) {
        nodes.push(<em key={key}>{renderInline(inner, key)}</em>);
      } else {
        nodes.push(token);
      }
    } else if (
      token.startsWith('_') &&
      token.endsWith('_') &&
      token.length > 2
    ) {
      const inner = token.slice(1, -1);
      const looksLikeMarkup =
        inner.trim().length > 0 &&
        inner === inner.trim() &&
        !(isWordChar(before) && isWordChar(after));
      if (looksLikeMarkup) {
        nodes.push(<em key={key}>{renderInline(inner, key)}</em>);
      } else {
        nodes.push(token);
      }
    } else if (token.startsWith('[')) {
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (link) {
        const [, label, url] = link;
        const safeUrl =
          /^https?:\/\//i.test(url) || /^mailto:/i.test(url) ? url : null;
        nodes.push(
          safeUrl ? (
            <a
              key={key}
              href={safeUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="break-words underline underline-offset-2"
            >
              {renderInline(label, key)}
            </a>
          ) : (
            <React.Fragment key={key}>
              {renderInline(label, key)}
            </React.Fragment>
          ),
        );
      } else {
        nodes.push(cleanLooseText(token));
      }
    } else {
      nodes.push(cleanLooseText(token));
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    const loose = cleanLooseText(text.slice(lastIndex));
    if (loose) nodes.push(loose);
  }

  return nodes;
};

const parseBlocks = (content: string): Block[] => {
  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let codeLines: string[] | null = null;

  const flushParagraph = () => {
    const text = paragraph.join(' ').trim();
    if (text) blocks.push({ type: 'paragraph', text });
    paragraph = [];
  };

  const flushList = () => {
    if (list && list.items.length > 0) {
      blocks.push({ type: 'list', ordered: list.ordered, items: list.items });
    }
    list = null;
  };

  const flushAll = () => {
    flushParagraph();
    flushList();
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (codeLines !== null) {
      if (trimmed.startsWith('```')) {
        blocks.push({ type: 'code', text: codeLines.join('\n') });
        codeLines = null;
      } else {
        codeLines.push(rawLine.replace(/\s+$/, ''));
      }
      continue;
    }

    if (trimmed.startsWith('```')) {
      flushAll();
      codeLines = [];
      continue;
    }

    if (!trimmed) {
      flushAll();
      continue;
    }

    const heading = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/.exec(rawLine);
    if (heading) {
      flushAll();
      const text = heading[1].trim();
      if (text) blocks.push({ type: 'heading', text });
      continue;
    }

    if (/^\s{0,3}#{1,6}\s*$/.test(rawLine)) {
      flushAll();
      continue;
    }

    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(rawLine)) {
      flushAll();
      continue;
    }

    const unordered = /^\s{0,3}[*-+]\s+(.+)$/.exec(rawLine);
    if (unordered) {
      flushParagraph();
      if (!list || list.ordered) {
        flushList();
        list = { ordered: false, items: [] };
      }
      list.items.push(unordered[1].trim());
      continue;
    }

    const ordered = /^\s{0,3}\d+[.)]\s+(.+)$/.exec(rawLine);
    if (ordered) {
      flushParagraph();
      if (!list || !list.ordered) {
        flushList();
        list = { ordered: true, items: [] };
      }
      list.items.push(ordered[1].trim());
      continue;
    }

    const quote = /^\s*>\s?(.*)$/.exec(rawLine);
    if (quote) {
      flushList();
      paragraph.push(quote[1].trim());
      continue;
    }

    flushList();
    paragraph.push(trimmed);
  }

  if (codeLines !== null) {
    blocks.push({ type: 'code', text: codeLines.join('\n') });
  }
  flushAll();
  return blocks;
};

export const FormattedMessage: React.FC<{ content: string }> = ({
  content,
}) => {
  const blocks = useMemo(() => parseBlocks(content), [content]);

  return (
    <div className="space-y-2">
      {blocks.map((block, index) => {
        if (block.type === 'heading') {
          return (
            <p key={index} className="font-semibold">
              {renderInline(block.text, `h-${index}`)}
            </p>
          );
        }
        if (block.type === 'paragraph') {
          return <p key={index}>{renderInline(block.text, `p-${index}`)}</p>;
        }
        if (block.type === 'code') {
          return (
            <pre
              key={index}
              className="overflow-x-auto rounded-xl bg-app-surface-2 p-3 font-mono text-xs leading-relaxed"
            >
              <code>{block.text}</code>
            </pre>
          );
        }
        if (block.ordered) {
          return (
            <ol key={index} className="list-decimal space-y-1 pl-5">
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>
                  {renderInline(item, `ol-${index}-${itemIndex}`)}
                </li>
              ))}
            </ol>
          );
        }
        return (
          <ul key={index} className="list-disc space-y-1 pl-5">
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex}>
                {renderInline(item, `ul-${index}-${itemIndex}`)}
              </li>
            ))}
          </ul>
        );
      })}
    </div>
  );
};
