import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { LiveUpdate } from '@capawesome/capacitor-live-update';
const playOnly = import.meta.env.VITE_PLAY_ONLY === 'true';
const isNeonCandidate = import.meta.env?.VITE_BACKEND_PROVIDER === 'neon' && import.meta.env?.VITE_NEON_CANDIDATE === 'true';

const LEGACY_OTA_BASE = 'https://yvoylicirtdarroqcxoq.supabase.co/storage/v1/object/public/bunyan-ota';
const neonOtaBase = (import.meta.env.VITE_OTA_BASE_URL || '').replace(/\/+$/, '');
const OTA_BASE = isNeonCandidate ? neonOtaBase : LEGACY_OTA_BASE;
const OTA_MANIFEST_URL = `${OTA_BASE}/latest.json`;
type Manifest = { bundleId: string; url: string; checksum: string };
type UpdateState = {
  manifest: Manifest | null;
  phase: 'available' | 'downloading' | 'applying' | 'error';
};
const idle: UpdateState = { manifest: null, phase: 'available' };
let state = idle;
const listeners = new Set<() => void>();
const dismissed = new Set<string>();
let initialization: Promise<boolean> | undefined;
let checking: Promise<void> | undefined;
let applying = false;
let lastSuccessfulManifestCheck: number | undefined;
const RESUME_CHECK_INTERVAL_MS = 300000;

function publish(next: UpdateState) {
  state = next;
  listeners.forEach(listener => listener());
}

export const getOtaSnapshot = () => state;
export const subscribeToOta = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

async function removeUnusedBundles(previousBundleId?: string | null): Promise<void> {
  try {
    // Run only after ready() succeeds and before any update can begin downloading.
    const [current, next, downloaded] = await Promise.all([
      LiveUpdate.getCurrentBundle(), LiveUpdate.getNextBundle(), LiveUpdate.getBundles(),
    ]);
    if (!(typeof current.bundleId === 'string' || current.bundleId === null)
      || !(typeof next.bundleId === 'string' || next.bundleId === null)
      || !Array.isArray(downloaded.bundleIds)) return;
    const keep = new Set([current.bundleId, next.bundleId, previousBundleId]);
    for (const bundleId of downloaded.bundleIds) {
      // Delete only app-managed OTA bundles, never native assets or arbitrary files.
      if (!/^[a-f0-9]{40}$/.test(bundleId) || keep.has(bundleId)) continue;
      try { await LiveUpdate.deleteBundle({ bundleId }); }
      catch (error) { console.warn('[OTA] Could not remove an unused bundle:', error); }
    }
  } catch (error) {
    // Storage cleanup must never block startup, offline use or update recovery.
    console.warn('[OTA] Bundle cleanup unavailable:', error);
  }
}

async function markCurrentBundleReady(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    const ready = await LiveUpdate.ready();
    console.info('[OTA] Current bundle marked ready:', ready);
    await removeUnusedBundles(ready?.previousBundleId);
    return true;
  } catch (error) {
    console.warn('[OTA] Ready check failed:', error);
    return false;
  }
}

export function checkForOtaUpdate(options: { automatic?: boolean } = {}): Promise<void> {
  if (playOnly) return Promise.resolve();
  if (!OTA_BASE || (isNeonCandidate && !OTA_BASE.startsWith('https://'))) return Promise.resolve();
  if (checking) return checking;
  if (applying) return Promise.resolve();
  // Only automatic resume checks are throttled. Manual checks and retries after
  // an unsuccessful request remain immediate, including recovery from offline.
  if (options.automatic && lastSuccessfulManifestCheck !== undefined) {
    const elapsed = Date.now() - lastSuccessfulManifestCheck;
    if (elapsed >= 0 && elapsed < RESUME_CHECK_INTERVAL_MS) return Promise.resolve();
  }
  checking = (async () => {
    initialization ??= markCurrentBundleReady();
    if (!await initialization) return;
    try {
      const response = await fetch(OTA_MANIFEST_URL, { cache: 'no-store', signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error(`Manifest request failed: HTTP ${response.status}`);
      const manifest: unknown = await response.json();
      if (!manifest || typeof manifest !== 'object' ||
          !('bundleId' in manifest) || !('url' in manifest) || !('checksum' in manifest)) {
        throw new Error('Invalid OTA manifest');
      }
      const { bundleId, url, checksum } = manifest;
      const expectedPrefix = `${OTA_BASE}/bundles/`;
      if (typeof bundleId !== 'string' || !/^[a-f0-9]{40}$/.test(bundleId) ||
          typeof url !== 'string' || !url.startsWith(expectedPrefix) || !url.endsWith(`/${bundleId}.zip`) ||
          typeof checksum !== 'string' || !/^[a-f0-9]{64}$/.test(checksum)) {
        throw new Error('OTA manifest contains an invalid bundle reference');
      }
      const current = await LiveUpdate.getCurrentBundle();
      // A resume/data-refresh check must not replace an in-flight apply state.
      if (applying) return;
      lastSuccessfulManifestCheck = Date.now();
      if (current.bundleId === bundleId || (!current.bundleId && import.meta.env.VITE_BUILD_ID === bundleId)) {
        publish(idle);
        return;
      }
      if (!dismissed.has(bundleId)) publish({ manifest: { bundleId, url, checksum }, phase: 'available' });
    } catch (error) {
      // Offline/invalid manifests must never prevent opening the app.
      console.warn('[OTA] Update check failed:', error);
    }
  })().finally(() => { checking = undefined; });
  return checking;
}

export function deferOtaUpdate() {
  if (applying || !state.manifest) return;
  // Memory-only: remember the choice during this run, ask again on next launch.
  dismissed.add(state.manifest.bundleId);
  publish(idle);
}

export async function applyOtaUpdate() {
  const manifest = state.manifest;
  if (applying || !manifest) return;
  applying = true;
  try {
    if (!await initialization) throw new Error('Current bundle is not ready');
    publish({ manifest, phase: 'downloading' });
    const next = await LiveUpdate.getNextBundle();
    if (next.bundleId !== manifest.bundleId) await LiveUpdate.downloadBundle(manifest);
    publish({ manifest, phase: 'applying' });
    // Stage only after explicit consent, so "later" cannot install on restart.
    await LiveUpdate.setNextBundle({ bundleId: manifest.bundleId });
    await LiveUpdate.reload();
    publish(idle);
  } catch (error) {
    console.warn('[OTA] Update apply failed:', error);
    publish({ manifest, phase: 'error' });
  } finally {
    applying = false;
  }
}

let started = false;
export function initializeLiveUpdates() {
  if (started || !Capacitor.isNativePlatform()) return;
  started = true;
  // Play-only packages never fetch or offer a frozen, potentially older OTA.
  if (playOnly) {
    initialization ??= markCurrentBundleReady();
    return;
  }
  void checkForOtaUpdate();
  void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
    if (isActive) void checkForOtaUpdate({ automatic: true });
  }).catch(error => console.warn('[OTA] Resume listener unavailable:', error));
}
