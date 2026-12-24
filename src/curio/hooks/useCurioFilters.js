import { useMemo, useState } from 'react';
import { getPlatformMeta } from '../components/gallery/platformMeta.js';

export function useCurioFilters(bookmarks) {
  const [activeView, setActiveView] = useState('all'); // 'all' | 'favorites' | 'cleanup'
  const [classifyMode, setClassifyMode] = useState('virtual'); // 'virtual' | 'real'
  const [realBrowser, setRealBrowser] = useState('chrome'); // 'chrome' | 'edge'
  const [activeSource, setActiveSource] = useState('all');
  const [activePlatform, setActivePlatform] = useState(null);
  const [activeCategory, setActiveCategory] = useState(null);
  const [activeHealth, setActiveHealth] = useState('all');
  const [activeTag, setActiveTag] = useState(null);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('newest');
  const [compact, setCompact] = useState(false);

  const filteredBookmarks = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = bookmarks.filter((bm) => {
      if (activeView === 'favorites' && !bm.favorite) return false;
      if (activeView === 'cleanup' && !bm.needsSourceCleanup) return false;

      if (activeSource !== 'all') {
        const srcs = Array.isArray(bm.sources) ? bm.sources : [];
        if (activeSource === 'chrome' && !srcs.includes('chrome')) return false;
        if (activeSource === 'edge' && !srcs.includes('edge')) return false;
        if (activeSource === 'both' && !(srcs.includes('chrome') && srcs.includes('edge'))) {
          return false;
        }
      }

      if (activePlatform) {
        const srcs = Array.isArray(bm.sources) ? bm.sources : [];
        if (bm.platform !== activePlatform && !srcs.includes(activePlatform)) {
          return false;
        }
      }

      if (activeCategory && (bm.category || '未分类') !== activeCategory) return false;

      if (activeHealth !== 'all') {
        if (activeHealth === 'dead') {
          if (bm.healthStatus !== 'dead' && bm.healthStatus !== 'timeout') return false;
        } else if ((bm.healthStatus || 'unchecked') !== activeHealth) {
          return false;
        }
      }

      if (activeTag && !(Array.isArray(bm.tags) && bm.tags.includes(activeTag))) {
        return false;
      }

      if (q) {
        const hay = [
          bm.title,
          bm.summary,
          bm.description,
          bm.excerpt,
          bm.author,
          bm.collectionName,
          bm.domain,
          bm.siteName,
          bm.category,
          bm.originalFolder,
          bm.notes,
          ...(bm.tags || []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    if (sortBy === 'latency') {
      list = [...list].sort((a, b) => (a.latencyMs ?? 99999) - (b.latencyMs ?? 99999));
    } else if (sortBy === 'domain') {
      list = [...list].sort((a, b) => (a.domain || '').localeCompare(b.domain || ''));
    } else {
      list = [...list].sort(
        (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
      );
    }

    return list;
  }, [
    bookmarks,
    activeView,
    activeSource,
    activePlatform,
    activeCategory,
    activeHealth,
    activeTag,
    search,
    sortBy,
  ]);

  const deadBookmarks = useMemo(
    () => bookmarks.filter((b) => b.healthStatus === 'dead' || b.healthStatus === 'timeout'),
    [bookmarks]
  );

  const hasFilters = Boolean(
    activeView !== 'all' ||
      activeSource !== 'all' ||
      activePlatform ||
      activeCategory ||
      activeHealth !== 'all' ||
      activeTag ||
      search.trim()
  );

  const clearFilters = () => {
    setActiveView('all');
    setActiveSource('all');
    setActivePlatform(null);
    setActiveCategory(null);
    setActiveHealth('all');
    setActiveTag(null);
    setSearch('');
  };

  const headingTitle = (() => {
    if (activeView === 'favorites') return '星标精选';
    if (activeView === 'cleanup') return '原平台待清理清单';
    if (activePlatform) {
      const pm = getPlatformMeta(activePlatform);
      const base = pm ? pm.fullLabel : activePlatform;
      return activeCategory ? `${base} · ${activeCategory}` : base;
    }
    if (activeSource === 'chrome') return activeCategory ? `Chrome · ${activeCategory}` : 'Google Chrome 收藏夹';
    if (activeSource === 'edge') return activeCategory ? `Edge · ${activeCategory}` : 'Microsoft Edge 收藏夹';
    if (activeSource === 'both') return activeCategory ? `双端共有 · ${activeCategory}` : 'Chrome & Edge 双端共有';
    if (activeCategory) return activeCategory;
    if (activeHealth === 'live') return '正常可用的链接';
    if (activeHealth === 'redirect') return '已重定向的链接';
    if (activeHealth === 'dead') return '失效与超时链接';
    if (activeHealth === 'unchecked') return '待检测的链接';
    return '全部收藏';
  })();

  return {
    activeView,
    setActiveView,
    classifyMode,
    setClassifyMode,
    realBrowser,
    setRealBrowser,
    activeSource,
    setActiveSource,
    activePlatform,
    setActivePlatform,
    activeCategory,
    setActiveCategory,
    activeHealth,
    setActiveHealth,
    activeTag,
    setActiveTag,
    search,
    setSearch,
    sortBy,
    setSortBy,
    compact,
    setCompact,
    filteredBookmarks,
    deadBookmarks,
    hasFilters,
    clearFilters,
    headingTitle,
  };
}
