import React, { useMemo, useState } from 'react';
import {
  Sun,
  Star,
  CalendarBlank,
  ListChecks,
  CheckCircle,
  Plus,
  Check,
  Trash,
  ArrowUpRight,
  ArrowsClockwise,
  PlugsConnected,
  CaretDown,
  CaretRight,
  LinkSimple,
  ListBullets,
} from '@phosphor-icons/react';

export function TodoWorkspace({
  todoState,
  onCreateList,
  onDeleteList,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
  onSyncMsTodo,
  onOpenConnectModal,
  onOpenBookmarkById,
}) {
  const lists = todoState?.lists || [];
  const tasks = todoState?.tasks || [];
  const msStatus = todoState?.msStatus || { connected: false };

  const [view, setView] = useState('myday'); // 'myday' | 'important' | 'planned' | 'all' | 'completed' | `list:<id>`
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newDueDate, setNewDueDate] = useState('');
  const [newImportant, setNewImportant] = useState(false);
  const [newListTitle, setNewListTitle] = useState('');
  const [expandedTaskId, setExpandedTaskId] = useState(null);
  const [newStepText, setNewStepText] = useState('');
  const [syncing, setSyncing] = useState(false);

  const todayStr = new Date().toISOString().slice(0, 10);
  const tomorrowStr = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  const activeListId = view.startsWith('list:') ? view.slice(5) : null;

  const counts = useMemo(() => {
    const openTasks = tasks.filter((t) => t.status !== 'completed');
    const byList = {};
    for (const l of lists) byList[l.id] = 0;
    for (const t of openTasks) {
      byList[t.listId] = (byList[t.listId] || 0) + 1;
    }
    return {
      myday: openTasks.filter((t) => t.myDay || t.dueDate === todayStr).length,
      important: openTasks.filter((t) => t.importance === 'high').length,
      planned: openTasks.filter((t) => Boolean(t.dueDate)).length,
      all: openTasks.length,
      completed: tasks.filter((t) => t.status === 'completed').length,
      byList,
    };
  }, [tasks, lists, todayStr]);

  const filteredTasks = useMemo(() => {
    let list = tasks.filter((t) => {
      if (view === 'completed') return t.status === 'completed';
      if (view === 'myday') return t.status !== 'completed' && (t.myDay || t.dueDate === todayStr);
      if (view === 'important') return t.status !== 'completed' && t.importance === 'high';
      if (view === 'planned') return t.status !== 'completed' && Boolean(t.dueDate);
      if (activeListId) return t.listId === activeListId;
      return t.status !== 'completed';
    });

    return [...list].sort((a, b) => {
      if (a.status !== b.status) return a.status === 'completed' ? 1 : -1;
      if (a.importance !== b.importance) return a.importance === 'high' ? -1 : 1;
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });
  }, [tasks, view, activeListId, todayStr]);

  const activeHeading = (() => {
    if (view === 'myday') return '我的一天';
    if (view === 'important') return '重要任务';
    if (view === 'planned') return '计划内日程';
    if (view === 'completed') return '已完成';
    if (activeListId) return lists.find((l) => l.id === activeListId)?.title || '任务清单';
    return '全部待办';
  })();

  const handleAddTask = async (e) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    await onCreateTask({
      title: newTaskTitle.trim(),
      listId: activeListId || lists.find((l) => l.isDefault)?.id || lists[0]?.id,
      dueDate: newDueDate || (view === 'planned' ? todayStr : null),
      importance: newImportant || view === 'important' ? 'high' : 'normal',
      myDay: view === 'myday' || !activeListId,
    });
    setNewTaskTitle('');
    setNewDueDate('');
    setNewImportant(false);
  };

  const handleAddList = async (e) => {
    e.preventDefault();
    if (!newListTitle.trim()) return;
    const res = await onCreateList(newListTitle.trim());
    setNewListTitle('');
    if (res?.list?.id) setView(`list:${res.list.id}`);
  };

  const handleAddStep = async (task) => {
    if (!newStepText.trim()) return;
    const nextSteps = [
      ...(task.steps || []),
      { id: `${Date.now()}`, title: newStepText.trim(), completed: false },
    ];
    await onUpdateTask(task.id, { steps: nextSteps });
    setNewStepText('');
  };

  const handleToggleStep = async (task, stepId) => {
    const nextSteps = (task.steps || []).map((s) =>
      s.id === stepId ? { ...s, completed: !s.completed } : s
    );
    await onUpdateTask(task.id, { steps: nextSteps });
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      await onSyncMsTodo();
    } finally {
      setSyncing(false);
    }
  };

  const navBtn = (key, label, count, Icon, iconClass = '') => {
    const active = view === key;
    return (
      <button
        key={key}
        type="button"
        onClick={() => setView(key)}
        className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13px] transition-colors cursor-pointer ${
          active
            ? 'bg-[#111214] text-white font-medium shadow-xs'
            : 'text-[#4B505A] hover:bg-black/[0.04] hover:text-[#111214]'
        }`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <Icon size={15} weight={active ? 'fill' : 'regular'} className={active ? 'text-white' : iconClass} />
          <span className="truncate">{label}</span>
        </span>
        <span
          className={`text-[11px] tabular-nums px-1.5 py-0.5 rounded-full ${
            active ? 'bg-white/15 text-white/90' : 'text-[#8E95A2]'
          }`}
        >
          {count}
        </span>
      </button>
    );
  };

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-baseline gap-3">
            <h1 className="text-[26px] font-semibold tracking-[-0.025em] text-[#111214]">
              {activeHeading}
            </h1>
            <span className="text-[13px] text-[#8E95A2] tabular-nums">
              {filteredTasks.length} 条计划
            </span>
          </div>
          <p className="text-[12.5px] text-[#8E95A2] mt-0.5">
            把收藏的网页、视频与 AI 对话落地成可执行行动，并支持与 Microsoft To Do 实时双向同步
          </p>
        </div>

        {/* Microsoft To Do Connection Controls */}
        <div className="flex items-center gap-2 shrink-0">
          {msStatus.connected ? (
            <>
              <button
                type="button"
                disabled={syncing}
                onClick={handleSync}
                className="h-9.5 px-4 rounded-full bg-white border border-emerald-200 text-emerald-800 hover:bg-emerald-50 text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <ArrowsClockwise size={14} className={syncing ? 'animate-spin' : ''} />
                <span>同步 Microsoft To Do</span>
              </button>
              <button
                type="button"
                onClick={onOpenConnectModal}
                className="h-9.5 px-3.5 rounded-full bg-white border border-black/[0.08] hover:bg-[#F3F4F6] text-[12.5px] text-[#4B505A] font-medium cursor-pointer"
              >
                {msStatus.accountName || '账号设置'}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onOpenConnectModal}
              className="h-9.5 px-4 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[13px] font-medium shadow-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <PlugsConnected size={15} weight="bold" />
              <span>连接 Microsoft To Do</span>
            </button>
          )}
        </div>
      </div>

      {/* Main 2-column Plans Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-6 items-start">
        {/* Left List Panel */}
        <div className="bg-white rounded-2xl border border-black/[0.06] p-3 space-y-4 shadow-[0_1px_2px_rgba(17,18,20,0.03)]">
          <div className="space-y-0.5">
            {navBtn('myday', '我的一天', counts.myday, Sun, 'text-amber-500')}
            {navBtn('important', '重要任务', counts.important, Star, 'text-rose-500')}
            {navBtn('planned', '计划内', counts.planned, CalendarBlank, 'text-[#2563EB]')}
            {navBtn('all', '全部待办', counts.all, ListChecks, 'text-emerald-600')}
            {navBtn('completed', '已完成', counts.completed, CheckCircle, 'text-zinc-400')}
          </div>

          <div className="pt-3 border-t border-black/[0.06] space-y-1">
            <div className="px-2.5 pb-1 text-[11px] font-medium text-[#8E95A2] tracking-[0.04em]">
              我的清单 {msStatus.connected ? '· MS To Do' : ''}
            </div>
            {lists.map((l) => {
              const key = `list:${l.id}`;
              const active = view === key;
              return (
                <div key={l.id} className="group flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setView(key)}
                    className={`flex-1 flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl text-[13px] transition-colors cursor-pointer min-w-0 ${
                      active
                        ? 'bg-[#111214] text-white font-medium'
                        : 'text-[#4B505A] hover:bg-black/[0.04]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <ListBullets size={14} className="shrink-0" />
                      <span className="truncate">{l.title}</span>
                    </span>
                    <span className={`text-[11px] tabular-nums ${active ? 'text-white/80' : 'text-[#8E95A2]'}`}>
                      {counts.byList[l.id] || 0}
                    </span>
                  </button>
                  {!l.isDefault && (
                    <button
                      type="button"
                      onClick={() => onDeleteList(l.id)}
                      title="删除清单"
                      className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg text-[#8E95A2] hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash size={13} />
                    </button>
                  )}
                </div>
              );
            })}

            <form onSubmit={handleAddList} className="pt-2 flex gap-1.5">
              <input
                type="text"
                value={newListTitle}
                onChange={(e) => setNewListTitle(e.target.value)}
                placeholder="新建清单…"
                className="flex-1 min-w-0 h-8.5 px-2.5 rounded-xl bg-[#FAFAFA] border border-black/[0.08] text-[12px] text-[#111214] focus:outline-none focus:bg-white focus:border-[#2563EB]"
              />
              <button
                type="submit"
                disabled={!newListTitle.trim()}
                className="w-8.5 h-8.5 rounded-xl bg-[#F3F4F6] hover:bg-[#111214] hover:text-white text-[#111214] flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40"
                aria-label="添加清单"
              >
                <Plus size={14} weight="bold" />
              </button>
            </form>
          </div>
        </div>

        {/* Right Tasks Stage */}
        <div className="space-y-4">
          {/* Quick-Add Composer */}
          {view !== 'completed' && (
            <form
              onSubmit={handleAddTask}
              className="bg-white rounded-2xl border border-black/[0.07] p-3.5 shadow-[0_2px_12px_-4px_rgba(17,18,20,0.06)] space-y-2.5"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-5 h-5 rounded-full border-2 border-black/[0.18] shrink-0 ml-1" />
                <input
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="添加一条新计划或待办事项，按回车创建…"
                  className="flex-1 h-9 bg-transparent text-[14px] text-[#111214] placeholder:text-[#8E95A2] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!newTaskTitle.trim()}
                  className="h-9 px-4 rounded-full bg-[#111214] hover:bg-[#23252A] text-white text-[12.5px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 shrink-0"
                >
                  <Plus size={14} weight="bold" />
                  <span>添加</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 pl-8 pt-1 border-t border-black/[0.04]">
                <button
                  type="button"
                  onClick={() => setNewDueDate(newDueDate === todayStr ? '' : todayStr)}
                  className={`h-7 px-2.5 rounded-full text-[11.5px] border transition-colors cursor-pointer ${
                    newDueDate === todayStr
                      ? 'bg-blue-50 text-[#2563EB] border-blue-200'
                      : 'bg-[#FAFAFA] text-[#5A606B] border-black/[0.06] hover:bg-[#F3F4F6]'
                  }`}
                >
                  今天截止
                </button>
                <button
                  type="button"
                  onClick={() => setNewDueDate(newDueDate === tomorrowStr ? '' : tomorrowStr)}
                  className={`h-7 px-2.5 rounded-full text-[11.5px] border transition-colors cursor-pointer ${
                    newDueDate === tomorrowStr
                      ? 'bg-blue-50 text-[#2563EB] border-blue-200'
                      : 'bg-[#FAFAFA] text-[#5A606B] border-black/[0.06] hover:bg-[#F3F4F6]'
                  }`}
                >
                  明天截止
                </button>
                <input
                  type="date"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  className="h-7 px-2 rounded-full bg-[#FAFAFA] border border-black/[0.06] text-[11.5px] text-[#5A606B] focus:outline-none focus:border-[#2563EB]"
                  aria-label="选择截止日期"
                />
                <button
                  type="button"
                  onClick={() => setNewImportant((v) => !v)}
                  className={`h-7 px-2.5 rounded-full text-[11.5px] border inline-flex items-center gap-1 cursor-pointer ${
                    newImportant
                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                      : 'bg-[#FAFAFA] text-[#5A606B] border-black/[0.06] hover:bg-[#F3F4F6]'
                  }`}
                >
                  <Star size={12} weight={newImportant ? 'fill' : 'regular'} />
                  重要
                </button>
              </div>
            </form>
          )}

          {/* Task List */}
          {filteredTasks.length === 0 ? (
            <div className="bg-white rounded-2xl border border-black/[0.06] py-14 text-center space-y-2">
              <div className="text-[15px] font-semibold text-[#111214]">这里暂时没有计划</div>
              <p className="text-[12.5px] text-[#8E95A2]">
                在上方直接新建一条计划，或回到「知识画廊」将任意书签 / 视频 / AI 对话一键转为待办。
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredTasks.map((task) => {
                const isDone = task.status === 'completed';
                const isExpanded = expandedTaskId === task.id;
                const isOverdue = !isDone && task.dueDate && task.dueDate < todayStr;
                const doneSteps = (task.steps || []).filter((s) => s.completed).length;

                return (
                  <div
                    key={task.id}
                    className={`bg-white rounded-2xl border transition-all ${
                      isDone
                        ? 'border-black/[0.04] opacity-70'
                        : 'border-black/[0.06] shadow-[0_1px_2px_rgba(17,18,20,0.03)] hover:border-black/[0.12]'
                    }`}
                  >
                    <div className="px-4 py-3.5 flex items-start gap-3">
                      {/* Check Circle */}
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateTask(task.id, {
                            status: isDone ? 'notStarted' : 'completed',
                          })
                        }
                        aria-label={isDone ? '标记未完成' : '标记已完成'}
                        className={`mt-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                          isDone
                            ? 'bg-[#111214] border-[#111214] text-white'
                            : 'border-black/[0.22] hover:border-[#2563EB] text-transparent'
                        }`}
                      >
                        <Check size={11} weight="bold" />
                      </button>

                      {/* Main Content */}
                      <div className="flex-1 min-w-0">
                        <div
                          onClick={() => setExpandedTaskId(isExpanded ? null : task.id)}
                          className={`text-[14px] font-medium leading-snug cursor-pointer ${
                            isDone ? 'line-through text-[#8E95A2]' : 'text-[#111214]'
                          }`}
                        >
                          {task.title}
                        </div>

                        {/* Meta pills row */}
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11.5px]">
                          {task.dueDate && (
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border tabular-nums ${
                                isOverdue
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : task.dueDate === todayStr
                                    ? 'bg-blue-50 text-[#2563EB] border-blue-200'
                                    : 'bg-[#F3F4F6] text-[#5A606B] border-transparent'
                              }`}
                            >
                              <CalendarBlank size={11} />
                              {task.dueDate === todayStr ? '今天' : task.dueDate}
                            </span>
                          )}

                          {task.steps?.length > 0 && (
                            <span className="text-[#6B7280] tabular-nums">
                              步骤 {doneSteps}/{task.steps.length}
                            </span>
                          )}

                          {task.remoteId && (
                            <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                              MS To Do 已同步
                            </span>
                          )}

                          {task.sourceUrl && (
                            <div className="inline-flex items-center gap-1">
                              {task.sourceBookmarkId && (
                                <button
                                  type="button"
                                  onClick={() => onOpenBookmarkById?.(task.sourceBookmarkId)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#3F444E] cursor-pointer"
                                >
                                  <LinkSimple size={11} />
                                  <span>查看原收藏</span>
                                </button>
                              )}
                              <a
                                href={task.sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 text-[#2563EB] hover:underline"
                              >
                                <span>直达原页</span>
                                <ArrowUpRight size={11} />
                              </a>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Right quick icons */}
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onUpdateTask(task.id, { myDay: !task.myDay })}
                          title={task.myDay ? '移出我的一天' : '加入我的一天'}
                          className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                            task.myDay
                              ? 'text-amber-500 bg-amber-50'
                              : 'text-[#8E95A2] hover:bg-[#F3F4F6] hover:text-[#111214]'
                          }`}
                        >
                          <Sun size={15} weight={task.myDay ? 'fill' : 'regular'} />
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onUpdateTask(task.id, {
                              importance: task.importance === 'high' ? 'normal' : 'high',
                            })
                          }
                          title={task.importance === 'high' ? '取消重要标记' : '标记为重要'}
                          className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                            task.importance === 'high'
                              ? 'text-rose-500 bg-rose-50'
                              : 'text-[#8E95A2] hover:bg-[#F3F4F6] hover:text-[#111214]'
                          }`}
                        >
                          <Star size={15} weight={task.importance === 'high' ? 'fill' : 'regular'} />
                        </button>

                        <button
                          type="button"
                          onClick={() => setExpandedTaskId(isExpanded ? null : task.id)}
                          className="w-8 h-8 rounded-full text-[#8E95A2] hover:bg-[#F3F4F6] hover:text-[#111214] flex items-center justify-center cursor-pointer"
                          aria-label="展开详情"
                        >
                          {isExpanded ? <CaretDown size={14} /> : <CaretRight size={14} />}
                        </button>

                        <button
                          type="button"
                          onClick={() => onDeleteTask(task.id)}
                          title="删除任务"
                          className="w-8 h-8 rounded-full text-[#8E95A2] hover:bg-rose-50 hover:text-rose-600 flex items-center justify-center cursor-pointer"
                        >
                          <Trash size={14} />
                        </button>
                      </div>
                    </div>

                    {/* Expanded Details: Checklist Steps + Notes + Due Date */}
                    {isExpanded && (
                      <div className="px-12 pb-4 pt-2 border-t border-black/[0.045] space-y-3 bg-[#FAFAFA]/60 rounded-b-2xl">
                        {/* Steps */}
                        <div className="space-y-1.5">
                          {(task.steps || []).map((step) => (
                            <div key={step.id} className="flex items-center gap-2 text-[12.5px]">
                              <button
                                type="button"
                                onClick={() => handleToggleStep(task, step.id)}
                                className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 cursor-pointer ${
                                  step.completed
                                    ? 'bg-[#2563EB] border-[#2563EB] text-white'
                                    : 'border-black/[0.2] bg-white text-transparent'
                                }`}
                              >
                                <Check size={9} weight="bold" />
                              </button>
                              <span
                                className={`flex-1 ${
                                  step.completed ? 'line-through text-[#8E95A2]' : 'text-[#2A2D34]'
                                }`}
                              >
                                {step.title}
                              </span>
                            </div>
                          ))}

                          <div className="flex items-center gap-2 pt-1">
                            <input
                              type="text"
                              value={newStepText}
                              onChange={(e) => setNewStepText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleAddStep(task);
                                }
                              }}
                              placeholder="添加子步骤，回车确认…"
                              className="flex-1 h-8 px-2.5 rounded-lg bg-white border border-black/[0.08] text-[12px] focus:outline-none focus:border-[#2563EB]"
                            />
                            <button
                              type="button"
                              onClick={() => handleAddStep(task)}
                              className="h-8 px-2.5 rounded-lg bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[11.5px] font-medium text-[#111214] cursor-pointer"
                            >
                              添加步骤
                            </button>
                          </div>
                        </div>

                        {/* Notes & Due Date */}
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11.5px] text-[#6B7280]">截止日期：</span>
                          <input
                            type="date"
                            value={task.dueDate || ''}
                            onChange={(e) =>
                              onUpdateTask(task.id, { dueDate: e.target.value || null })
                            }
                            className="h-7.5 px-2.5 rounded-lg bg-white border border-black/[0.08] text-[12px] text-[#111214]"
                          />
                          {task.dueDate && (
                            <button
                              type="button"
                              onClick={() => onUpdateTask(task.id, { dueDate: null })}
                              className="text-[11.5px] text-[#8E95A2] hover:text-[#111214] cursor-pointer"
                            >
                              清除
                            </button>
                          )}
                        </div>

                        {task.body && (
                          <div className="text-[12px] text-[#5A606B] whitespace-pre-wrap leading-relaxed bg-white rounded-xl p-3 border border-black/[0.05]">
                            {task.body}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
