import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { AmbrelLogoMark, EyebrowRing } from './components/Icons';
import { ActionModal, type ModalMode } from './components/ActionModal';
import { DashboardCard } from './components/DashboardCard';
import { WebGLFibreEngine } from './engine/webglFibreEngine';
import {
  SCROLL_UNIT_VH_RATIO,
  TOTAL_STORY_UNITS,
  evaluateStory,
  smoothstep,
  tauToScroll,
} from './engine/tracks';
import { createScrambleState, tickScramble, type ScrambleController } from './engine/scramble';

export default function App() {
  const [modalMode, setModalMode] = useState<ModalMode>(null);
  const [trackHeightPx, setTrackHeightPx] = useState<number>(() =>
    typeof window !== 'undefined'
      ? Math.round(TOTAL_STORY_UNITS * SCROLL_UNIT_VH_RATIO * window.innerHeight + window.innerHeight)
      : 4500
  );

  // Canvas & DOM refs updated inside the single rAF loop (zero React re-renders per frame)
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const navRef = useRef<HTMLElement | null>(null);

  const heroWrapRef = useRef<HTMLDivElement | null>(null);
  const heroEyebrowRef = useRef<HTMLSpanElement | null>(null);
  const heroLine1Ref = useRef<HTMLSpanElement | null>(null);
  const heroLine2Ref = useRef<HTMLSpanElement | null>(null);
  const heroParaRef = useRef<HTMLParagraphElement | null>(null);
  const heroStartBtnRef = useRef<HTMLButtonElement | null>(null);
  const heroDemoBtnRef = useRef<HTMLButtonElement | null>(null);

  const secBWrapRef = useRef<HTMLDivElement | null>(null);
  const secBEyebrowRef = useRef<HTMLSpanElement | null>(null);
  const secBLine1Ref = useRef<HTMLSpanElement | null>(null);
  const secBLine2Ref = useRef<HTMLSpanElement | null>(null);
  const secBParaRef = useRef<HTMLParagraphElement | null>(null);

  const secCWrapRef = useRef<HTMLDivElement | null>(null);
  const secCEyebrowRef = useRef<HTMLSpanElement | null>(null);
  const secCLine1Ref = useRef<HTMLSpanElement | null>(null);
  const secCLine2Ref = useRef<HTMLSpanElement | null>(null);

  const dashWrapRef = useRef<HTMLDivElement | null>(null);
  const dashCardRef = useRef<HTMLDivElement | null>(null);
  const scrollCueRef = useRef<HTMLDivElement | null>(null);

  const scrollToStoryTau = useCallback((tauTarget: number) => {
    const s = tauToScroll(tauTarget);
    const k = SCROLL_UNIT_VH_RATIO * window.innerHeight;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({
      top: Math.round(s * k),
      behavior: reduced ? 'auto' : 'smooth',
    });
  }, []);

  useEffect(() => {
    const updateHeight = () => {
      const vh = window.innerHeight;
      setTrackHeightPx(Math.round(TOTAL_STORY_UNITS * SCROLL_UNIT_VH_RATIO * vh + vh));
    };
    updateHeight();

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = reducedMotionQuery.matches;
    const onMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
    };
    reducedMotionQuery.addEventListener('change', onMotionChange);

    // Initialize WebGL2 engine (gracefully skips if WebGL2 is unavailable)
    let engine: WebGLFibreEngine | null = null;
    const canvas = canvasRef.current;
    if (canvas) {
      try {
        engine = new WebGLFibreEngine(canvas);
      } catch {
        engine = null;
      }
    }

    const onContextLost = (e: Event) => {
      e.preventDefault();
    };
    const onContextRestored = () => {
      if (canvas) {
        try {
          engine?.destroy();
          engine = new WebGLFibreEngine(canvas);
        } catch {
          engine = null;
        }
      }
    };
    canvas?.addEventListener('webglcontextlost', onContextLost);
    canvas?.addEventListener('webglcontextrestored', onContextRestored);

    const onResize = () => {
      updateHeight();
      engine?.resize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', onResize);

    // Build scramble controllers
    const scrambles: {
      heroEyebrow?: ScrambleController;
      heroL1?: ScrambleController;
      heroL2?: ScrambleController;
      secBEyebrow?: ScrambleController;
      secBL1?: ScrambleController;
      secBL2?: ScrambleController;
      secCEyebrow?: ScrambleController;
      secCL1?: ScrambleController;
      secCL2?: ScrambleController;
    } = {};

    if (heroEyebrowRef.current)
      scrambles.heroEyebrow = createScrambleState(heroEyebrowRef.current, 'GRID INTELLIGENCE', 0, 0.024, true);
    if (heroLine1Ref.current)
      scrambles.heroL1 = createScrambleState(heroLine1Ref.current, 'Next-Generation', 0.04, 0.028, false);
    if (heroLine2Ref.current)
      scrambles.heroL2 = createScrambleState(heroLine2Ref.current, 'Energy Networks', 0.31, 0.028, false);

    if (secBEyebrowRef.current)
      scrambles.secBEyebrow = createScrambleState(secBEyebrowRef.current, 'ABOUT THE PLATFORM', 0, 0.024, true);
    if (secBLine1Ref.current)
      scrambles.secBL1 = createScrambleState(secBLine1Ref.current, 'One Platform.', 0.04, 0.028, false);
    if (secBLine2Ref.current)
      scrambles.secBL2 = createScrambleState(secBLine2Ref.current, 'Endless Energy Possibilities.', 0.31, 0.028, false);

    if (secCEyebrowRef.current)
      scrambles.secCEyebrow = createScrambleState(secCEyebrowRef.current, 'THE SOLUTION', 0, 0.024, true);
    if (secCLine1Ref.current)
      scrambles.secCL1 = createScrambleState(secCLine1Ref.current, 'The Future of Clean Power', 0.04, 0.028, false);
    if (secCLine2Ref.current)
      scrambles.secCL2 = createScrambleState(secCLine2Ref.current, 'Starts Here', 0.31, 0.028, false);

    let secBShownAt: number | null = null;
    let rafId = 0;
    const startMs = performance.now();
    let lastMs = startMs;

    const getScrollTarget = () => {
      const k = Math.max(1, SCROLL_UNIT_VH_RATIO * window.innerHeight);
      const raw = window.scrollY / k;
      return Math.max(0, Math.min(TOTAL_STORY_UNITS, raw));
    };

    let sSm = getScrollTarget();

    const frame = (nowMs: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      const elapsedSec = (nowMs - startMs) / 1000;

      const targetS = getScrollTarget();
      if (reducedMotion) {
        sSm = targetS;
      } else {
        // Exponential follow with 150ms time constant: sSm = target + (sSm - target) * exp(-dt / 0.15)
        sSm = targetS + (sSm - targetS) * Math.exp(-dt / 0.15);
      }

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const isPortrait = vw <= 820 || vw / Math.max(1, vh) < 1;

      const state = evaluateStory(sSm, elapsedSec, elapsedSec, isPortrait, reducedMotion);

      // 1. Render WebGL2 fibres & bloom
      engine?.render(state);

      // 2. Nav intro opacity (0.067-0.13s)
      if (navRef.current) {
        navRef.current.style.opacity = String(state.ui.navOpacity);
      }

      // 3. Hero scramble, clip-path CTA wipe, and Beat 1 exit slide (3.6-3.95)
      const heroScrambleActive = reducedMotion || state.introTime >= 0.13;
      if (scrambles.heroEyebrow)
        tickScramble(scrambles.heroEyebrow, elapsedSec, heroScrambleActive, reducedMotion);
      if (scrambles.heroL1)
        tickScramble(scrambles.heroL1, elapsedSec, heroScrambleActive, reducedMotion);
      if (scrambles.heroL2)
        tickScramble(scrambles.heroL2, elapsedSec, heroScrambleActive, reducedMotion);

      if (heroStartBtnRef.current) {
        const rightInset = (1 - state.ui.heroCtaWipe) * 100;
        heroStartBtnRef.current.style.clipPath = `inset(0 ${rightInset.toFixed(2)}% 0 0 round 999px)`;
      }
      if (heroParaRef.current) {
        heroParaRef.current.style.opacity = String(state.ui.heroParaOpacity);
      }
      if (heroDemoBtnRef.current) {
        heroDemoBtnRef.current.style.opacity = String(state.ui.heroDemoOpacity);
      }
      if (heroWrapRef.current) {
        const exit = state.ui.heroExit;
        const opacity = Math.max(0, 1 - exit);
        heroWrapRef.current.style.opacity = String(opacity);
        heroWrapRef.current.style.transform = `translate3d(0, ${(-exit * 75).toFixed(2)}vh, 0)`;
        heroWrapRef.current.style.pointerEvents = opacity > 0.1 ? 'auto' : 'none';
      }

      // 4. Section B (scrambles in at tau 4.8, paragraph fades over 0.35s, exits 7.0-7.9)
      const bActive = state.ui.sectionBActive;
      if (bActive && secBShownAt === null) secBShownAt = elapsedSec;
      if (!bActive) secBShownAt = null;

      if (scrambles.secBEyebrow) tickScramble(scrambles.secBEyebrow, elapsedSec, bActive, reducedMotion);
      if (scrambles.secBL1) tickScramble(scrambles.secBL1, elapsedSec, bActive, reducedMotion);
      if (scrambles.secBL2) tickScramble(scrambles.secBL2, elapsedSec, bActive, reducedMotion);

      if (secBParaRef.current) {
        const pOp = !bActive
          ? 0
          : reducedMotion
            ? 1
            : smoothstep(0.18, 0.53, elapsedSec - (secBShownAt ?? elapsedSec));
        secBParaRef.current.style.opacity = String(pOp);
      }
      if (secBWrapRef.current) {
        const exit = state.ui.sectionBExit;
        const op = bActive ? Math.max(0, 1 - exit) : 0;
        secBWrapRef.current.style.opacity = String(op);
        const baseY = isPortrait ? '0px' : '-50%';
        secBWrapRef.current.style.transform = `translate3d(0, calc(${baseY} - ${(exit * 45).toFixed(2)}vh), 0)`;
        secBWrapRef.current.style.pointerEvents = op > 0.1 ? 'auto' : 'none';
      }

      // 5. Section C (scrambles in at tau 14.0, exits 15.75-16.45)
      const cActive = state.ui.sectionCActive;
      if (scrambles.secCEyebrow) tickScramble(scrambles.secCEyebrow, elapsedSec, cActive, reducedMotion);
      if (scrambles.secCL1) tickScramble(scrambles.secCL1, elapsedSec, cActive, reducedMotion);
      if (scrambles.secCL2) tickScramble(scrambles.secCL2, elapsedSec, cActive, reducedMotion);

      if (secCWrapRef.current) {
        const exit = state.ui.sectionCExit;
        const op = cActive ? Math.max(0, 1 - exit) : 0;
        secCWrapRef.current.style.opacity = String(op);
        if (isPortrait) {
          secCWrapRef.current.style.transform = `translate3d(0, ${(-exit * 45).toFixed(2)}vh, 0)`;
        } else {
          secCWrapRef.current.style.transform = `translate3d(-50%, calc(-50% - ${(exit * 45).toFixed(2)}vh), 0)`;
        }
        secCWrapRef.current.style.pointerEvents = op > 0.1 ? 'auto' : 'none';
      }

      // 6. Dashboard rise (19.3-22.6): rises from 62% vh below, tilted back 48deg -> 0deg
      if (dashWrapRef.current && dashCardRef.current) {
        const p = state.ui.dashboardProgress;
        const op = smoothstep(0.0, 0.22, p);
        const yOffsetVh = (1 - p) * 62;
        const tiltDeg = (1 - p) * 48;

        dashWrapRef.current.style.opacity = String(op);
        if (isPortrait) {
          dashWrapRef.current.style.transform = `translate3d(-50%, ${yOffsetVh.toFixed(2)}vh, 0)`;
        } else {
          dashWrapRef.current.style.transform = `translate3d(-50%, calc(-50% + ${yOffsetVh.toFixed(2)}vh), 0)`;
        }
        dashWrapRef.current.style.pointerEvents = p > 0.25 ? 'auto' : 'none';
        dashCardRef.current.style.transform = `rotateX(${tiltDeg.toFixed(2)}deg)`;
      }

      // 7. Subtle scroll cue (only visible at rest on hero)
      if (scrollCueRef.current) {
        scrollCueRef.current.style.opacity = String(state.ui.scrollCueOpacity);
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      reducedMotionQuery.removeEventListener('change', onMotionChange);
      canvas?.removeEventListener('webglcontextlost', onContextLost);
      canvas?.removeEventListener('webglcontextrestored', onContextRestored);
      engine?.destroy();
    };
  }, []);

  return (
    <div className="relative bg-[#0e0904] text-[#f5f4f7]">
      {/* Scroll track driving the 18 story-units */}
      <div id="track" style={{ height: `${trackHeightPx}px` }} aria-hidden="true" />

      {/* Fixed full-screen stage holding canvas and all text/dashboard overlays */}
      <div id="stage" className="fixed inset-0 overflow-hidden bg-[#0e0904]">
        <canvas
          ref={canvasRef}
          className="block h-full w-full"
          aria-hidden="true"
        />

        {/* Fixed Top Navigation (92u tall on desktop) */}
        <header ref={navRef} className="ag-nav" style={{ opacity: 0 }}>
          <button
            type="button"
            onClick={() => scrollToStoryTau(3.2)}
            className="flex items-center gap-[calc(10*var(--u))] cursor-pointer bg-transparent border-0 p-0 text-left whitespace-nowrap shrink-0"
          >
            <AmbrelLogoMark className="h-[calc(22*var(--u))] w-[calc(28*var(--u))] min-h-[18px] min-w-[23px]" />
            <span className="text-[clamp(15px,calc(17*var(--u)),20px)] font-medium tracking-[-0.02em] text-[#f5f4f7] whitespace-nowrap">
              Ambrel Grid
            </span>
          </button>

          <nav className="ag-nav-links" aria-label="Primary navigation">
            <button type="button" onClick={() => scrollToStoryTau(3.2)} className="ag-nav-link">
              PRODUCT
            </button>
            <button type="button" onClick={() => scrollToStoryTau(5.2)} className="ag-nav-link">
              FEATURES +
            </button>
            <button type="button" onClick={() => scrollToStoryTau(14.5)} className="ag-nav-link">
              SOLUTIONS
            </button>
            <button type="button" onClick={() => scrollToStoryTau(22.6)} className="ag-nav-link">
              PRICING
            </button>
          </nav>

          <button
            type="button"
            onClick={() => setModalMode('start')}
            className="ag-btn-dark ml-auto"
          >
            GET STARTED
          </button>
        </header>

        {/* Moment 1: Hero */}
        <section ref={heroWrapRef} className="ag-hero" aria-label="Hero">
          <div className="ag-eyebrow">
            <EyebrowRing />
            <span ref={heroEyebrowRef}>GRID INTELLIGENCE</span>
          </div>
          <h1 className="ag-heading ag-hero-h1">
            <span ref={heroLine1Ref} className="block">
              Next-Generation
            </span>
            <span ref={heroLine2Ref} className="block">
              Energy Networks
            </span>
          </h1>
          <p ref={heroParaRef} className="ag-para ag-hero-para" style={{ opacity: 0 }}>
            A resilient platform for storage, routing and load balancing in real time. Plan,
            monitor and scale clean power without limits.
          </p>
          <div className="ag-hero-actions">
            <button
              ref={heroStartBtnRef}
              type="button"
              onClick={() => setModalMode('start')}
              className="ag-btn-white"
              style={{ clipPath: 'inset(0 100% 0 0 round 999px)' }}
            >
              <span>GET STARTED</span>
              <span className="ag-btn-white-disc" aria-hidden="true">
                <Plus className="h-3.5 w-3.5 stroke-[2.4]" />
              </span>
            </button>
            <button
              ref={heroDemoBtnRef}
              type="button"
              onClick={() => setModalMode('demo')}
              className="ag-btn-dark"
              style={{ opacity: 0 }}
            >
              REQUEST DEMO
            </button>
          </div>
        </section>

        {/* Moment 2: Section B (About the Platform) */}
        <section
          ref={secBWrapRef}
          className="ag-section-b"
          style={{ opacity: 0, pointerEvents: 'none' }}
          aria-label="About the platform"
        >
          <div className="ag-eyebrow">
            <EyebrowRing />
            <span ref={secBEyebrowRef} />
          </div>
          <h2 className="ag-heading ag-section-b-h2">
            <span ref={secBLine1Ref} className="block" />
            <span ref={secBLine2Ref} className="block" />
          </h2>
          <p ref={secBParaRef} className="ag-para ag-section-b-para" style={{ opacity: 0 }}>
            We unify generation, storage and demand into a single solution — so you can focus on
            growth, not maintaining the grid.
          </p>
        </section>

        {/* Moment 3: Section C (The Solution) */}
        <section
          ref={secCWrapRef}
          className="ag-section-c"
          style={{ opacity: 0, pointerEvents: 'none' }}
          aria-label="The solution"
        >
          <div className="ag-eyebrow">
            <EyebrowRing />
            <span ref={secCEyebrowRef} />
          </div>
          <h2 className="ag-heading ag-section-c-h2">
            <span ref={secCLine1Ref} className="block" />
            <span ref={secCLine2Ref} className="block" />
          </h2>
        </section>

        {/* Moment 4: Interactive Product Dashboard rising out of the Radial Iris */}
        <section
          ref={dashWrapRef}
          className="ag-dash-wrap"
          style={{ opacity: 0, pointerEvents: 'none' }}
          aria-label="Ambrel Grid Dashboard"
        >
          <DashboardCard cardRef={dashCardRef} />
        </section>

        {/* Subtle scroll cue at bottom-left on initial load */}
        <div
          ref={scrollCueRef}
          className="pointer-events-none fixed bottom-7 left-[calc(71*var(--u))] max-[820px]:left-[22px] z-20 flex items-center gap-3"
          style={{ opacity: 0 }}
          aria-hidden="true"
        >
          <span className="h-7 w-[1px] bg-gradient-to-b from-[#e7bd64] to-transparent" />
          <span className="text-[10px] font-medium uppercase tracking-[0.24em] text-[#f5f4f7]/50">
            Scroll to explore
          </span>
        </div>
      </div>

      {/* Interactive Get Started / Request Demo Modal */}
      <ActionModal mode={modalMode} onClose={() => setModalMode(null)} />
    </div>
  );
}
