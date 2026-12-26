import { closeTopLayer, hasLayer, layersChanged } from './hooks';
import { useApp, type Screen } from './store';

interface Entry {
  screen: Screen;
  depth: number;
  from: Screen | null;
}

const ROOT: Entry = { screen: 'today', depth: 0, from: null };
// Chrome keeps 50 entries and drops the oldest, which would put Today out of reach.
const MAX_DEPTH = 40;

let travellingTo: number | null = null;
let here: Entry;

function write(method: 'pushState' | 'replaceState', entry: Entry) {
  history[method](entry, '');
  here = entry;
}

function travel(delta: number) {
  travellingTo = here.depth + delta;
  history.go(delta);
}

function sync() {
  if (travellingTo !== null) return;
  const { screen } = useApp.getState();
  const { depth, from } = here;
  const guard = here.screen === 'today' && depth > 0;
  if (screen === here.screen) {
    if (screen !== 'today') return;
    if (depth && !hasLayer()) travel(-depth);
    else if (!depth && hasLayer()) write('pushState', { screen, depth: 1, from: screen });
  } else if (screen === 'today') travel(-depth);
  else if (screen === from && screen !== 'practice') travel(-1);
  else if (guard || depth === MAX_DEPTH) write('replaceState', { screen, depth, from });
  else write('pushState', { screen, depth: depth + 1, from: here.screen });
}

function onPopState() {
  const left = here;
  if (!history.state) write('replaceState', ROOT);
  here = history.state as Entry;
  const ours = here.depth === travellingTo;
  travellingTo = null;
  if (ours) return sync();
  if (hasLayer()) {
    closeTopLayer();
    // Going forward, not pushing: Chrome skips entries added without a tap when Back is pressed.
    travel(left.depth - here.depth);
  } else useApp.getState().go(here.screen);
  sync();
}

/** Keeps browser history in step with the screen, so Back closes a layer or opens the screen before. */
export function followHistory(): () => void {
  if (!history.state) write('replaceState', ROOT);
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
