import {
  Folder,
  FileText,
  FilePdf,
  FileXls,
  FilePpt,
  FileImage,
  FilmStrip,
  MusicNote,
  FileZip,
  Package,
  FileCode,
  LinkSimple,
  File,
} from '@phosphor-icons/react';
import type { FileCategory } from '../../types';
import { FILE_CATEGORY_META } from '../../utils/format';

interface Props {
  category: FileCategory;
  ext?: string;
  size?: number;
  className?: string;
}

export function FileTypeIcon({ category, ext = '', size = 20, className = '' }: Props) {
  const lower = ext.toLowerCase();
  const color = FILE_CATEGORY_META[category]?.color || '#64748B';

  const iconProps = { size, weight: 'duotone' as const, color, className };

  if (category === 'folders') return <Folder {...iconProps} />;
  if (lower === '.pdf') return <FilePdf {...iconProps} />;
  if (['.xls', '.xlsx', '.csv'].includes(lower)) return <FileXls {...iconProps} />;
  if (['.ppt', '.pptx', '.key'].includes(lower)) return <FilePpt {...iconProps} />;
  if (category === 'documents') return <FileText {...iconProps} />;
  if (category === 'images') return <FileImage {...iconProps} />;
  if (['.mp3', '.wav', '.flac', '.aac', '.ogg', '.m4a'].includes(lower)) return <MusicNote {...iconProps} />;
  if (category === 'media') return <FilmStrip {...iconProps} />;
  if (['.exe', '.msi', '.msix', '.dmg', '.apk'].includes(lower)) return <Package {...iconProps} />;
  if (category === 'archives') return <FileZip {...iconProps} />;
  if (category === 'code') return <FileCode {...iconProps} />;
  if (category === 'shortcuts') return <LinkSimple {...iconProps} />;
  return <File {...iconProps} />;
}
