import type { FileItem } from '../types';

export function getExt(item: Pick<FileItem, 'ext' | 'name'>): string {
  if (item.ext) return item.ext.toLowerCase();
  const idx = item.name.lastIndexOf('.');
  return idx !== -1 ? item.name.slice(idx).toLowerCase() : '';
}

export function isDocxFile(item: Pick<FileItem, 'ext' | 'name'>): boolean {
  return getExt(item) === '.docx';
}

export function isSpreadsheetFile(item: Pick<FileItem, 'ext' | 'name'>): boolean {
  return ['.xlsx', '.xls', '.xlsm', '.ods', '.csv', '.tsv'].includes(getExt(item));
}

export function isMarkdownFile(item: Pick<FileItem, 'ext' | 'name'>): boolean {
  return ['.md', '.markdown'].includes(getExt(item));
}

export function isHtmlFile(item: Pick<FileItem, 'ext' | 'name'>): boolean {
  return ['.html', '.htm'].includes(getExt(item));
}

export function isJsonFile(item: Pick<FileItem, 'ext' | 'name'>): boolean {
  return getExt(item) === '.json';
}

export function isEditableImageFile(item: Pick<FileItem, 'ext' | 'name' | 'canPreviewImage'>): boolean {
  return Boolean(item.canPreviewImage) && ['.png', '.jpg', '.jpeg', '.webp', '.bmp'].includes(getExt(item));
}

export function canPreviewInBrowser(item: FileItem): boolean {
  if (item.isDirectory) return false;
  return Boolean(
    item.canPreviewText ||
      item.canPreviewImage ||
      item.canPreviewVideo ||
      item.canPreviewAudio ||
      item.canPreviewPdf ||
      isDocxFile(item) ||
      isSpreadsheetFile(item)
  );
}

export function canEditInBrowser(item: FileItem): boolean {
  if (item.isDirectory) return false;
  return Boolean(
    item.canPreviewText ||
      isDocxFile(item) ||
      isSpreadsheetFile(item) ||
      isEditableImageFile(item)
  );
}
