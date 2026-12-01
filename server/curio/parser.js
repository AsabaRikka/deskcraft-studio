import * as cheerio from 'cheerio';
import { isValidHttpUrl } from './scraper.js';

/**
 * Parse standard Netscape Bookmark HTML exported by Chrome, Edge, Firefox, Safari, Arc, etc.
 */
export function parseBookmarksHtml(htmlContent) {
  const $ = cheerio.load(htmlContent, { decodeEntities: true });
  const results = [];

  function walkDl($dl, folderPath) {
    $dl.children('dt, p').each((_, el) => {
      const $el = $(el);

      // Folder heading + nested DL
      const $h3 = $el.children('h3').first();
      if ($h3.length) {
        const folderName = $h3.text().trim();
        const nextPath = folderName && !/^(书签栏|bookmarks bar|favorites bar|bookmarks menu|other bookmarks)$/i.test(folderName)
          ? [...folderPath, folderName]
          : folderPath;

        let $nestedDl = $el.children('dl').first();
        if (!$nestedDl.length) {
          $nestedDl = $el.next('dl');
        }
        if ($nestedDl.length) {
          walkDl($nestedDl, nextPath);
        }
        return;
      }

      // Anchor bookmark
      const $a = $el.children('a').first();
      if ($a.length) {
        const href = ($a.attr('href') || '').trim();
        if (!isValidHttpUrl(href)) return;

        const title = $a.text().trim() || href;
        const addDateRaw = $a.attr('add_date');
        let createdAt = new Date().toISOString();
        if (addDateRaw && /^\d+$/.test(addDateRaw)) {
          const ts = Number(addDateRaw);
          const ms = ts > 1e12 ? ts : ts * 1000;
          if (!Number.isNaN(ms) && ms > 946684800000 && ms < 4102444800000) {
            createdAt = new Date(ms).toISOString();
          }
        }

        const iconAttr = $a.attr('icon') || '';
        const favicon = iconAttr.startsWith('http') ? iconAttr : '';

        results.push({
          url: href,
          title: title.slice(0, 180),
          originalFolder: folderPath.join(' / '),
          favicon,
          createdAt,
        });
      }
    });
  }

  const $topDls = $('dl').first();
  if ($topDls.length) {
    walkDl($topDls, []);
  }

  // Fallback if malformed Netscape HTML didn't nest properly
  if (results.length === 0) {
    $('a[href]').each((_, el) => {
      const $a = $(el);
      const href = ($a.attr('href') || '').trim();
      if (!isValidHttpUrl(href)) return;
      results.push({
        url: href,
        title: ($a.text().trim() || href).slice(0, 180),
        originalFolder: '',
        favicon: '',
        createdAt: new Date().toISOString(),
      });
    });
  }

  return results;
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Export bookmarks grouped by category into standard Netscape Bookmarks HTML
 */
export function exportToNetscapeHtml(bookmarks) {
  const groups = new Map();
  for (const bm of bookmarks) {
    const cat = bm.category || '未分类';
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat).push(bm);
  }

  const lines = [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>Curio Bookmarks Export</TITLE>',
    '<H1>Curio 智能书签库</H1>',
    '<DL><p>',
  ];

  for (const [category, items] of groups.entries()) {
    lines.push(`  <DT><H3>${escapeHtml(category)}</H3>`);
    lines.push('  <DL><p>');
    for (const item of items) {
      const ts = Math.floor(new Date(item.createdAt || Date.now()).getTime() / 1000);
      lines.push(
        `    <DT><A HREF="${escapeHtml(item.url)}" ADD_DATE="${ts}">${escapeHtml(item.title)}</A>`
      );
      if (item.summary) {
        lines.push(`    <DD>${escapeHtml(item.summary)}`);
      }
    }
    lines.push('  </DL><p>');
  }

  lines.push('</DL><p>');
  return lines.join('\n');
}
