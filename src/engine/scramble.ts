const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export interface ScrambleController {
  element: HTMLElement;
  target: string;
  startDelay: number; // seconds after trigger
  stepTime: number; // 0.028s per glyph
  uppercase: boolean;
  lastKey: string;
  startedAt: number | null;
  done: boolean;
}

export function createScrambleState(
  element: HTMLElement,
  target: string,
  startDelay = 0,
  stepTime = 0.028,
  uppercase = false
): ScrambleController {
  return {
    element,
    target,
    startDelay,
    stepTime,
    uppercase,
    lastKey: '',
    startedAt: null,
    done: false,
  };
}

/**
 * Updates a DOM element's inner children cleanly with resolved spans + unresolved 45% opacity spans.
 * Each glyph resolves left-to-right every `stepTime` seconds (0.028s).
 */
export function tickScramble(
  ctrl: ScrambleController,
  nowSec: number,
  active: boolean,
  reducedMotion: boolean
): void {
  if (!active) {
    if (ctrl.startedAt !== null || ctrl.lastKey !== '__hidden__') {
      ctrl.startedAt = null;
      ctrl.done = false;
      ctrl.lastKey = '__hidden__';
      ctrl.element.textContent = '';
    }
    return;
  }

  if (reducedMotion) {
    if (!ctrl.done) {
      ctrl.element.textContent = ctrl.target;
      ctrl.done = true;
      ctrl.lastKey = '__done__';
    }
    return;
  }

  if (ctrl.startedAt === null) {
    ctrl.startedAt = nowSec;
    ctrl.done = false;
  }

  const elapsed = nowSec - ctrl.startedAt - ctrl.startDelay;
  const len = ctrl.target.length;

  if (elapsed < 0) {
    if (ctrl.lastKey !== '__wait__') {
      ctrl.element.textContent = '\u00A0';
      ctrl.lastKey = '__wait__';
    }
    return;
  }

  const resolvedCount = Math.floor(elapsed / ctrl.stepTime);
  if (resolvedCount >= len) {
    if (!ctrl.done) {
      ctrl.element.textContent = ctrl.target;
      ctrl.done = true;
      ctrl.lastKey = '__done__';
    }
    return;
  }

  // Throttle random glyph flicker to ~30Hz for crisp legibility
  const frameBucket = Math.floor(elapsed * 30);
  const key = `${resolvedCount}:${frameBucket}`;
  if (key === ctrl.lastKey) return;
  ctrl.lastKey = key;

  const resolved = ctrl.target.slice(0, resolvedCount);
  // Show a rolling frontier of unresolved glyphs (up to remaining length)
  const frontierLen = Math.min(len - resolvedCount, Math.max(4, Math.floor((elapsed / ctrl.stepTime) * 1.6) + 3));
  let scrambled = '';
  const pool = ctrl.uppercase ? GLYPHS.slice(0, 26) : GLYPHS;

  for (let i = 0; i < frontierLen; i++) {
    const ch = ctrl.target[resolvedCount + i];
    if (ch === ' ' || ch === '.' || ch === '—') {
      scrambled += ch;
    } else {
      const hash = Math.abs(Math.sin((resolvedCount + i + 1) * 12.9898 + frameBucket * 78.233) * 43758.5453);
      const idx = Math.floor((hash - Math.floor(hash)) * pool.length);
      scrambled += pool[idx];
    }
  }

  // Build safely via DOM nodes (zero raw HTML injection)
  ctrl.element.textContent = '';
  if (resolved) {
    ctrl.element.appendChild(document.createTextNode(resolved));
  }
  if (scrambled) {
    const span = document.createElement('span');
    span.style.opacity = '0.45';
    span.textContent = scrambled;
    ctrl.element.appendChild(span);
  }
}
