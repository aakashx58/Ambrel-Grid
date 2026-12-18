export type Keyframe = readonly [number, number];

/**
 * Fritsch–Carlson monotone cubic Hermite spline with flat end tangents.
 * Guarantees zero overshoot and soft start/settle between keyframes.
 */
export function createTrack(keys: readonly Keyframe[]): (t: number) => number {
  const n = keys.length;
  if (n === 0) return () => 0;
  if (n === 1) return () => keys[0][1];

  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    xs[i] = keys[i][0];
    ys[i] = keys[i][1];
  }

  const h = new Float64Array(n - 1);
  const d = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    h[i] = xs[i + 1] - xs[i];
    d[i] = h[i] !== 0 ? (ys[i + 1] - ys[i]) / h[i] : 0;
  }

  const m = new Float64Array(n);
  // Flat tangents at both ends
  m[0] = 0;
  m[n - 1] = 0;

  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) {
      m[i] = 0;
    } else {
      const w1 = 2 * h[i] + h[i - 1];
      const w2 = h[i] + 2 * h[i - 1];
      m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    }
  }

  // Fritsch–Carlson monotonicity enforcement
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(d[i]) < 1e-12) {
      m[i] = 0;
      m[i + 1] = 0;
    } else {
      const a = m[i] / d[i];
      const b = m[i + 1] / d[i];
      const sq = a * a + b * b;
      if (sq > 9) {
        const tau = 3 / Math.sqrt(sq);
        m[i] = tau * a * d[i];
        m[i + 1] = tau * b * d[i];
      }
    }
  }

  return (t: number): number => {
    if (t <= xs[0]) return ys[0];
    if (t >= xs[n - 1]) return ys[n - 1];

    // Binary search interval
    let lo = 0;
    let hi = n - 2;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (t < xs[mid]) {
        hi = mid - 1;
      } else if (t > xs[mid + 1]) {
        lo = mid + 1;
      } else {
        lo = mid;
        break;
      }
    }

    const i = Math.min(Math.max(lo, 0), n - 2);
    const dx = h[i];
    if (dx <= 0) return ys[i];
    const u = (t - xs[i]) / dx;
    const u2 = u * u;
    const u3 = u2 * u;

    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + u;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = u3 - u2;

    return h00 * ys[i] + h10 * dx * m[i] + h01 * ys[i + 1] + h11 * dx * m[i + 1];
  };
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function easeOutCubic(x: number): number {
  const t = clamp01(x);
  const inv = 1 - t;
  return 1 - inv * inv * inv;
}

/**
 * Piecewise-linear mapping from smoothed scroll s in [0, 18] to story time τ in [3.2, 22.6].
 */
const SCROLL_S = [0, 2.5, 3.0, 10.5, 11.1, 18.0];
const STORY_TAU = [3.2, 5.7, 7.0, 14.5, 15.7, 22.6];

export function scrollToTau(s: number): number {
  if (s <= SCROLL_S[0]) return STORY_TAU[0];
  const last = SCROLL_S.length - 1;
  if (s >= SCROLL_S[last]) return STORY_TAU[last];
  for (let i = 0; i < last; i++) {
    if (s <= SCROLL_S[i + 1]) {
      const f = (s - SCROLL_S[i]) / (SCROLL_S[i + 1] - SCROLL_S[i]);
      return STORY_TAU[i] + f * (STORY_TAU[i + 1] - STORY_TAU[i]);
    }
  }
  return STORY_TAU[last];
}

export function tauToScroll(tau: number): number {
  if (tau <= STORY_TAU[0]) return SCROLL_S[0];
  const last = STORY_TAU.length - 1;
  if (tau >= STORY_TAU[last]) return SCROLL_S[last];
  for (let i = 0; i < last; i++) {
    if (tau <= STORY_TAU[i + 1]) {
      const f = (tau - STORY_TAU[i]) / (STORY_TAU[i + 1] - STORY_TAU[i]);
      return SCROLL_S[i] + f * (SCROLL_S[i + 1] - SCROLL_S[i]);
    }
  }
  return SCROLL_S[last];
}

export const TOTAL_STORY_UNITS = 18;
export const SCROLL_UNIT_VH_RATIO = 0.22;

// ---------------------------------------------------------------------------
// Intro time-based tracks (seconds since page load)
// ---------------------------------------------------------------------------
const trIntroHeroLen = createTrack([
  [0.2, 0.0],
  [0.4, 0.26],
  [0.6, 0.43],
  [1.0, 0.72],
  [1.5, 0.9],
  [2.1, 1.0],
]);
const trIntroHeroDensity = createTrack([
  [0.3, 0.3],
  [2.0, 1.0],
]);
const trIntroWallSettle = createTrack([
  [1.9, 0.0],
  [3.0, 1.0],
]);
const trIntroBokeh = createTrack([
  [0.9, 0.0],
  [1.8, 1.0],
]);

// ---------------------------------------------------------------------------
// Camera tracks (τ)
// ---------------------------------------------------------------------------
const trCamDolly = createTrack([
  [3.2, 0.0],
  [3.6, 0.5],
  [4.0, 2.4],
  [4.4, 3.2],
  [5.4, 3.5],
  [7.0, 3.5],
  [8.4, 1.85],
  [9.6, 0.45],
  [10.8, 0.0],
]);

const trCamYaw = createTrack([
  [3.2, 0.0],
  [4.6, 0.18],
  [7.0, 0.18],
  [9.4, 0.0],
]);

// ---------------------------------------------------------------------------
// Bokeh track (τ)
// ---------------------------------------------------------------------------
const trBokehScrollFade = createTrack([
  [3.3, 1.0],
  [4.6, 0.0],
]);

// ---------------------------------------------------------------------------
// Hero fan tracks (τ)
// ---------------------------------------------------------------------------
const trHeroOriginDrop = createTrack([
  [3.2, 0.0],
  [4.6, 0.25],
  [7.0, 0.25],
  [9.2, 0.18],
]);

const trHeroOriginShiftX = createTrack([
  [9.2, 0.0],
  [11.6, 0.65],
]);

const trHeroWaveAmp = createTrack([
  [3.2, 0.012],
  [4.6, 0.23],
  [7.0, 0.23],
  [8.4, 0.04],
]);

const trHeroCurl = createTrack([
  [3.2, 0.0],
  [4.6, 0.35],
  [7.0, 0.35],
  [8.4, 0.08],
]);

const trHeroWallX = createTrack([
  [3.2, 0.47],
  [3.6, 0.48],
  [4.6, 0.53],
  [7.0, 0.55],
  [9.2, 0.58],
]);

const trHeroWallBeadGlow = createTrack([
  [3.2, 0.38],
  [3.4, 1.0],
  [7.2, 1.0],
  [8.2, 0.0],
]);

const trHeroSpreadMul = createTrack([
  [7.0, 1.0],
  [8.4, 0.38],
]);

const trHeroDensityMul = createTrack([
  [7.0, 1.0],
  [8.4, 0.3],
]);

const trHeroAlpha = createTrack([
  [7.0, 1.0],
  [8.4, 0.75],
  [9.4, 0.62],
  [11.6, 0.0],
]);

// ---------------------------------------------------------------------------
// Beat 2: Incoming line & node tracks (τ)
// ---------------------------------------------------------------------------
const trLineGrow = createTrack([
  [4.15, 0.0],
  [4.6, 1.0],
]);

const trLineAlpha = createTrack([
  [4.12, 0.0],
  [4.24, 1.0],
  [7.2, 1.0],
  [8.8, 0.0],
]);

const trNodeGlow = createTrack([
  [4.42, 0.0],
  [4.75, 1.0],
  [7.4, 0.9],
  [9.1, 0.0],
]);

// ---------------------------------------------------------------------------
// Beat 3 & 5: Brush tracks (τ)
// ---------------------------------------------------------------------------
const trBrushReveal = createTrack([
  [4.6, 0.0],
  [4.7, 0.2],
  [4.85, 0.38],
  [5.0, 0.52],
  [5.2, 0.68],
  [5.5, 0.86],
  [5.9, 1.0],
]);

const trBrushFocusOffset = createTrack([
  [4.6, 2.8],
  [7.0, 2.8],
  [8.0, 0.0],
]);

const trBrushWidth = createTrack([
  [4.6, 2.8],
  [7.0, 2.8],
  [8.2, 1.9],
]);

const trBrushDroop = createTrack([
  [4.6, 2.2],
  [7.0, 2.0],
  [7.6, 0.9],
  [8.2, 0.2],
  [9.2, 0.1],
]);

const trBrushSpread = createTrack([
  [4.6, 1.0],
  [7.0, 1.1],
  [8.2, 1.8],
  [9.5, 2.2],
]);

const trBrushLength = createTrack([
  [4.6, 1.3],
  [7.0, 1.35],
  [8.6, 1.85],
  [9.8, 2.15],
]);

const trBrushNodeX = createTrack([
  [4.6, 0.605],
  [7.0, 0.6],
  [8.4, 0.86],
  [9.5, 1.08],
]);

const trBrushNodeY = createTrack([
  [4.6, 0.5],
  [7.0, 0.5],
  [8.4, 0.31],
  [9.5, 0.18],
]);

const trBrushAlpha = createTrack([
  [4.55, 0.0],
  [4.7, 1.0],
  [10.6, 1.0],
  [12.1, 0.0],
]);

// Second wall (W2) on brush strands
const trW2Strength = createTrack([
  [8.5, 0.0],
  [9.05, 1.0],
]);

const trW2X = createTrack([
  [8.5, 0.38],
  [9.1, 0.49],
  [9.25, 0.52],
  [9.8, 0.58],
  [10.5, 0.62],
  [11.5, 0.7],
]);

const trW2BeadGlow = createTrack([
  [8.55, 0.0],
  [9.0, 1.0],
  [10.4, 1.0],
  [11.2, 0.0],
]);

// ---------------------------------------------------------------------------
// Beat 6, 7, 9, 10: Beam → Horn → Hourglass → Tube (Mode 1)
// ---------------------------------------------------------------------------
const trBeamReveal = createTrack([
  [9.0, 0.0],
  [9.3, 0.2],
  [9.6, 0.45],
  [10.0, 0.8],
  [10.4, 1.0],
]);

const trBeamAnchorX = createTrack([
  [9.0, 0.52],
  [9.8, 0.58],
  [10.5, 0.62],
  [11.1, 0.66],
  [12.0, 0.5],
]);

const trBeamHornMorph = createTrack([
  [9.8, 0.0],
  [11.8, 1.0],
]);

const trBeamHornRadius = createTrack([
  [9.4, 0.04],
  [10.8, 0.4],
  [12.0, 0.09],
  [13.4, 0.62],
]);

const trBeamRoll = createTrack([
  [9.6, 0.0],
  [12.0, -0.35],
  [12.4, -0.52],
  [12.8, -0.7],
  [13.1, -1.15],
  [13.4, -1.8],
  [13.7, -2.62],
  [14.0, -3.1],
  [14.5, -Math.PI],
]);

const trBeamDofFocusOffset = createTrack([
  [12.6, 0.0],
  [13.35, 9.0],
  [13.85, 0.0],
]);

const trHourglassMorph = createTrack([
  [13.25, 0.0],
  [14.3, 1.0],
]);

const trHourglassRingRadius = createTrack([
  [13.35, 0.62],
  [13.85, 1.0],
  [14.5, 1.35],
  [15.7, 1.35],
  [16.4, 0.03],
]);

const trHourglassTwist = createTrack([
  [13.3, 0.6],
  [14.5, 2.75],
  [15.7, 2.75],
  [16.4, 3.3],
]);

const trBeamWidth = createTrack([
  [9.0, 2.0],
  [12.6, 2.4],
  [13.4, 3.6],
  [14.3, 2.88], // 3.6 * 0.8 for crisp hourglass woven lines
  [15.7, 2.88],
  [16.4, 2.4],
  [17.6, 3.2],
]);

const trTubeMorph = createTrack([
  [16.0, 0.0],
  [16.65, 1.0],
]);

const trTubeBundleRadius = createTrack([
  [16.0, 0.045],
  [17.6, 0.05],
]);

const trTubeScale = createTrack([
  [16.0, 0.7],
  [16.4, 0.82],
  [16.8, 0.98],
  [17.2, 1.08],
  [17.6, 1.22],
  [18.0, 1.5],
  [18.4, 1.9],
]);

const trTubePushZ = createTrack([
  [16.0, 0.0],
  [16.5, 0.6],
  [17.0, 0.9],
  [17.4, 1.4],
  [17.9, 3.0],
  [18.4, 4.4],
]);

const trTubeDriftX = createTrack([
  [16.0, 0.0],
  [18.4, 0.7],
]);

const trTubeTiltX = createTrack([
  [16.0, 0.0],
  [18.4, 0.9],
]);

const trBeamAlpha = createTrack([
  [8.95, 0.0],
  [9.2, 1.0],
  [18.2, 1.0],
  [18.6, 0.0],
]);

// ---------------------------------------------------------------------------
// Beat 11: Radial Iris (τ 18.55 - 20.2+)
// ---------------------------------------------------------------------------
const trIrisAlpha = createTrack([
  [18.55, 0.0],
  [18.85, 1.0],
  [22.6, 0.95],
]);

const trIrisInnerR = createTrack([
  [18.6, 0.03],
  [18.8, 0.04],
  [19.2, 0.09],
  [19.6, 0.16],
  [20.2, 0.32],
]);

const trIrisOuterR = createTrack([
  [18.6, 0.05],
  [18.8, 0.09],
  [19.2, 0.19],
  [19.6, 0.45],
  [20.2, 0.95],
]);

const trIrisTiltX = createTrack([
  [18.6, 0.8],
  [20.2, 0.5],
]);

const trIrisY = createTrack([
  [18.6, 0.5],
  [20.2, 0.4],
]);

// ---------------------------------------------------------------------------
// Beat 12 & Text overlays
// ---------------------------------------------------------------------------
const trHeroExit = createTrack([
  [3.6, 0.0],
  [3.95, 1.0],
]);

const trSectionBExit = createTrack([
  [7.0, 0.0],
  [7.9, 1.0],
]);

const trSectionCExit = createTrack([
  [15.75, 0.0],
  [16.45, 1.0],
]);

const trDashboardProgress = createTrack([
  [19.3, 0.0],
  [20.2, 0.45],
  [21.4, 0.85],
  [22.6, 1.0],
]);

export interface StoryState {
  tau: number;
  sSm: number;
  time: number;
  introTime: number;
  isPortrait: boolean;

  camDolly: number;
  camYaw: number;

  bokehAlpha: number;
  bokehParallax: number;

  hero: {
    reveal: number;
    density: number;
    alpha: number;
    originX: number;
    originY: number;
    length: number;
    spread: number;
    waveAmp: number;
    curl: number;
    wallX: number;
    wallStrength: number;
    wallBeadGlow: number;
    focus: number;
  };

  line: {
    grow: number;
    alpha: number;
    nodeX: number;
    nodeY: number;
    nodeGlow: number;
  };

  brush: {
    reveal: number;
    alpha: number;
    nodeX: number;
    nodeY: number;
    length: number;
    spread: number;
    droop: number;
    width: number;
    focus: number;
    w2X: number;
    w2Strength: number;
    w2BeadGlow: number;
  };

  beam: {
    alpha: number;
    reveal: number;
    anchorX: number;
    hornMorph: number;
    hornRadius: number;
    roll: number;
    focus: number;
    width: number;
    hourglassMorph: number;
    hourglassRingRadius: number;
    hourglassTwist: number;
    tubeMorph: number;
    tubeBundleRadius: number;
    tubeScale: number;
    tubePushZ: number;
    tubeDriftX: number;
    tubeTiltX: number;
  };

  iris: {
    alpha: number;
    innerR: number;
    outerR: number;
    tiltX: number;
    centerY: number;
  };

  ui: {
    navOpacity: number;
    heroCtaWipe: number;
    heroParaOpacity: number;
    heroDemoOpacity: number;
    heroExit: number;
    sectionBActive: boolean;
    sectionBExit: number;
    sectionCActive: boolean;
    sectionCExit: number;
    dashboardProgress: number;
    scrollCueOpacity: number;
  };
}

export function evaluateStory(
  sSm: number,
  time: number,
  introTime: number,
  isPortrait: boolean,
  reducedMotion: boolean
): StoryState {
  const tau = scrollToTau(sSm);
  const it = reducedMotion ? 10.0 : introTime;

  const camDolly = trCamDolly(tau);
  const camYaw = trCamYaw(tau);

  const introLen = trIntroHeroLen(it);
  const introDens = trIntroHeroDensity(it);
  const introWall = trIntroWallSettle(it);
  const introBokeh = trIntroBokeh(it);

  const bokehAlpha = introBokeh * trBokehScrollFade(tau);
  const bokehParallax = (tau - 3.2) * 0.14;

  const portraitLenMul = isPortrait ? 1.5 : 1.0;
  const portraitSpreadMul = isPortrait ? 0.85 : 1.0;
  const baseHeroY = isPortrait ? 0.36 : 0.55;
  const dropMul = isPortrait ? 0.72 : 1.0;

  const heroOriginX = 1.0 + trHeroOriginShiftX(tau);
  const heroOriginY = baseHeroY + trHeroOriginDrop(tau) * dropMul;
  const heroWallX = trHeroWallX(tau);
  const heroWallBeadGlow = introWall * trHeroWallBeadGlow(tau);

  const brushNodeX = trBrushNodeX(tau);
  const brushNodeY = isPortrait ? trBrushNodeY(tau) * 0.78 : trBrushNodeY(tau);

  const navOpacity = reducedMotion ? 1 : smoothstep(0.067, 0.13, it);
  const heroCtaWipe = reducedMotion ? 1 : easeOutCubic((it - 0.83) / (1.13 - 0.83));
  const heroParaOpacity = reducedMotion ? 1 : smoothstep(0.97, 1.3, it);
  const heroDemoOpacity = reducedMotion ? 1 : smoothstep(1.17, 1.3, it);

  return {
    tau,
    sSm,
    time,
    introTime: it,
    isPortrait,

    camDolly,
    camYaw,

    bokehAlpha,
    bokehParallax,

    hero: {
      reveal: introLen,
      density: introDens * trHeroDensityMul(tau),
      alpha: trHeroAlpha(tau),
      originX: heroOriginX,
      originY: heroOriginY,
      length: 2.1 * portraitLenMul,
      spread: 2.05 * trHeroSpreadMul(tau) * portraitSpreadMul,
      waveAmp: trHeroWaveAmp(tau),
      curl: trHeroCurl(tau),
      wallX: heroWallX,
      wallStrength: introWall,
      wallBeadGlow: heroWallBeadGlow,
      focus: 6.0 - camDolly * 0.9,
    },

    line: {
      grow: trLineGrow(tau),
      alpha: trLineAlpha(tau),
      nodeX: brushNodeX,
      nodeY: brushNodeY,
      nodeGlow: trNodeGlow(tau),
    },

    brush: {
      reveal: trBrushReveal(tau),
      alpha: trBrushAlpha(tau),
      nodeX: brushNodeX,
      nodeY: brushNodeY,
      length: trBrushLength(tau) * portraitLenMul,
      spread: trBrushSpread(tau) * portraitSpreadMul,
      droop: trBrushDroop(tau),
      width: trBrushWidth(tau),
      focus: 6.0 + trBrushFocusOffset(tau),
      w2X: trW2X(tau),
      w2Strength: trW2Strength(tau),
      w2BeadGlow: trW2BeadGlow(tau),
    },

    beam: {
      alpha: trBeamAlpha(tau),
      reveal: trBeamReveal(tau),
      anchorX: trBeamAnchorX(tau),
      hornMorph: trBeamHornMorph(tau),
      hornRadius: trBeamHornRadius(tau),
      roll: trBeamRoll(tau),
      focus: 6.0 + trBeamDofFocusOffset(tau),
      width: trBeamWidth(tau),
      hourglassMorph: trHourglassMorph(tau),
      hourglassRingRadius: trHourglassRingRadius(tau),
      hourglassTwist: trHourglassTwist(tau),
      tubeMorph: trTubeMorph(tau),
      tubeBundleRadius: trTubeBundleRadius(tau),
      tubeScale: trTubeScale(tau),
      tubePushZ: trTubePushZ(tau),
      tubeDriftX: trTubeDriftX(tau),
      tubeTiltX: trTubeTiltX(tau),
    },

    iris: {
      alpha: trIrisAlpha(tau),
      innerR: trIrisInnerR(tau),
      outerR: trIrisOuterR(tau),
      tiltX: trIrisTiltX(tau),
      centerY: isPortrait ? trIrisY(tau) * 0.72 : trIrisY(tau),
    },

    ui: {
      navOpacity,
      heroCtaWipe,
      heroParaOpacity,
      heroDemoOpacity,
      heroExit: trHeroExit(tau),
      sectionBActive: tau >= 4.8 && tau < 8.1,
      sectionBExit: trSectionBExit(tau),
      sectionCActive: tau >= 14.0 && tau < 16.6,
      sectionCExit: trSectionCExit(tau),
      dashboardProgress: trDashboardProgress(tau),
      scrollCueOpacity: smoothstep(1.3, 1.9, it) * (1 - smoothstep(3.2, 3.55, tau)),
    },
  };
}
