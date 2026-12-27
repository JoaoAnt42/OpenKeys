import { useEffect, useRef, useState, type RefObject } from 'react';
import { Emitter } from '../core/emitter';
import { useApp } from './store';

export const PHONE_PORTRAIT = '(max-width: 599px)';
export const PHONE_LANDSCAPE = '(max-height: 540px) and (orientation: landscape) and (pointer: coarse)';
export const DOCKED_SIDEBAR = '(min-width: 1024px)';

const layers: { current: () => void }[] = [];

export const layersChanged = new Emitter<void>();

export const hasLayer = (): boolean => layers.length > 0;

export function closeTopLayer(): void {
  layers[layers.length - 1]?.current();
}

function closeOnEscape(e: KeyboardEvent) {
  if (e.key === 'Escape') closeTopLayer();
}

/** Escape closes `close` only while it is the layer opened last. */
export function useEscape(open: boolean, close: () => void) {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open) return;
    if (!layers.length) window.addEventListener('keydown', closeOnEscape);
    layers.push(closeRef);
    layersChanged.emit();
    return () => {
      layers.splice(layers.indexOf(closeRef), 1);
      if (!layers.length) window.removeEventListener('keydown', closeOnEscape);
      layersChanged.emit();
    };
  }, [open]);
}

/** Keeps Escape and Back from reaching what is under a dialog that only its own buttons close. */
export function useBlockingLayer(open = true) {
  useEscape(open, () => {});
}

export function useDismiss(ref: RefObject<Element | null>, open: boolean, close: (press?: PointerEvent) => void) {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEscape(open, close);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) closeRef.current(e);
    };
    window.addEventListener('pointerdown', down);
    return () => window.removeEventListener('pointerdown', down);
  }, [ref, open]);
}

/** True when the effective theme is dark. */
export function useDark(): boolean {
  const theme = useApp((s) => s.settings.theme);
  const [sys, setSys] = useState(() => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return;
    const on = () => setSys(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return theme === 'dark' || (theme === 'system' && sys);
}

export function useEmitter<T>(subscribe: (cb: (v: T) => void) => () => void, cb: (v: T) => void, deps: unknown[] = []) {
  useEffect(() => subscribe(cb), deps); // eslint-disable-line react-hooks/exhaustive-deps
}

/** The window's width in CSS pixels. */
export function useWindowWidth(): number {
  const [w, setW] = useState(() => window.innerWidth);
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return w;
}

/** An element's content width in CSS pixels, 0 until measured. */
export function useElementWidth(ref: RefObject<Element | null>): number {
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setW(entry.contentRect.width));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref]);
  return w;
}

/** True while a media query matches. */
export function useMedia(query: string): boolean {
  const [m, setM] = useState(() => window.matchMedia?.(query).matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return m;
}
