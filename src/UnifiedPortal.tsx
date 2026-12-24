import { lazy, Suspense, useEffect, useState } from 'react';
import type { SuiteId } from './components/layout/SuiteSwitcher';

const DeskCraftApp = lazy(() => import('./App'));
const CurioApp = lazy(() => import('./curio/App.jsx'));

function resolveInitialSuite(): SuiteId {
  const params = new URLSearchParams(window.location.search);
  const q = params.get('app');
  if (q === 'workspace' || q === 'deskcraft' || q === 'gallery') return q;
  if (q === 'curio') return 'gallery';
  const saved = localStorage.getItem('deskcraft-active-suite-v2');
  if (saved === 'workspace' || saved === 'deskcraft' || saved === 'gallery') return saved;
  return 'workspace';
}

function SuiteFallback() {
  return (
    <div className="h-screen w-screen flex items-center justify-center bg-[var(--bg-canvas)] text-[13px] text-[var(--ink-muted)]">
      正在加载工作区...
    </div>
  );
}

export default function UnifiedPortal() {
  const [suite, setSuite] = useState<SuiteId>(resolveInitialSuite);
  // Lazy-mount each pillar on first visit, then keep-alive with CSS `hidden` so switching is 0ms!
  const [mountedDeskCraft, setMountedDeskCraft] = useState(() => suite === 'deskcraft');
  const [mountedCurio, setMountedCurio] = useState(() => suite !== 'deskcraft');

  const handleSwitch = (next: SuiteId) => {
    if (next === 'deskcraft') setMountedDeskCraft(true);
    else setMountedCurio(true);
    setSuite(next);
    localStorage.setItem('deskcraft-active-suite-v2', next);
    const url = new URL(window.location.href);
    url.searchParams.set('app', next);
    window.history.replaceState({}, '', url.toString());
  };

  useEffect(() => {
    if (suite === 'workspace') {
      document.title = '效率工作台 — 计划 · 便签 · 笔记 · 日历';
    } else if (suite === 'deskcraft') {
      document.title = '拾境 DeskCraft — 桌面整理 · 本地软件 · 进程管理';
    } else {
      document.title = 'Curio — 全平台智能书签画廊';
    }
  }, [suite]);

  return (
    <>
      {mountedDeskCraft && (
        <div className={suite === 'deskcraft' ? 'block h-screen w-screen' : 'hidden'}>
          <Suspense fallback={<SuiteFallback />}>
            <DeskCraftApp onSwitchSuite={handleSwitch} />
          </Suspense>
        </div>
      )}

      {mountedCurio && (
        <div
          className={
            suite !== 'deskcraft'
              ? 'block h-screen w-screen overflow-y-auto bg-[#FAFAFA] text-[#111214]'
              : 'hidden'
          }
        >
          <Suspense fallback={<SuiteFallback />}>
            <CurioApp
              sectionMode={suite === 'deskcraft' ? 'workspace' : suite}
              onSwitchSuite={handleSwitch}
            />
          </Suspense>
        </div>
      )}
    </>
  );
}
