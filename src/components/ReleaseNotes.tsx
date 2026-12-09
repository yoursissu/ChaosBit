import { Fragment, useMemo, type ReactNode } from "react";

/**
 * Small Markdown renderer for GitHub release notes: headings, bold, italics,
 * inline code, links, bullets, quotes and line breaks. No dependency.
 */

function inline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|_[^_]+_|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let index = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const token = match[0];
    const key = `${keyPrefix}-${index++}`;
    if (token.startsWith("**") || token.startsWith("__")) {
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("`")) {
      nodes.push(<code key={key}>{token.slice(1, -1)}</code>);
    } else if (token.startsWith("[")) {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (linkMatch) {
        nodes.push(
          <a key={key} href={linkMatch[2]} target="_blank" rel="noopener noreferrer">
            {linkMatch[1]}
          </a>
        );
      } else nodes.push(token);
    } else {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    }
    last = match.index + token.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

type Block =
  | { kind: "heading"; text: string }
  | { kind: "bullet"; text: string }
  | { kind: "quote"; text: string }
  | { kind: "rule" }
  | { kind: "para"; text: string };

function parse(text: string): Block[] {
  const blocks: Block[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (!line.trim()) continue;
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      blocks.push({ kind: "rule" });
      continue;
    }
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (heading) {
      blocks.push({ kind: "heading", text: heading[1] });
      continue;
    }
    const bullet = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line);
    if (bullet) {
      blocks.push({ kind: "bullet", text: bullet[1] });
      continue;
    }
    const quote = /^\s*>\s?(.*)$/.exec(line);
    if (quote) {
      blocks.push({ kind: "quote", text: quote[1] });
      continue;
    }
    blocks.push({ kind: "para", text: line.trim() });
  }
  return blocks;
}

export function ReleaseNotes({ text, className = "" }: { text: string; className?: string }) {
  const blocks = useMemo(() => parse(text), [text]);
  if (!blocks.length) return null;

  const out: ReactNode[] = [];
  let bullets: string[] = [];
  const flush = (key: string) => {
    if (!bullets.length) return;
    out.push(
      <ul className="rn-list" key={`ul-${key}`}>
        {bullets.map((item, i) => (
          <li key={`${key}-${i}`}>{inline(item, `${key}-${i}`)}</li>
        ))}
      </ul>
    );
    bullets = [];
  };

  blocks.forEach((block, i) => {
    if (block.kind !== "bullet") flush(String(i));
    if (block.kind === "heading") {
      out.push(
        <p className="rn-heading" key={`h-${i}`}>
          {inline(block.text, `h-${i}`)}
        </p>
      );
    } else if (block.kind === "bullet") {
      bullets.push(block.text);
    } else if (block.kind === "quote") {
      out.push(
        <blockquote className="rn-quote" key={`q-${i}`}>
          {inline(block.text, `q-${i}`)}
        </blockquote>
      );
    } else if (block.kind === "rule") {
      out.push(<hr className="rn-rule" key={`r-${i}`} />);
    } else {
      out.push(
        <p className="rn-para" key={`p-${i}`}>
          {inline(block.text, `p-${i}`)}
        </p>
      );
    }
  });
  flush("end");

  return <div className={`release-notes ${className}`.trim()}>{out.map((node, i) => <Fragment key={i}>{node}</Fragment>)}</div>;
}
