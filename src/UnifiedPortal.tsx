import { useEffect, useState } from 'react';
import DeskCraftApp from './App';
import CurioApp from './curio/App.jsx';
import type { SuiteId } from './components/SuiteSwitcher';

function resolveInitialSuite(): SuiteId {
  const params = new URLSearchParams(window.location.search);
  const q = params.get('app');
  if (q === 'workspace' || q === 'deskcraft' || q === 'gallery') return q;
  if (q === 'curio') return 'gallery';
  const saved = localStorage.getItem('deskcraft-active-suite-v2');
  if (saved === 'workspace' || saved === 'deskcraft' || saved === 'gallery') return saved;
  // Pillar 1 default: 计划 · 便签 · 笔记 · 日历
  return 'workspace';
}

export default function UnifiedPortal() {
  const [suite, setSuite] = useState<SuiteId>(resolveInitialSuite);

  const handleSwitch = (next: SuiteId) => {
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

  if (suite === 'deskcraft') {
    return <DeskCraftApp onSwitchSuite={handleSwitch} />;
  }

  return (
    <div className="h-screen w-screen overflow-y-auto bg-[#FAFAFA] text-[#111214]">
      <CurioApp sectionMode={suite} onSwitchSuite={handleSwitch} />
    </div>
  );
}
