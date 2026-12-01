import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export const DATA_DIR = path.resolve(process.cwd(), '.deskcraft-data');
export const ICON_CACHE_DIR = path.join(DATA_DIR, 'icons');
const STATE_FILE = path.join(DATA_DIR, 'state.json');

const DEFAULT_STATE = {
  folders: [],
  remoteHosts: [],
  customShelves: {},
  history: [],
  softwareMeta: {},
  customApps: [],
};

let cachedState = null;

export async function ensureDataDirs() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.mkdir(ICON_CACHE_DIR, { recursive: true });
}

export async function loadState() {
  if (cachedState) return cachedState;
  await ensureDataDirs();
  try {
    const raw = await fs.readFile(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    cachedState = {
      ...DEFAULT_STATE,
      ...parsed,
      folders: Array.isArray(parsed.folders) ? parsed.folders : [],
      remoteHosts: Array.isArray(parsed.remoteHosts) ? parsed.remoteHosts : [],
      customShelves: parsed.customShelves && typeof parsed.customShelves === 'object' ? parsed.customShelves : {},
      history: Array.isArray(parsed.history) ? parsed.history : [],
      softwareMeta: parsed.softwareMeta && typeof parsed.softwareMeta === 'object' ? parsed.softwareMeta : {},
      customApps: Array.isArray(parsed.customApps) ? parsed.customApps : [],
    };
  } catch {
    cachedState = structuredClone(DEFAULT_STATE);
    await saveState(cachedState);
  }
  return cachedState;
}

export async function saveState(nextState) {
  await ensureDataDirs();
  cachedState = nextState;
  await fs.writeFile(STATE_FILE, JSON.stringify(cachedState, null, 2), 'utf8');
  return cachedState;
}

export function makeId(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}
