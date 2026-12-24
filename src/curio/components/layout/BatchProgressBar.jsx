import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Pulse, Sparkle, X, CheckCircle } from '@phosphor-icons/react';

export function BatchProgressBar({ task, onCancel, onDismiss }) {
  if (!task) return null;

  const isRunning = task.status === 'running';
  const pct = task.total > 0 ? Math.min(100, Math.round((task.completed / task.total) * 100)) : 0;
  const isHealth = task.type === 'health-check';

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 24 }}
        className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-[460px]"
      >
        <div className="bg-[#111214] text-white rounded-2xl px-4 py-3.5 shadow-[0_18px_42px_-12px_rgba(17,18,20,0.45)] border border-white/10 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              {isRunning ? (
                isHealth ? (
                  <Pulse size={16} weight="bold" className="text-emerald-400 shrink-0 animate-pulse" />
                ) : (
                  <Sparkle size={16} weight="fill" className="text-blue-400 shrink-0 animate-pulse" />
                )
              ) : (
                <CheckCircle size={16} weight="fill" className="text-emerald-400 shrink-0" />
              )}

              <div className="min-w-0">
                <div className="text-[13px] font-medium truncate">
                  {isRunning
                    ? isHealth
                      ? `正在测活 (${task.completed}/${task.total})`
                      : `正在智能整理与生成概要 (${task.completed}/${task.total})`
                    : task.status === 'cancelled'
                      ? `任务已取消（已完成 ${task.completed}/${task.total}）`
                      : isHealth
                        ? `测活完成 · 可用 ${task.liveCount} · 重定向 ${task.redirectCount} · 失效 ${task.deadCount}`
                        : `智能整理完成 · 成功更新 ${task.succeeded} 条书签`}
                </div>
                {isRunning && task.currentTitle && (
                  <div className="text-[11.5px] text-white/55 truncate mt-0.5">
                    {task.currentTitle}
                  </div>
                )}
              </div>
            </div>

            {isRunning ? (
              <button
                type="button"
                onClick={() => onCancel(task.id)}
                className="text-[12px] text-white/70 hover:text-white px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/15 shrink-0 cursor-pointer"
              >
                停止
              </button>
            ) : (
              <button
                type="button"
                onClick={onDismiss}
                className="p-1 rounded-full text-white/60 hover:text-white hover:bg-white/10 shrink-0 cursor-pointer"
                aria-label="关闭提示"
              >
                <X size={15} />
              </button>
            )}
          </div>

          <div className="h-1.5 rounded-full bg-white/12 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                isHealth ? 'bg-emerald-400' : 'bg-[#3B82F6]'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
