import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useApp, type Screen } from './store';
import { runtime } from './runtime';
import { registerPwa } from './pwa';
import { keepScreenOn } from './wakeLock';
import { followHistory } from './backNavigation';
import { PHONE_LANDSCAPE, PHONE_PORTRAIT, useDismiss, useEscape, useMedia } from './hooks';
import { Sidebar } from './sidebar/Sidebar';
import { FreePlay } from './screens/FreePlay';
import { Toasts } from './components/Toasts';
import { ImportSummary } from './components/ImportSummary';
import { TranscribeProgress } from './components/TranscribeProgress';
import { importFiles } from './importer';
import { CalibrationWizard } from './calibration/CalibrationWizard';
import { DevPanel } from './dev/DevPanel';
import { QuickCheck } from './calibration/QuickCheck';
import { Icon } from './components/Icon';

const NAV: { id: Screen; label: string; more?: boolean }[] = [
  { id: 'today', label: 'Today' },
  { id: 'library', label: 'Library' },
  { id: 'practice', label: 'Practice' },
  { id: 'course', label: 'Course', more: true },
  { id: 'drills', label: 'Drills', more: true },
  { id: 'free', label: 'Free play' },
  { id: 'editor', label: 'Script editor', more: true },
  { id: 'progress', label: 'Progress', more: true },
  { id: 'settings', label: 'Settings', more: true },
];

function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  if (!t) return false;
  return t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName);
}

export function App() {
  const screen = useApp((s) => s.screen);
  const go = useApp((s) => s.go);
  const openCourse = useApp((s) => s.openCourse);
  const theme = useApp((s) => s.settings.theme);
  const loadSettings = useApp((s) => s.loadSettings);
  const [screens, setScreens] = useState<Partial<Record<Screen, () => ReactNode>>>({});
  const pendingImport = useApp((s) => s.pendingImport);
  const calibrationOpen = useApp((s) => s.calibrationOpen);
  const quickCheckOpen = useApp((s) => s.quickCheckOpen);
  const setApp = useApp((s) => s.set);
  const debug = useApp((s) => s.settings.debug) || new URLSearchParams(location.search).has('debug');
  const [dragging, setDragging] = useState(false);
  // Practice with a piece open hides the nav to give the sheet music the height.
  const immersive = useApp((s) => s.screen === 'practice' && !!s.score);
  const navOpen = useApp((s) => s.navOpen);
  const navRef = useRef<HTMLElement>(null);
  const portrait = useMedia(PHONE_PORTRAIT);
  const landscape = useMedia(PHONE_LANDSCAPE);
  const phone = portrait || landscape;
  useEscape(phone && immersive && navOpen, () => setApp({ navOpen: false }));
  const [more, setMore] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  useDismiss(moreRef, phone && more, () => setMore(false));
  useEffect(() => setMore(false), [phone]);

  useEffect(() => {
    void loadSettings();
    void registerPwa();
    // Screens are loaded lazily so the shell paints fast.
    void import('./screens/index').then((m) => setScreens(m.SCREENS));
  }, [loadSettings]);

  useEffect(() => {
    if (theme === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(keepScreenOn, []);
  useEffect(followHistory, []);

  // Global virtual-input keyboard handling.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as Element).closest?.('.immersive .sidebar')) return;
      if (e.shiftKey) return; // Shift+letter = practice shortcuts
      // Computer keys play notes only when the virtual input is selected (clicks always work).
      if (useApp.getState().settings.inputSource !== 'virtual') return;
      if (runtime.virtual.keyDown(e.code, e.timeStamp, e.repeat)) {
        e.preventDefault();
        void runtime.ensureAudio();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (runtime.virtual.keyUp(e.code, e.timeStamp)) e.preventDefault();
    };
    const gesture = () => void runtime.ensureAudio();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('pointerdown', gesture, { once: true });
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('pointerdown', gesture);
    };
  }, []);

  // Auto-hiding phone bar: the mouse at the top edge or a swipe down from the top brings it back.
  useEffect(() => {
    if (!phone) return;
    if (!immersive) {
      setApp({ navOpen: false });
      return;
    }
    const open = (v: boolean) => {
      if (useApp.getState().navOpen !== v) setApp({ navOpen: v });
    };
    const inNav = (t: EventTarget | null) => !!navRef.current && t instanceof Node && navRef.current.contains(t);
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      if (e.clientY <= 8) open(true);
      else if (useApp.getState().navOpen && !inNav(e.target)) {
        const bottom = navRef.current?.getBoundingClientRect().bottom ?? 0;
        if (e.clientY > bottom + 24) open(false);
      }
    };
    const leave = (e: MouseEvent) => {
      if (e.clientY <= 0) open(true);
    };
    const down = (e: PointerEvent) => {
      if ((portrait || e.pointerType !== 'mouse') && !inNav(e.target) && !(e.target as Element | null)?.closest?.('.nav-handle')) open(false);
    };
    let swipeY: number | null = null;
    const touchStart = (e: TouchEvent) => {
      const y = e.touches[0]?.clientY ?? Infinity;
      swipeY = e.touches.length === 1 && y < 32 ? y : null;
    };
    const touchMove = (e: TouchEvent) => {
      if (swipeY === null) return;
      if ((e.touches[0]?.clientY ?? 0) - swipeY > 30) {
        swipeY = null;
        open(true);
      }
    };
    if (!portrait) {
      window.addEventListener('pointermove', move);
      document.documentElement.addEventListener('mouseleave', leave);
      window.addEventListener('touchstart', touchStart, { passive: true });
      window.addEventListener('touchmove', touchMove, { passive: true });
    }
    window.addEventListener('pointerdown', down);
    return () => {
      window.removeEventListener('pointermove', move);
      document.documentElement.removeEventListener('mouseleave', leave);
      window.removeEventListener('pointerdown', down);
      window.removeEventListener('touchstart', touchStart);
      window.removeEventListener('touchmove', touchMove);
    };
  }, [immersive, portrait, phone, setApp]);

  // Drag-and-drop import anywhere.
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setDragging(true);
    };
    const leave = () => {
      depth = Math.max(0, depth - 1);
      if (!depth) setDragging(false);
    };
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      if (e.dataTransfer?.files.length) void importFiles(e.dataTransfer.files);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);

  const render = screens[screen] ?? (screen === 'free' ? () => <FreePlay /> : null);

  const navButton = (n: (typeof NAV)[number]) => (
    <button
      key={n.id}
      aria-current={screen === n.id ? 'page' : undefined}
      onClick={() => {
        setMore(false);
        if (n.id === 'course') openCourse();
        else go(n.id);
      }}
    >
      {n.label}
    </button>
  );

  return (
    <div className={`app${phone ? '' : ' sided'}${screen === 'practice' ? ' practicing' : ''}${immersive ? ' immersive' : ''}${immersive && navOpen ? ' nav-open' : ''}`}>
      <a
        className="skip-link"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('main')?.focus();
        }}
      >
        Skip to content
      </a>
      {phone ? (
        <header className="nav" key={portrait ? 'bottom' : 'top'} ref={navRef}>
          <div className="brand">Duetkeys</div>
          <nav aria-label="Main">
            <div className="nav-links">{NAV.filter((n) => !n.more).map(navButton)}</div>
            <div className="nav-more" ref={moreRef}>
              <button aria-expanded={more} aria-current={NAV.some((n) => n.more && n.id === screen) ? 'page' : undefined} onClick={() => setMore(!more)}>
                More
              </button>
              {more && <div className="nav-more-list">{NAV.filter((n) => n.more).map(navButton)}</div>}
            </div>
          </nav>
          <div className="nav-end">
            <a className="icon-btn" href="https://github.com/JoaoAnt42/duetkeys" target="_blank" rel="noreferrer" aria-label="Duetkeys on GitHub" title="Free and open source, MIT licensed">
              <Icon name="github" />
            </a>
          </div>
        </header>
      ) : (
        <Sidebar immersive={immersive}>{NAV.map(navButton)}</Sidebar>
      )}
      <main className="main" id="main" tabIndex={-1}>
        {render ? render() : <div className="page muted">Loading…</div>}
      </main>
      <Toasts />
      {pendingImport && <ImportSummary key={pendingImport.id} initial={pendingImport} existing={false} />}
      <TranscribeProgress />
      {dragging && <div className="drag-overlay">Drop to import</div>}
      {debug && <DevPanel />}
      {quickCheckOpen && <QuickCheck onClose={() => setApp({ quickCheckOpen: false })} />}
      {calibrationOpen && <CalibrationWizard onClose={() => setApp({ calibrationOpen: false })} />}
    </div>
  );
}
