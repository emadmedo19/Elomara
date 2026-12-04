import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useEffect, useLayoutEffect, useRef } from 'react';

const layers = new Set<() => void>();

// Register while a dialog or nested screen is open. The most recently opened
// layer gets Back first, including while its existing close action is busy.
export function useAndroidBackLayer(open: boolean, close: () => void) {
  const latestClose = useRef(close);
  useLayoutEffect(() => { latestClose.current = close; }, [close]);
  useLayoutEffect(() => {
    if (!open || Capacitor.getPlatform() !== 'android') return;
    const handler = () => latestClose.current();
    layers.add(handler);
    return () => { layers.delete(handler); };
  }, [open]);
}

// Only the mounted role's navigation owns the native listener.
export function useAndroidBack(enabled: boolean, back: () => void) {
  const latestBack = useRef(back);
  useLayoutEffect(() => { latestBack.current = back; }, [back]);
  useEffect(() => {
    if (!enabled || Capacitor.getPlatform() !== 'android') return;
    let active = true;
    const listener = App.addListener('backButton', () => {
      if (!active) return;
      const top = Array.from(layers).at(-1);
      if (top) top();
      else latestBack.current();
    }).catch(error => console.warn('Android Back listener unavailable', error));
    return () => {
      active = false;
      void listener.then(handle => handle?.remove());
    };
  }, [enabled]);
}

export function leaveAndroidApp() {
  void App.minimizeApp().catch(error => console.warn('Unable to leave Android app', error));
}
