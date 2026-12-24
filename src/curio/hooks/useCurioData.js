import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client.js';

const DEFAULT_SETTINGS = {
  aiEnabled: false,
  categories: [
    '设计灵感',
    '开发与工程',
    'AI 与前沿',
    '效率工具',
    '阅读与文章',
    '影音与视觉',
    '生活与收藏',
  ],
  concurrency: 5,
  timeoutMs: 10000,
};

export function useCurioData(showToast) {
  const [bookmarks, setBookmarks] = useState([]);
  const [stats, setStats] = useState(null);
  const [syncStatus, setSyncStatus] = useState(null);
  const [todoState, setTodoState] = useState({ lists: [], tasks: [], msStatus: { connected: false } });
  const [stickies, setStickies] = useState([]);
  const [mdNotes, setMdNotes] = useState([]);
  const [calendarEvents, setCalendarEvents] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [activeTask, setActiveTask] = useState(null);
  const [dismissedTaskId, setDismissedTaskId] = useState(null);
  const lastSyncStampRef = useRef('');

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const [bmRes, setRes, syncRes, todoRes, stickyRes, mdRes, evtRes] = await Promise.all([
          api.getBookmarks(),
          api.getSettings(),
          api.getSyncStatus().catch(() => null),
          api.getTodoState().catch(() => null),
          api.getStickies().catch(() => null),
          api.getMdNotes().catch(() => null),
          api.getEvents().catch(() => null),
        ]);
        setBookmarks(bmRes.bookmarks || []);
        setStats(bmRes.stats || null);
        if (setRes.settings) setSettings(setRes.settings);
        if (todoRes) setTodoState(todoRes);
        if (stickyRes?.stickies) setStickies(stickyRes.stickies);
        if (mdRes?.notes) setMdNotes(mdRes.notes);
        if (evtRes?.events) setCalendarEvents(evtRes.events);
        if (syncRes) {
          setSyncStatus(syncRes);
          const stamp = (syncRes.browsers || [])
            .map((b) => `${b.id}:${b.lastSync?.syncedAt || ''}`)
            .join('|');
          lastSyncStampRef.current = stamp;
        }
      } catch (err) {
        showToast(err?.message || '加载书签失败', 'error');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    loadData(false);
    api
      .getActiveTask()
      .then((res) => {
        if (res?.task?.status === 'running') {
          setActiveTask(res.task);
        }
      })
      .catch(() => {});
  }, [loadData]);

  // Lightly poll sync status every 12s to reflect live Chrome/Edge additions or extension status
  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const syncRes = await api.getSyncStatus();
        setSyncStatus(syncRes);
        const stamp = (syncRes.browsers || [])
          .map((b) => `${b.id}:${b.lastSync?.syncedAt || ''}`)
          .join('|');
        if (lastSyncStampRef.current && stamp !== lastSyncStampRef.current) {
          lastSyncStampRef.current = stamp;
          const bmRes = await api.getBookmarks();
          setBookmarks(bmRes.bookmarks || []);
          setStats(bmRes.stats || null);
        }
      } catch {
        // ignore transient errors
      }
    }, 12000);
    return () => clearInterval(timer);
  }, []);

  // Poll running batch tasks
  useEffect(() => {
    if (!activeTask || activeTask.status !== 'running') return;
    const timer = setInterval(async () => {
      try {
        const res = await api.getActiveTask();
        if (res.task) {
          setActiveTask(res.task);
          await loadData(true);
          if (res.task.status !== 'running') {
            clearInterval(timer);
          }
        }
      } catch {
        // ignore
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [activeTask, loadData]);

  return {
    bookmarks,
    setBookmarks,
    stats,
    syncStatus,
    setSyncStatus,
    todoState,
    setTodoState,
    stickies,
    setStickies,
    mdNotes,
    setMdNotes,
    calendarEvents,
    setCalendarEvents,
    settings,
    setSettings,
    loading,
    activeTask,
    setActiveTask,
    dismissedTaskId,
    setDismissedTaskId,
    loadData,
  };
}
