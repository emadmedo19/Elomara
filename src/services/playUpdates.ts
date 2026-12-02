import { Capacitor, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';

interface PlayUpdateBridge {
  check(): Promise<{ available: boolean; versionCode?: number }>;
  openStore(): Promise<void>;
}
const bridge = registerPlugin<PlayUpdateBridge>('PlayStoreUpdates');
const SUCCESS_INTERVAL = 30 * 60 * 1000;
const RETRY_INTERVAL = 5 * 60 * 1000;
type Snapshot = { versionCode: number | null; read: boolean };
let snapshot: Snapshot = { versionCode: null, read: false };
let checking: Promise<void> | undefined;
let nextCheck = 0;
let started = false;
const listeners = new Set<() => void>();
const isSupported = () => Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('PlayStoreUpdates');
export const getPlayUpdateSnapshot = () => snapshot;
export const subscribeToPlayUpdate = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
function publish(value: Snapshot) {
  if (snapshot.versionCode === value.versionCode && snapshot.read === value.read) return;
  snapshot = value;
  listeners.forEach(listener => listener());
}
function isRead(versionCode: number) {
  try { return localStorage.getItem('elomara.play.update.read') === String(versionCode); }
  catch { return false; }
}
export function markPlayUpdateRead() {
  if (snapshot.versionCode === null) return;
  try { localStorage.setItem('elomara.play.update.read', String(snapshot.versionCode)); } catch { /* optional storage */ }
  publish({ versionCode: snapshot.versionCode, read: true });
}
export function checkPlayUpdate(): Promise<void> {
  if (!isSupported()) return Promise.resolve();
  if (checking) return checking;
  if (Date.now() < nextCheck) return Promise.resolve();
  checking = (async () => {
    try {
      const result = await bridge.check();
      if (result.available && Number.isSafeInteger(result.versionCode) && result.versionCode! > 0) {
        const code = result.versionCode!;
        publish({ versionCode: code, read: (snapshot.versionCode === code && snapshot.read) || isRead(code) });
      } else if (result.available === false) {
        publish({ versionCode: null, read: false });
      }
      nextCheck = Date.now() + SUCCESS_INTERVAL;
    } catch {
      // Never block startup, navigation, or offline use.
      nextCheck = Date.now() + RETRY_INTERVAL;
    }
  })().finally(() => { checking = undefined; });
  return checking;
}
export function initializePlayUpdates() {
  if (started || !isSupported()) return;
  started = true;
  void checkPlayUpdate();
  void App.addListener('appStateChange', ({ isActive }) => {
    if (isActive) void checkPlayUpdate();
  }).catch(() => {});
}
export async function openPlayUpdate() {
  if (!isSupported() || snapshot.versionCode === null) return false;
  try {
    await bridge.openStore();
    markPlayUpdateRead();
    nextCheck = 0; // Recheck after returning from Play.
    return true;
  } catch { return false; }
}
