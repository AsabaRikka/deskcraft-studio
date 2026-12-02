import { Plus, Trash } from '@phosphor-icons/react';

export type SheetData = { name: string; rows: string[][]; truncated?: boolean };

function colIndexToLetter(idx: number): string {
  let n = idx;
  let out = '';
  while (n >= 0) {
    out = String.fromCharCode((n % 26) + 65) + out;
    n = Math.floor(n / 26) - 1;
  }
  return out;
}

interface Props {
  sheets: SheetData[];
  activeSheetIdx: number;
  viewMode: 'preview' | 'edit' | 'split';
  onSelectSheet: (idx: number) => void;
  onEnterEdit: () => void;
  onUpdateCell: (rowIdx: number, colIdx: number, val: string) => void;
  onAddRow: () => void;
  onAddCol: () => void;
  onDeleteRow: (rowIdx: number) => void;
}

export function SpreadsheetEditor({
  sheets,
  activeSheetIdx,
  viewMode,
  onSelectSheet,
  onEnterEdit,
  onUpdateCell,
  onAddRow,
  onAddCol,
  onDeleteRow,
}: Props) {
  const activeSheet = sheets[activeSheetIdx] || null;
  if (!activeSheet) return null;

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[var(--bg-surface)]">
      <div className="px-4 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/70 flex items-center justify-between gap-2 shrink-0 flex-wrap">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {sheets.map((s, idx) => (
            <button
              key={s.name + idx}
              onClick={() => onSelectSheet(idx)}
              className={`px-3 py-1 rounded-lg text-[12px] font-semibold cursor-pointer ${
                idx === activeSheetIdx
                  ? 'bg-[var(--bg-surface)] text-blue-600 dark:text-blue-400 shadow-2xs border border-[var(--border-subtle)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {s.name}
            </button>
          ))}
        </div>
        {viewMode !== 'preview' ? (
          <div className="flex items-center gap-1.5">
            <button
              onClick={onAddRow}
              className="px-2.5 py-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[11.5px] font-semibold text-[var(--ink-primary)] flex items-center gap-1 cursor-pointer"
            >
              <Plus size={12} weight="bold" />
              <span>加一行</span>
            </button>
            <button
              onClick={onAddCol}
              className="px-2.5 py-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[11.5px] font-semibold text-[var(--ink-primary)] flex items-center gap-1 cursor-pointer"
            >
              <Plus size={12} weight="bold" />
              <span>加一列</span>
            </button>
          </div>
        ) : (
          <span className="text-[11.5px] text-[var(--ink-muted)]">
            共 {activeSheet.rows.length} 行 × {activeSheet.rows[0]?.length || 0} 列 · 双击任意单元格或点右上角进入在线编辑
          </span>
        )}
      </div>

      <div className="flex-1 overflow-auto">
        <table className="w-full border-collapse text-[12.5px]">
          <thead className="sticky top-0 z-10 bg-[var(--bg-surface-muted)]">
            <tr>
              <th className="w-11 px-2 py-1.5 border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--ink-muted)] text-center">
                #
              </th>
              {(activeSheet.rows[0] || []).map((_, ci) => (
                <th
                  key={ci}
                  className="min-w-[120px] px-2.5 py-1.5 border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--ink-muted)] text-left"
                >
                  {colIndexToLetter(ci)}
                </th>
              ))}
              {viewMode !== 'preview' && <th className="w-9 border border-[var(--border-subtle)]" />}
            </tr>
          </thead>
          <tbody>
            {activeSheet.rows.map((row, ri) => (
              <tr key={ri} className="hover:bg-blue-500/[0.03]">
                <td className="px-2 py-1 border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--ink-muted)] text-center bg-[var(--bg-surface-muted)]/40">
                  {ri + 1}
                </td>
                {row.map((cell, ci) => (
                  <td
                    key={ci}
                    onDoubleClick={() => {
                      if (viewMode === 'preview') onEnterEdit();
                    }}
                    className="border border-[var(--border-subtle)] p-0 align-top"
                  >
                    {viewMode === 'preview' ? (
                      <div
                        className={`px-2.5 py-1.5 min-h-[28px] whitespace-pre-wrap ${
                          ri === 0 ? 'font-semibold text-[var(--ink-primary)]' : 'text-[var(--ink-secondary)]'
                        }`}
                      >
                        {cell}
                      </div>
                    ) : (
                      <input
                        type="text"
                        value={cell}
                        onChange={(e) => onUpdateCell(ri, ci, e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-transparent text-[var(--ink-primary)] outline-none focus:bg-blue-500/[0.08] focus:ring-1 focus:ring-inset focus:ring-blue-500"
                      />
                    )}
                  </td>
                ))}
                {viewMode !== 'preview' && (
                  <td className="border border-[var(--border-subtle)] text-center">
                    <button
                      onClick={() => onDeleteRow(ri)}
                      title="删除此行"
                      className="p-1 text-[var(--ink-muted)] hover:text-rose-600 cursor-pointer"
                    >
                      <Trash size={12} />
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
