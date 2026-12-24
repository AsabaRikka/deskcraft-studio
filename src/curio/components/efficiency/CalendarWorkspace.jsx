import React, { useMemo, useState } from 'react';
import {
  CaretLeft,
  CaretRight,
  Plus,
  Trash,
  Clock,
  MapPin,
  DownloadSimple,
  Check,
  ListChecks,
} from '@phosphor-icons/react';

const EVENT_COLORS = [
  { id: 'blue', label: '钴蓝', dot: 'bg-[#2563EB]', pill: 'bg-blue-50 text-[#1D4ED8] border-blue-200/70' },
  { id: 'emerald', label: '翠绿', dot: 'bg-emerald-500', pill: 'bg-emerald-50 text-emerald-800 border-emerald-200/70' },
  { id: 'amber', label: '暖橙', dot: 'bg-amber-500', pill: 'bg-amber-50 text-amber-800 border-amber-200/70' },
  { id: 'rose', label: '绯红', dot: 'bg-rose-500', pill: 'bg-rose-50 text-rose-800 border-rose-200/70' },
  { id: 'zinc', label: '石墨', dot: 'bg-[#111214]', pill: 'bg-zinc-100 text-[#111214] border-zinc-300/70' },
];

function getColor(id) {
  return EVENT_COLORS.find((c) => c.id === id) || EVENT_COLORS[0];
}

function toYmd(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

export function CalendarWorkspace({
  events,
  todoTasks,
  onCreateEvent,
  onDeleteEvent,
  onToggleTodoTask,
}) {
  const todayStr = toYmd(new Date());
  const [cursorDate, setCursorDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState(todayStr);

  // New event form state
  const [title, setTitle] = useState('');
  const [allDay, setAllDay] = useState(false);
  const [startTime, setStartTime] = useState('09:30');
  const [endTime, setEndTime] = useState('10:30');
  const [location, setLocation] = useState('');
  const [color, setColor] = useState('blue');
  const [notes, setNotes] = useState('');

  // Group events & due To Do tasks by YYYY-MM-DD
  const itemsByDate = useMemo(() => {
    const map = {};
    for (const evt of events) {
      if (!evt.date) continue;
      if (!map[evt.date]) map[evt.date] = { events: [], tasks: [] };
      map[evt.date].events.push(evt);
    }
    for (const t of todoTasks || []) {
      if (!t.dueDate) continue;
      if (!map[t.dueDate]) map[t.dueDate] = { events: [], tasks: [] };
      map[t.dueDate].tasks.push(t);
    }
    for (const k of Object.keys(map)) {
      map[k].events.sort((a, b) => (a.startTime || '00:00').localeCompare(b.startTime || '00:00'));
    }
    return map;
  }, [events, todoTasks]);

  // Build 42-cell Monday-first calendar grid
  const calendarCells = useMemo(() => {
    const year = cursorDate.getFullYear();
    const month = cursorDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // Mon=0 ... Sun=6
    const startDate = new Date(year, month, 1 - startOffset);

    const cells = [];
    for (let i = 0; i < 42; i += 1) {
      const d = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
      cells.push({
        ymd: toYmd(d),
        dayNum: d.getDate(),
        inMonth: d.getMonth() === month,
        isToday: toYmd(d) === todayStr,
      });
    }
    return cells;
  }, [cursorDate, todayStr]);

  const selectedData = itemsByDate[selectedDate] || { events: [], tasks: [] };

  const selectedDateLabel = useMemo(() => {
    const [y, m, d] = selectedDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const w = WEEKDAYS[(dt.getDay() + 6) % 7];
    return `${y}年${m}月${d}日 · 星期${w}`;
  }, [selectedDate]);

  const handleAddEvent = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    await onCreateEvent({
      title: title.trim(),
      date: selectedDate,
      allDay,
      startTime: allDay ? '' : startTime,
      endTime: allDay ? '' : endTime,
      location: location.trim(),
      color,
      notes: notes.trim(),
    });
    setTitle('');
    setLocation('');
    setNotes('');
  };

  const monthLabel = `${cursorDate.getFullYear()} 年 ${cursorDate.getMonth() + 1} 月`;

  return (
    <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-[-0.025em] text-[#111214]">
            日历与日程
          </h1>
          <p className="text-[12.5px] text-[#8E95A2] mt-0.5">
            统一管理日程安排，并自动联动 Microsoft To Do 截止日期任务
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1 bg-white border border-black/[0.08] rounded-full p-1">
            <button
              type="button"
              onClick={() =>
                setCursorDate(new Date(cursorDate.getFullYear(), cursorDate.getMonth() - 1, 1))
              }
              className="w-7.5 h-7.5 rounded-full hover:bg-[#F3F4F6] flex items-center justify-center text-[#4B505A] cursor-pointer"
              aria-label="上个月"
            >
              <CaretLeft size={14} weight="bold" />
            </button>
            <span className="px-2.5 text-[13px] font-semibold text-[#111214] tabular-nums min-w-[104px] text-center">
              {monthLabel}
            </span>
            <button
              type="button"
              onClick={() =>
                setCursorDate(new Date(cursorDate.getFullYear(), cursorDate.getMonth() + 1, 1))
              }
              className="w-7.5 h-7.5 rounded-full hover:bg-[#F3F4F6] flex items-center justify-center text-[#4B505A] cursor-pointer"
              aria-label="下个月"
            >
              <CaretRight size={14} weight="bold" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              const now = new Date();
              setCursorDate(new Date(now.getFullYear(), now.getMonth(), 1));
              setSelectedDate(todayStr);
            }}
            className="h-9.5 px-3.5 rounded-full bg-white border border-black/[0.08] hover:bg-[#F3F4F6] text-[12.5px] font-medium text-[#111214] cursor-pointer"
          >
            今天
          </button>

          <a
            href="/api/events/export.ics"
            className="h-9.5 px-3.5 rounded-full bg-[#111214] hover:bg-[#23252A] text-white text-[12.5px] font-medium inline-flex items-center gap-1.5"
          >
            <DownloadSimple size={14} />
            <span>导出 .ics</span>
          </a>
        </div>
      </div>

      {/* Main Grid: Calendar Month + Day Agenda Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_370px] gap-6 items-start">
        {/* Month Grid */}
        <div className="bg-white rounded-2xl border border-black/[0.06] overflow-hidden shadow-[0_1px_2px_rgba(17,18,20,0.03)]">
          {/* Weekday header */}
          <div className="grid grid-cols-7 border-b border-black/[0.06] bg-[#FAFAFA]">
            {WEEKDAYS.map((w) => (
              <div
                key={w}
                className="py-2.5 text-center text-[11.5px] font-medium text-[#8E95A2]"
              >
                周{w}
              </div>
            ))}
          </div>

          {/* 6-week cells */}
          <div className="grid grid-cols-7 divide-x divide-y divide-black/[0.05]">
            {calendarCells.map((cell) => {
              const dayData = itemsByDate[cell.ymd];
              const dayEvents = dayData?.events || [];
              const dayTasks = dayData?.tasks || [];
              const isSelected = selectedDate === cell.ymd;

              return (
                <button
                  key={cell.ymd}
                  type="button"
                  onClick={() => setSelectedDate(cell.ymd)}
                  className={`min-h-[96px] sm:min-h-[112px] p-2 text-left flex flex-col gap-1 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-blue-50/55 ring-1 ring-inset ring-[#2563EB]/40'
                      : cell.inMonth
                        ? 'bg-white hover:bg-[#FAFAFA]'
                        : 'bg-[#FAFAFA]/60 text-[#B0B6C2]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`w-6.5 h-6.5 rounded-full text-[12px] font-medium inline-flex items-center justify-center tabular-nums ${
                        cell.isToday
                          ? 'bg-[#2563EB] text-white'
                          : isSelected
                            ? 'bg-[#111214] text-white'
                            : cell.inMonth
                              ? 'text-[#111214]'
                              : 'text-[#B0B6C2]'
                      }`}
                    >
                      {cell.dayNum}
                    </span>
                    {dayEvents.length + dayTasks.length > 0 && (
                      <span className="text-[10px] text-[#8E95A2] tabular-nums">
                        {dayEvents.length + dayTasks.length}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1 overflow-hidden">
                    {dayEvents.slice(0, 2).map((evt) => (
                      <div
                        key={evt.id}
                        className={`px-1.5 py-0.5 rounded-md text-[10.5px] font-medium truncate border ${
                          getColor(evt.color).pill
                        }`}
                      >
                        {evt.startTime ? `${evt.startTime} ` : ''}
                        {evt.title}
                      </div>
                    ))}
                    {dayTasks.slice(0, 2 - Math.min(2, dayEvents.length)).map((t) => (
                      <div
                        key={t.id}
                        className={`px-1.5 py-0.5 rounded-md text-[10.5px] truncate bg-[#F3F4F6] text-[#4B505A] ${
                          t.status === 'completed' ? 'line-through opacity-55' : ''
                        }`}
                      >
                        ✓ {t.title}
                      </div>
                    ))}
                    {dayEvents.length + dayTasks.length > 2 && (
                      <div className="text-[10px] text-[#8E95A2] px-1">
                        +{dayEvents.length + dayTasks.length - 2} 更多
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Selected Day Agenda + Quick Add */}
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-black/[0.06] p-5 space-y-4 shadow-[0_1px_2px_rgba(17,18,20,0.03)]">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-black/[0.05]">
              <div>
                <div className="text-[15.5px] font-semibold text-[#111214]">{selectedDateLabel}</div>
                <div className="text-[12px] text-[#8E95A2] mt-0.5">
                  {selectedData.events.length} 项日程 · {selectedData.tasks.length} 项截止待办
                </div>
              </div>
            </div>

            {/* Day Events */}
            {selectedData.events.length === 0 && selectedData.tasks.length === 0 ? (
              <div className="py-6 text-center text-[12.5px] text-[#8E95A2]">
                这一天暂时没有安排，可以在下方快速添加日程。
              </div>
            ) : (
              <div className="space-y-2.5">
                {selectedData.events.map((evt) => {
                  const cm = getColor(evt.color);
                  return (
                    <div
                      key={evt.id}
                      className="group rounded-xl border border-black/[0.06] bg-[#FAFAFA] p-3 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${cm.dot}`} />
                          <span className="text-[13.5px] font-semibold text-[#111214] truncate">
                            {evt.title}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeleteEvent(evt.id)}
                          className="opacity-0 group-hover:opacity-100 p-1 rounded-lg text-[#8E95A2] hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                          aria-label="删除日程"
                        >
                          <Trash size={13} />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[11.5px] text-[#6B7280] pl-4">
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock size={12} />
                          {evt.allDay ? '全天' : `${evt.startTime} - ${evt.endTime}`}
                        </span>
                        {evt.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin size={12} />
                            {evt.location}
                          </span>
                        )}
                      </div>

                      {evt.notes && (
                        <p className="text-[12px] text-[#5A606B] pl-4 leading-relaxed">
                          {evt.notes}
                        </p>
                      )}
                    </div>
                  );
                })}

                {/* Linked To Do tasks due on this day */}
                {selectedData.tasks.length > 0 && (
                  <div className="pt-2 space-y-1.5">
                    <div className="text-[11px] font-medium text-[#8E95A2] flex items-center gap-1">
                      <ListChecks size={12} className="text-[#2563EB]" />
                      当日截止的 To Do 计划
                    </div>
                    {selectedData.tasks.map((task) => {
                      const done = task.status === 'completed';
                      return (
                        <div
                          key={task.id}
                          className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-white border border-black/[0.06]"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onToggleTodoTask(task.id, {
                                status: done ? 'notStarted' : 'completed',
                              })
                            }
                            className={`w-4.5 h-4.5 rounded-full border-2 flex items-center justify-center shrink-0 cursor-pointer ${
                              done
                                ? 'bg-[#111214] border-[#111214] text-white'
                                : 'border-black/[0.22] text-transparent hover:border-[#2563EB]'
                            }`}
                          >
                            <Check size={10} weight="bold" />
                          </button>
                          <span
                            className={`text-[12.5px] flex-1 ${
                              done ? 'line-through text-[#8E95A2]' : 'text-[#111214]'
                            }`}
                          >
                            {task.title}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Add Event Form */}
          <form
            onSubmit={handleAddEvent}
            className="bg-white rounded-2xl border border-black/[0.06] p-5 space-y-3 shadow-[0_1px_2px_rgba(17,18,20,0.03)]"
          >
            <div className="text-[13.5px] font-semibold text-[#111214]">
              为 {selectedDate} 添加日程
            </div>

            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="日程主题（如：项目复盘会）"
              className="w-full h-9.5 px-3 rounded-xl bg-[#FAFAFA] border border-black/[0.09] text-[13px] text-[#111214] focus:outline-none focus:bg-white focus:border-[#2563EB]"
            />

            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-[12px] text-[#5A606B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={allDay}
                  onChange={(e) => setAllDay(e.target.checked)}
                  className="accent-[#2563EB]"
                />
                全天日程
              </label>

              {!allDay && (
                <div className="flex items-center gap-1.5 text-[12px]">
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="h-8 px-2 rounded-lg bg-[#FAFAFA] border border-black/[0.08] text-[#111214]"
                  />
                  <span className="text-[#8E95A2]">—</span>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="h-8 px-2 rounded-lg bg-[#FAFAFA] border border-black/[0.08] text-[#111214]"
                  />
                </div>
              )}
            </div>

            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="地点或会议链接（可选）"
              className="w-full h-9 px-3 rounded-xl bg-[#FAFAFA] border border-black/[0.08] text-[12.5px] text-[#111214] focus:outline-none focus:bg-white focus:border-[#2563EB]"
            />

            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="补充备注（可选）"
              className="w-full px-3 py-2 rounded-xl bg-[#FAFAFA] border border-black/[0.08] text-[12.5px] text-[#111214] focus:outline-none focus:bg-white focus:border-[#2563EB] resize-none"
            />

            <div className="flex items-center justify-between pt-1">
              <div className="flex items-center gap-1.5">
                {EVENT_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    title={c.label}
                    onClick={() => setColor(c.id)}
                    className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${c.dot} ${
                      color === c.id ? 'ring-2 ring-[#111214] ring-offset-2 scale-105' : ''
                    }`}
                  />
                ))}
              </div>

              <button
                type="submit"
                disabled={!title.trim()}
                className="h-9 px-4 rounded-full bg-[#111214] hover:bg-[#23252A] text-white text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Plus size={14} weight="bold" />
                <span>添加日程</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
