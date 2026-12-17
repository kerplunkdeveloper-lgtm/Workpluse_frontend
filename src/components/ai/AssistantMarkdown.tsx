"use client";

import Link from "next/link";
import { Fragment, type ReactNode } from "react";

/**
 * A small Markdown renderer for assistant answers: headings, paragraphs,
 * bullet and numbered lists, tables, bold, italic, inline code and links.
 * It never renders raw HTML. Links open only app paths ("/leaves") in place,
 * and https URLs in a new tab; anything else is shown as plain text.
 */
const INLINE = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\([^)\s]+\)|\*[^*\s][^*\n]*\*|_[^_\s][^_\n]*_)/g;

function inline(text: string, keyPrefix: string): ReactNode[] {
  const parts = text.split(INLINE).filter((part) => part !== "");
  return parts.map((part, index) => {
    const key = `${keyPrefix}-${index}`;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) return <strong key={key} className="font-semibold text-slate-900">{part.slice(2, -2)}</strong>;
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) return <code key={key} className="rounded bg-slate-100 px-1 py-0.5 text-[12px] text-slate-800">{part.slice(1, -1)}</code>;
    const link = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
    if (link) {
      const [, label, href] = link;
      if (/^\/(?!\/)[\w\-/?=&.#%]*$/.test(href)) return <Link key={key} href={href} className="font-semibold text-indigo-700 underline decoration-indigo-300 underline-offset-2 hover:text-indigo-900">{label}</Link>;
      if (/^https:\/\/[^\s"'<>]+$/.test(href)) return <a key={key} href={href} target="_blank" rel="noopener noreferrer" className="font-semibold text-indigo-700 underline decoration-indigo-300 underline-offset-2">{label}</a>;
      return <Fragment key={key}>{label}</Fragment>;
    }
    if ((part.startsWith("*") && part.endsWith("*")) || (part.startsWith("_") && part.endsWith("_"))) return <em key={key}>{part.slice(1, -1)}</em>;
    return <Fragment key={key}>{part}</Fragment>;
  });
}

const cells = (line: string) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
const isTableSeparator = (line: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);

export default function AssistantMarkdown({ content }: { content: string }) {
  const lines = String(content || "").replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    const key = `b${index}`;
    if (!line.trim()) { index += 1; continue; }

    if (line.trim().startsWith("|") && index + 1 < lines.length && isTableSeparator(lines[index + 1])) {
      const header = cells(line);
      const rows: string[][] = [];
      index += 2;
      while (index < lines.length && lines[index].trim().startsWith("|")) { rows.push(cells(lines[index])); index += 1; }
      blocks.push(
        <div key={key} className="my-2 max-w-full overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500"><tr>{header.map((cell, i) => <th key={i} className="whitespace-nowrap px-2.5 py-1.5 font-semibold">{inline(cell, `${key}h${i}`)}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">{rows.map((row, r) => <tr key={r}>{header.map((_, c) => <td key={c} className="px-2.5 py-1.5 text-slate-700">{inline(row[c] || "", `${key}r${r}c${c}`)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
      continue;
    }

    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      blocks.push(<p key={key} className="mt-2 font-bold text-slate-900">{inline(heading[2], key)}</p>);
      index += 1;
      continue;
    }

    if (/^\s*([-*•])\s+/.test(line)) {
      const items: string[] = [];
      while (index < lines.length && /^\s*([-*•])\s+/.test(lines[index])) { items.push(lines[index].replace(/^\s*([-*•])\s+/, "")); index += 1; }
      blocks.push(<ul key={key} className="my-1 list-disc space-y-0.5 pl-5">{items.map((item, i) => <li key={i}>{inline(item, `${key}-${i}`)}</li>)}</ul>);
      continue;
    }

    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (index < lines.length && /^\s*\d+[.)]\s+/.test(lines[index])) { items.push(lines[index].replace(/^\s*\d+[.)]\s+/, "")); index += 1; }
      blocks.push(<ol key={key} className="my-1 list-decimal space-y-0.5 pl-5">{items.map((item, i) => <li key={i}>{inline(item, `${key}-${i}`)}</li>)}</ol>);
      continue;
    }

    const paragraph: string[] = [];
    while (index < lines.length && lines[index].trim() && !/^\s*([-*•]|\d+[.)])\s+/.test(lines[index]) && !/^#{1,4}\s/.test(lines[index]) && !(lines[index].trim().startsWith("|") && index + 1 < lines.length && isTableSeparator(lines[index + 1]))) {
      paragraph.push(lines[index]);
      index += 1;
    }
    blocks.push(<p key={key} className="my-1">{paragraph.map((part, i) => <Fragment key={i}>{i > 0 && <br />}{inline(part, `${key}-${i}`)}</Fragment>)}</p>);
  }
  return <div className="space-y-1 break-words">{blocks}</div>;
}
