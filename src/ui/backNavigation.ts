import { closeTopLayer, hasLayer, layersChanged } from './hooks';
import { useApp, type Screen } from './store';

interface Entry {
  screen: Screen;
  depth: number;
  from: Screen | null;
}

let traversing = false;
let here: Entry;

function write(method: 'pushState' | 'replaceState', entry: Entry) {
  history[method](entry, '');
  here = entry;
}

function travel(delta: number) {
  traversing = true;
  history.go(delta);
}

function sync() {
  if (traversing) return;
  const { screen } = useApp.getState();
  const { depth, from } = here;
  const guard = here.screen === 'today' && depth > 0;
  if (screen === here.screen) {
    if (screen !== 'today') return;
    if (depth && !hasLayer()) travel(-depth);
    else if (!depth && hasLayer()) write('pushState', { screen, depth: 1, from: screen });
  } else if (screen === 'today') travel(-depth);
  else if (screen === from && screen !== 'practice') travel(-1);
  else if (guard) write('replaceState', { screen, depth, from });
  else write('pushState', { screen, depth: depth + 1, from: here.screen });
}

function onPopState() {
  const left = here;
  here = history.state as Entry;
  if (traversing) traversing = false;
  else if (hasLayer()) {
    closeTopLayer();
    // Going forward, not pushing: Chrome skips entries added without a tap when Back is pressed.
    travel(left.depth - here.depth);
  } else useApp.getState().go(here.screen);
  sync();
}

/** Keeps browser history in step with the screen, so Back closes a layer or opens the screen before. */
export function followHistory(): () => void {
  if (!history.state) write('replaceState', { screen: 'today', depth: 0, from: null });
  here = history.state as Entry;
  window.addEventListener('popstate', onPopState);
  const offScreen = useApp.subscribe((s, prev) => s.screen !== prev.screen && sync());
  const offLayers = layersChanged.on(() => queueMicrotask(sync));
  sync();
  return () => {
    window.removeEventListener('popstate', onPopState);
    offScreen();
    offLayers();
  };
}
