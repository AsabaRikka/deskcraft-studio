import multer from 'multer';
import { ALL_PLATFORM_IDS, resolveItemPlatform } from '../platforms.js';

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

export function buildStats(bookmarks, configuredCategories) {
  const byCategory = {};
  for (const c of configuredCategories) {
    byCategory[c] = 0;
  }

  const byHealth = {
    live: 0,
    redirect: 0,
    dead: 0,
    timeout: 0,
    unchecked: 0,
  };

  const bySource = {
    chrome: 0,
    edge: 0,
    both: 0,
    curio: 0,
  };

  const byPlatform = {};
  for (const pid of ALL_PLATFORM_IDS) {
    byPlatform[pid] = 0;
  }

  const byItemType = {
    bookmark: 0,
    media: 0,
    chat: 0,
  };

  const tagCounts = {};
  let favorites = 0;
  let unsummarized = 0;
  let needsCleanup = 0;

  for (const bm of bookmarks) {
    const cat = bm.category || '未分类';
    byCategory[cat] = (byCategory[cat] || 0) + 1;

    const hs = bm.healthStatus || 'unchecked';
    byHealth[hs] = (byHealth[hs] || 0) + 1;

    const sources = Array.isArray(bm.sources) ? bm.sources : ['curio'];
    const hasChrome = sources.includes('chrome');
    const hasEdge = sources.includes('edge');
    if (hasChrome) bySource.chrome += 1;
    if (hasEdge) bySource.edge += 1;
    if (hasChrome && hasEdge) bySource.both += 1;
    if (!hasChrome && !hasEdge) bySource.curio += 1;

    const plat = resolveItemPlatform(bm);
    if (plat && plat in byPlatform) {
      byPlatform[plat] += 1;
    }

    const itype = bm.itemType || 'bookmark';
    byItemType[itype] = (byItemType[itype] || 0) + 1;

    if (bm.favorite) favorites += 1;
    if (!bm.summary) unsummarized += 1;
    if (bm.needsSourceCleanup) needsCleanup += 1;

    if (Array.isArray(bm.tags)) {
      for (const t of bm.tags) {
        tagCounts[t] = (tagCounts[t] || 0) + 1;
      }
    }
  }

  const topTags = Object.entries(tagCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 24)
    .map(([name, count]) => ({ name, count }));

  return {
    total: bookmarks.length,
    favorites,
    unsummarized,
    needsCleanup,
    byCategory,
    byHealth,
    bySource,
    byPlatform,
    byItemType,
    topTags,
  };
}
