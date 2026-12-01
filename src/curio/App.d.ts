import type { ComponentType } from 'react';
import type { SuiteId } from '../components/SuiteSwitcher';

export interface CurioAppProps {
  sectionMode?: 'workspace' | 'gallery';
  onSwitchSuite?: (target: SuiteId) => void;
  isStandalone?: boolean;
}

declare const CurioApp: ComponentType<CurioAppProps>;
export default CurioApp;
