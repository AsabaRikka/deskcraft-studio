import React from 'react';
import { Check } from '@phosphor-icons/react';

function renderInline(text, keyPrefix = 'in') {
  if (!text) return null;
  const tokens = [];
  const regex =
    /(`[^`]+`|\*\*[^*]+\*\*|~~[^~]+~~|\*[^*]+\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g;
  let lastIndex = 0;
  let match;
  let idx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const raw = match[0];
    if (raw.startsWith('`')) {
      tokens.push(
        <code
          key={`${keyPrefix}-${idx++}`}
          className="px-1.5 py-0.5 rounded-md bg-[#F3F4F6] text-[#111214] font-mono text-[0.88em] border border-black/[0.05]"
        >
          {raw.slice(1, -1)}
        </code>
      );
    } else if (raw.startsWith('**')) {
      tokens.push(
        <strong key={`${keyPrefix}-${idx++}`} className="font-semibold text-[#111214]">
          {raw.slice(2, -2)}
        </strong>
      );
    } else if (raw.startsWith('~~')) {
      tokens.push(
        <del key={`${keyPrefix}-${idx++}`} className="text-[#8E95A2] line-through">
          {raw.slice(2, -2)}
        </del>
      );
    } else if (raw.startsWith('*')) {
      tokens.push(
        <em key={`${keyPrefix}-${idx++}`} className="italic">
          {raw.slice(1, -1)}
        </em>
      );
    } else if (raw.startsWith('[')) {
      tokens.push(
        <a
          key={`${keyPrefix}-${idx++}`}
          href={match[3]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#2563EB] underline underline-offset-2 hover:text-[#1D4ED8]"
        >
          {match[2]}
        </a>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens;
}

/**
 * Safe zero-dependency React Markdown renderer with interactive task checkboxes,
 * GFM tables, fenced code blocks, headings, lists, and blockquotes.
 */
export function MarkdownRenderer({ content = '', onToggleCheckbox }) {
  const lines = String(content || '').replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (line.trim().startsWith('```')) {
      const lang = line.trim().slice(3).trim();
      const codeLines = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1; // skip closing fence
      blocks.push(
        <div key={`code-${i}`} className="my-4 rounded-xl overflow-hidden border border-black/[0.07] bg-[#16181D] text-[#E5E7EB]">
          {lang && (
            <div className="px-3.5 py-1.5 text-[11px] font-mono text-white/50 border-b border-white/10">
              {lang}
            </div>
          )}
          <pre className="p-3.5 overflow-x-auto text-[12.5px] leading-relaxed font-mono m-0">
            <code>{codeLines.join('\n')}</code>
          </pre>
        </div>
      );
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      blocks.push(<hr key={`hr-${i}`} className="my-5 border-black/[0.08]" />);
      i += 1;
      continue;
    }

    // Headings
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const cls =
        level === 1
          ? 'text-[22px] font-semibold tracking-[-0.02em] text-[#111214] mt-2 mb-3 pb-2 border-b border-black/[0.06]'
          : level === 2
            ? 'text-[17px] font-semibold tracking-[-0.015em] text-[#111214] mt-5 mb-2'
            : level === 3
              ? 'text-[15px] font-semibold text-[#111214] mt-4 mb-1.5'
              : 'text-[13.5px] font-semibold text-[#2A2D34] mt-3 mb-1';
      blocks.push(
        <div key={`h-${i}`} className={cls}>
          {renderInline(text, `h-${i}`)}
        </div>
      );
      i += 1;
      continue;
    }

    // Blockquote
    if (line.trim().startsWith('>')) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`q-${i}`}
          className="my-3 pl-4 pr-3 py-2 border-l-3 border-[#2563EB] bg-[#F4F7FF]/70 rounded-r-xl text-[13.5px] text-[#3F444E] leading-relaxed"
        >
          {quoteLines.map((ql, idx) => (
            <div key={idx}>{renderInline(ql, `q-${i}-${idx}`)}</div>
          ))}
        </blockquote>
      );
      continue;
    }

    // GFM Table
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]+\s*$/.test(lines[i + 1])
    ) {
      const parseRow = (r) =>
        r
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headers = parseRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        rows.push(parseRow(lines[i]));
        i += 1;
      }
      blocks.push(
        <div key={`tbl-${i}`} className="my-4 overflow-x-auto rounded-xl border border-black/[0.07]">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead className="bg-[#FAFAFA] border-b border-black/[0.06]">
              <tr>
                {headers.map((h, hi) => (
                  <th key={hi} className="px-3.5 py-2 font-semibold text-[#111214]">
                    {renderInline(h, `th-${i}-${hi}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] bg-white">
              {rows.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => (
                    <td key={ci} className="px-3.5 py-2 text-[#4B505A]">
                      {renderInline(cell, `td-${i}-${ri}-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Lists & Task Checklists
    if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
      const listItems = [];
      while (i < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
        const lineIndex = i;
        const raw = lines[i];
        const indent = raw.match(/^(\s*)/)?.[1]?.length || 0;
        const taskMatch = raw.match(/^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/);
        if (taskMatch) {
          const checked = taskMatch[1].toLowerCase() === 'x';
          listItems.push(
            <li
              key={`li-${lineIndex}`}
              style={{ marginLeft: indent >= 2 ? 18 : 0 }}
              className="flex items-start gap-2 my-1 list-none"
            >
              <button
                type="button"
                onClick={() => onToggleCheckbox?.(lineIndex)}
                className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                  checked
                    ? 'bg-[#2563EB] border-[#2563EB] text-white'
                    : 'bg-white border-black/[0.22] text-transparent hover:border-[#2563EB]'
                }`}
              >
                <Check size={10} weight="bold" />
              </button>
              <span className={checked ? 'line-through text-[#8E95A2]' : 'text-[#2A2D34]'}>
                {renderInline(taskMatch[2], `chk-${lineIndex}`)}
              </span>
            </li>
          );
        } else {
          const itemText = raw.replace(/^\s*([-*+]|\d+\.)\s+/, '');
          listItems.push(
            <li
              key={`li-${lineIndex}`}
              style={{ marginLeft: indent >= 2 ? 18 : 0 }}
              className="flex items-start gap-2 my-1 list-none text-[#2A2D34]"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#8E95A2] mt-2 shrink-0" />
              <span>{renderInline(itemText, `ul-${lineIndex}`)}</span>
            </li>
          );
        }
        i += 1;
      }
      blocks.push(
        <ul key={`list-${i}`} className="my-2.5 pl-0 text-[13.5px] leading-relaxed">
          {listItems}
        </ul>
      );
      continue;
    }

    // Standard Paragraph
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('>') &&
      !/^\s*([-*+]|\d+\.)\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push(
      <p key={`p-${i}`} className="my-2.5 text-[14px] text-[#2A2D34] leading-[1.75]">
        {renderInline(paraLines.join(' '), `p-${i}`)}
      </p>
    );
  }

  return <div className="max-w-none">{blocks}</div>;
}
