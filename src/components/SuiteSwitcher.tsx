import { ListChecks, Desktop, SquaresFour } from '@phosphor-icons/react';

export type SuiteId = 'workspace' | 'deskcraft' | 'gallery';

export interface SuiteSwitcherProps {
  activeSuite: SuiteId;
  onSwitchSuite?: (target: SuiteId) => void;
  variant?: 'deskcraft' | 'curio';
}

const PILLARS: { id: SuiteId; label: string; Icon: typeof ListChecks; activeColor: string }[] = [
  { id: 'workspace', label: '效率', Icon: ListChecks, activeColor: 'text-[#2563EB]' },
  { id: 'deskcraft', label: '桌面', Icon: Desktop, activeColor: 'text-blue-600 dark:text-blue-400' },
  { id: 'gallery', label: '画廊', Icon: SquaresFour, activeColor: 'text-[#111214]' },
];

export function SuiteSwitcher({
  activeSuite,
  onSwitchSuite,
  variant = 'deskcraft',
}: SuiteSwitcherProps) {
  const isCurioStyle = variant === 'curio';

  function handleSelect(target: SuiteId) {
    if (target === activeSuite) return;
    if (onSwitchSuite) {
      onSwitchSuite(target);
    } else if (target === 'deskcraft') {
      window.location.href = '/deskcraft.html';
    } else if (target === 'gallery') {
      window.location.href = '/curio.html';
    } else {
      window.location.href = '/?app=workspace';
    }
  }

  return (
    <div className={isCurioStyle ? 'px-3 pb-3 shrink-0' : 'px-3.5 pb-3 shrink-0'}>
      <div
        className={`p-1 rounded-xl grid grid-cols-3 gap-1 border ${
          isCurioStyle
            ? 'bg-[#F3F4F6] border-black/[0.05]'
            : 'bg-black/[0.04] dark:bg-white/[0.05] border-[var(--border-subtle)]'
        }`}
      >
        {PILLARS.map(({ id, label, Icon, activeColor }) => {
          const active = activeSuite === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleSelect(id)}
              className={`h-8 px-1.5 rounded-lg text-[12px] font-semibold inline-flex items-center justify-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
                active
                  ? isCurioStyle
                    ? 'bg-white text-[#111214] shadow-xs'
                    : 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs border border-[var(--border-subtle)]'
                  : isCurioStyle
                    ? 'text-[#5A606B] hover:text-[#111214]'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <Icon
                size={13.5}
                weight={active ? 'fill' : 'regular'}
                className={active ? activeColor : ''}
              />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
