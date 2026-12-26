export function keepScreenOn(): () => void {
  if (!('wakeLock' in navigator)) return () => {};
  let lock: WakeLockSentinel | null = null;
  let asking = false;
  let stopped = false;
  const ask = async () => {
    if (asking || (lock && !lock.released) || document.visibilityState !== 'visible' || !window.matchMedia('(pointer: coarse)').matches) return;
    asking = true;
    lock = await navigator.wakeLock.request('screen').catch(() => null);
    asking = false;
    if (stopped) void lock?.release();
  };
  document.addEventListener('visibilitychange', ask);
  window.addEventListener('pointerdown', ask);
  void ask();
  return () => {
    stopped = true;
    document.removeEventListener('visibilitychange', ask);
    window.removeEventListener('pointerdown', ask);
    void lock?.release();
  };
}
