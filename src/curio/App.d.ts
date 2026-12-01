import type { ComponentType } from 'react';
import type { SuiteId } from '../components/SuiteSwitcher';

export interface CurioAppProps {
  sectionMode?: 'workspace' | 'gallery';
  onSwitchSuite?: (target: SuiteId) => void;
}

declare const CurioApp: ComponentType<CurioAppProps>;
export default CurioApp;
