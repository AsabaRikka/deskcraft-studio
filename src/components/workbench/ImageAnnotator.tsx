import type React from 'react';
import {
  ArrowCounterClockwise,
  Square,
  Pencil,
  TextT,
  ArrowClockwise,
} from '@phosphor-icons/react';

export type CanvasAction =
  | { kind: 'rect'; x: number; y: number; w: number; h: number; color: string; width: number }
  | { kind: 'pen'; points: { x: number; y: number }[]; color: string; width: number }
  | { kind: 'text'; x: number; y: number; text: string; color: string; size: number };

interface Props {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  imgTool: 'rect' | 'pen' | 'text';
  imgColor: string;
  actionCount: number;
  onChangeTool: (tool: 'rect' | 'pen' | 'text') => void;
  onChangeColor: (color: string) => void;
  onRotate: () => void;
  onUndo: () => void;
  onMouseDown: (e: React.MouseEvent<HTMLCanvasElement>) => void;
  onMouseMove: (e: React.MouseEvent<HTMLCanvasElement>) => void;
  onMouseUp: () => void;
}

export function ImageAnnotator({
  canvasRef,
  imgTool,
  imgColor,
  actionCount,
  onChangeTool,
  onChangeColor,
  onRotate,
  onUndo,
  onMouseDown,
  onMouseMove,
  onMouseUp,
}: Props) {
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="px-4 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-3 flex-wrap shrink-0">
        <div className="flex items-center gap-1.5">
          {[
            { id: 'rect', label: '红框标注', Icon: Square },
            { id: 'pen', label: '画笔涂鸦', Icon: Pencil },
            { id: 'text', label: '添加文字', Icon: TextT },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => onChangeTool(id as 'rect' | 'pen' | 'text')}
              className={`px-2.5 py-1 rounded-lg text-[12px] font-semibold flex items-center gap-1 cursor-pointer ${
                imgTool === id
                  ? 'bg-blue-600 text-white'
                  : 'bg-[var(--bg-surface-muted)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <Icon size={14} weight="bold" />
              <span>{label}</span>
            </button>
          ))}
          <div className="w-px h-5 bg-[var(--border-subtle)] mx-1" />
          {['#EF4444', '#2563EB', '#10B981', '#F59E0B', '#0F172A'].map((c) => (
            <button
              key={c}
              onClick={() => onChangeColor(c)}
              style={{ backgroundColor: c }}
              className={`w-5 h-5 rounded-full cursor-pointer ${
                imgColor === c ? 'ring-2 ring-offset-2 ring-blue-500 scale-110' : 'opacity-80 hover:opacity-100'
              }`}
            />
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={onRotate}
            className="px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] flex items-center gap-1 cursor-pointer"
          >
            <ArrowClockwise size={13} />
            <span>旋转 90°</span>
          </button>
          <button
            disabled={actionCount === 0}
            onClick={onUndo}
            className="px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-40 flex items-center gap-1 cursor-pointer"
          >
            <ArrowCounterClockwise size={13} />
            <span>撤销一笔</span>
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto flex items-center justify-center p-5 bg-slate-900/[0.06] dark:bg-black/45">
        <canvas
          ref={canvasRef}
          onMouseDown={onMouseDown}
          onMouseMove={onMouseMove}
          onMouseUp={onMouseUp}
          onMouseLeave={onMouseUp}
          className="max-w-full max-h-full rounded-xl shadow-lg cursor-crosshair bg-white"
        />
      </div>
    </div>
  );
}
