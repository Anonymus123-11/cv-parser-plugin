import { useMemo } from 'react';
import type { ReactNode } from 'react';

/**
 * Renderer Markdown tối giản, viết tay.
 *
 * Chỉ dựng cây React element — không dùng `dangerouslySetInnerHTML`, nên mọi
 * văn bản do API trả về đều được React escape trước khi vào DOM. Hỗ trợ:
 * heading (`#`…`######`), đoạn văn, danh sách có thụt lề, trích dẫn, đường kẻ,
 * khối code và inline `**đậm**`, `*nghiêng*`, `` `code` ``, link http(s).
 */

type ListItem = { depth: number; ordered: boolean; text: string };

type Block =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; items: ListItem[] }
  | { kind: 'quote'; lines: string[] }
  | { kind: 'rule' }
  | { kind: 'code'; text: string };

const HEADING = /^(#{1,6})[ \t]+(.*)$/;
const BULLET = /^([ \t]*)[-*+•][ \t]+(.*)$/;
const ORDERED = /^([ \t]*)(\d{1,3})[.)][ \t]+(.*)$/;
const QUOTE = /^[ \t]*>[ \t]?(.*)$/;
const RULE = /^[ \t]*([-*_])[ \t]*(?:\1[ \t]*){2,}$/;
const FENCE = /^[ \t]*```/;

function indentDepth(whitespace: string): number {
  let width = 0;
  for (const char of whitespace) width += char === '\t' ? 4 : 1;
  return Math.min(3, Math.floor(width / 2));
}

function parseBlocks(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: ListItem[] = [];
  let quote: string[] = [];

  const flushParagraph = (): void => {
    if (paragraph.length === 0) return;
    blocks.push({ kind: 'paragraph', text: paragraph.join(' ').trim() });
    paragraph = [];
  };
  const flushList = (): void => {
    if (list.length === 0) return;
    blocks.push({ kind: 'list', items: list });
    list = [];
  };
  const flushQuote = (): void => {
    if (quote.length === 0) return;
    blocks.push({ kind: 'quote', lines: quote });
    quote = [];
  };
  const flushAll = (): void => {
    flushParagraph();
    flushList();
    flushQuote();
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';

    if (FENCE.test(line)) {
      flushAll();
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !FENCE.test(lines[index] ?? '')) {
        code.push(lines[index] ?? '');
        index += 1;
      }
      blocks.push({ kind: 'code', text: code.join('\n') });
      continue;
    }

    if (line.trim().length === 0) {
      flushAll();
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      flushAll();
      blocks.push({ kind: 'heading', level: (heading[1] ?? '#').length, text: heading[2] ?? '' });
      continue;
    }

    if (RULE.test(line)) {
      flushAll();
      blocks.push({ kind: 'rule' });
      continue;
    }

    const quoteMatch = QUOTE.exec(line);
    if (quoteMatch) {
      flushParagraph();
      flushList();
      quote.push(quoteMatch[1] ?? '');
      continue;
    }

    const ordered = ORDERED.exec(line);
    if (ordered) {
      flushParagraph();
      flushQuote();
      list.push({
        depth: indentDepth(ordered[1] ?? ''),
        ordered: true,
        text: ordered[3] ?? '',
      });
      continue;
    }

    const bullet = BULLET.exec(line);
    if (bullet) {
      flushParagraph();
      flushQuote();
      list.push({
        depth: indentDepth(bullet[1] ?? ''),
        ordered: false,
        text: bullet[2] ?? '',
      });
      continue;
    }

    flushList();
    flushQuote();
    paragraph.push(line.trim());
  }

  flushAll();
  return blocks;
}

const INLINE = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*\n]+\*|_[^_\n]+_|`[^`]+`|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))/g;

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;
  let index = 0;
  INLINE.lastIndex = 0;

  while ((match = INLINE.exec(text)) !== null) {
    const token = match[0];
    const start = match.index;
    if (start > cursor) nodes.push(text.slice(cursor, start));
    cursor = start + token.length;
    const key = `${keyPrefix}-i${(index += 1)}`;

    if (token.startsWith('**') || token.startsWith('__')) {
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>);
      continue;
    }
    if (token.startsWith('`')) {
      nodes.push(<code key={key}>{token.slice(1, -1)}</code>);
      continue;
    }
    if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(token);
      if (linkMatch) {
        nodes.push(
          <a key={key} href={linkMatch[2] ?? '#'} target="_blank" rel="noreferrer noopener">
            {linkMatch[1] ?? ''}
          </a>,
        );
        continue;
      }
      nodes.push(token);
      continue;
    }
    nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
  }

  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

function renderList(items: ListItem[], keyPrefix: string): ReactNode {
  type Nested = { items: ListItem[]; start: number; end: number };

  const buildLevel = (depth: number, start: number): Nested => {
    let i = start;
    while (i < items.length) {
      const item = items[i];
      if (!item) break;
      if (item.depth < depth) break;
      i += 1;
      while (i < items.length) {
        const next = items[i];
        if (!next || next.depth <= depth) break;
        i += 1;
      }
    }
    return { items, start, end: i };
  };

  const renderLevel = (depth: number, from: number, to: number, key: string): ReactNode[] => {
    const nodes: ReactNode[] = [];
    let i = from;
    let counter = 0;
    while (i < to) {
      const item = items[i];
      if (!item) break;
      counter += 1;
      const children = buildLevel(depth + 1, i + 1);
      const childNodes =
        item.depth > depth || children.end > i + 1
          ? renderLevel(depth + 1, i + 1, children.end, `${key}-c${i}`)
          : [];
      const content = (
        <>
          {renderInline(item.text, `${key}-t${i}`)}
          {childNodes.length > 0 ? <ul className="md-sublist">{childNodes}</ul> : null}
        </>
      );
      nodes.push(<li key={`${key}-l${i}`}>{content}</li>);
      i = children.end > i + 1 ? children.end : i + 1;
    }
    return nodes;
  };

  const first = items[0];
  const ordered = first?.ordered ?? false;
  const nodes = renderLevel(0, 0, items.length, `${keyPrefix}-ul`);
  return ordered ? (
    <ol key={`${keyPrefix}-ol`}>{nodes}</ol>
  ) : (
    <ul key={`${keyPrefix}-list`}>{nodes}</ul>
  );
}

export default function Markdown({ text }: { text: string }): React.ReactElement | null {
  const blocks = useMemo(() => parseBlocks(text), [text]);

  if (text.trim().length === 0) return null;

  return (
    <div className="markdown">
      {blocks.map((block, index) => {
        const key = `b${index}`;
        switch (block.kind) {
          case 'heading': {
            const Tag = (`h${Math.min(6, Math.max(3, block.level + 2))}` as 'h3');
            return <Tag key={key}>{renderInline(block.text, key)}</Tag>;
          }
          case 'paragraph':
            return <p key={key}>{renderInline(block.text, key)}</p>;
          case 'list':
            return <div key={key}>{renderList(block.items, key)}</div>;
          case 'quote':
            return (
              <blockquote key={key}>
                {block.lines.map((line, lineIndex) => (
                  <p key={`${key}-q${lineIndex}`}>{renderInline(line, `${key}-q${lineIndex}`)}</p>
                ))}
              </blockquote>
            );
          case 'rule':
            return <hr key={key} />;
          case 'code':
            return (
              <pre key={key}>
                <code>{block.text}</code>
              </pre>
            );
          default:
            return null;
        }
      })}
    </div>
  );
}
