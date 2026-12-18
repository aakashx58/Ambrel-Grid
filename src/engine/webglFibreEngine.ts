import {
  BLUR9_FS,
  BOKEH_FS,
  BOKEH_VS,
  COMPOSITE_FS,
  DOWNSAMPLE_FS,
  FAN_STRAND_VS,
  FULLSCREEN_VS,
  IRIS_VS,
  LINE_STEM_VS,
  MODE1_VS,
  NODE_GLOW_FS,
  NODE_GLOW_VS,
  STRAND_FS,
  WALL_BEADS_FS,
  WALL_BEADS_VS,
} from './shaders';
import type { StoryState } from './tracks';

// Deterministic PRNG (Mulberry32) so fibre distributions are rich, repeatable, and artifact-free
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 16-point looping 3D path: enters low left, loops up, curls down and exits right
const TUBE_PATH_POINTS = new Float32Array([
  -4.1, -2.05, -0.65,
  -3.25, -1.65, -0.35,
  -2.25, -1.10, -0.05,
  -1.15, -0.30,  0.22,
  -0.30,  0.65,  0.38,
   0.25,  1.25,  0.24,
   0.18,  1.42, -0.18,
  -0.42,  1.15, -0.46,
  -0.96,  0.52, -0.34,
  -0.95, -0.25,  0.02,
  -0.38, -0.82,  0.36,
   0.48, -0.92,  0.42,
   1.38, -0.65,  0.24,
   2.28, -0.28,  0.02,
   3.15, -0.15, -0.20,
   4.10, -0.35, -0.45,
]);

interface FboTarget {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  width: number;
  height: number;
}

interface CompiledProgram {
  program: WebGLProgram;
  uniforms: Record<string, WebGLUniformLocation | null>;
}

const HERO_STRANDS = 300;
const BRUSH_STRANDS = 460;
const BEAM_STRANDS = 250;
const IRIS_STRANDS = 720;
const WALL_BEADS = 300;
const BOKEH_COUNT = 30;
const STRAND_SEGS = 96;
const IRIS_SEGS = 24;

export class WebGLFibreEngine {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private useFloat: boolean;

  private width = 1;
  private height = 1;
  private dpr = 1;

  // Programs
  private progFan: CompiledProgram;
  private progBeads: CompiledProgram;
  private progBokeh: CompiledProgram;
  private progNode: CompiledProgram;
  private progLine: CompiledProgram;
  private progMode1: CompiledProgram;
  private progIris: CompiledProgram;
  private progDownsample: CompiledProgram;
  private progBlur: CompiledProgram;
  private progComposite: CompiledProgram;

  // VAOs
  private vaoHeroFan: WebGLVertexArrayObject;
  private vaoHeroBeads: WebGLVertexArrayObject;
  private vaoBrushFan: WebGLVertexArrayObject;
  private vaoBrushBeads: WebGLVertexArrayObject;
  private vaoMode1: WebGLVertexArrayObject;
  private vaoIris: WebGLVertexArrayObject;
  private vaoBokeh: WebGLVertexArrayObject;
  private vaoQuad: WebGLVertexArrayObject;
  private vaoLine: WebGLVertexArrayObject;
  private vaoEmpty: WebGLVertexArrayObject;

  // Buffers to clean up on destroy
  private buffers: WebGLBuffer[] = [];

  // FBOs
  private fboScene: FboTarget | null = null;
  private fboQ1: FboTarget | null = null;
  private fboQ2: FboTarget | null = null;
  private fboE1: FboTarget | null = null;
  private fboE2: FboTarget | null = null;

  private disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      throw new Error('WebGL2 unavailable');
    }
    this.gl = gl;

    // RGBA16F when EXT_color_buffer_float is available, else RGBA8
    const extFloat = gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('OES_texture_float_linear');
    this.useFloat = Boolean(extFloat);

    // Compile all shaders
    this.progFan = this.createProgram(FAN_STRAND_VS, STRAND_FS);
    this.progBeads = this.createProgram(WALL_BEADS_VS, WALL_BEADS_FS);
    this.progBokeh = this.createProgram(BOKEH_VS, BOKEH_FS);
    this.progNode = this.createProgram(NODE_GLOW_VS, NODE_GLOW_FS);
    this.progLine = this.createProgram(LINE_STEM_VS, STRAND_FS);
    this.progMode1 = this.createProgram(MODE1_VS, STRAND_FS);
    this.progIris = this.createProgram(IRIS_VS, STRAND_FS);
    this.progDownsample = this.createProgram(FULLSCREEN_VS, DOWNSAMPLE_FS);
    this.progBlur = this.createProgram(FULLSCREEN_VS, BLUR9_FS);
    this.progComposite = this.createProgram(FULLSCREEN_VS, COMPOSITE_FS);

    // Shared strip geometry (96 segments = 97*2 = 194 vertices)
    const strip96Buf = this.createStripBuffer(STRAND_SEGS);
    const strip24Buf = this.createStripBuffer(IRIS_SEGS);
    const quadBuf = this.createQuadBuffer();

    // Generate Hero Fan seeds (300 strands: outer-band weighted, 55% snapped to 7 loose layers)
    const heroSeeds = this.generateHeroSeeds(HERO_STRANDS, 104729);
    const heroSeed1Buf = this.createArrayBuffer(heroSeeds.s1);
    const heroSeed2Buf = this.createArrayBuffer(heroSeeds.s2);
    const heroBeadBuf = this.createArrayBuffer(this.generateBeadData(WALL_BEADS, 77113));

    this.vaoHeroFan = this.createInstancedStrandVAO(strip96Buf, heroSeed1Buf, heroSeed2Buf);
    this.vaoHeroBeads = this.createInstancedBeadVAO(quadBuf, heroSeed1Buf, heroSeed2Buf, heroBeadBuf);

    // Generate Brush seeds (460 strands: half above, half below stem)
    const brushSeeds = this.generateBrushSeeds(BRUSH_STRANDS, 224737);
    const brushSeed1Buf = this.createArrayBuffer(brushSeeds.s1);
    const brushSeed2Buf = this.createArrayBuffer(brushSeeds.s2);
    const brushBeadBuf = this.createArrayBuffer(this.generateBeadData(WALL_BEADS, 99123));

    this.vaoBrushFan = this.createInstancedStrandVAO(strip96Buf, brushSeed1Buf, brushSeed2Buf);
    this.vaoBrushBeads = this.createInstancedBeadVAO(quadBuf, brushSeed1Buf, brushSeed2Buf, brushBeadBuf);

    // Generate Mode 1 seeds (250 strands)
    const mode1Seeds = this.generateMode1Seeds(BEAM_STRANDS, 350377);
    const mode1Seed1Buf = this.createArrayBuffer(mode1Seeds.s1);
    const mode1Seed2Buf = this.createArrayBuffer(mode1Seeds.s2);
    this.vaoMode1 = this.createInstancedStrandVAO(strip96Buf, mode1Seed1Buf, mode1Seed2Buf);

    // Generate Radial Iris seeds (720 strands)
    const irisSeeds = this.generateIrisSeeds(IRIS_STRANDS, 611953);
    const irisSeed1Buf = this.createArrayBuffer(irisSeeds.s1);
    const irisSeed2Buf = this.createArrayBuffer(irisSeeds.s2);
    this.vaoIris = this.createInstancedStrandVAO(strip24Buf, irisSeed1Buf, irisSeed2Buf);

    // Bokeh discs (30)
    const bokehBuf = this.createArrayBuffer(this.generateBokehData(BOKEH_COUNT, 41923));
    this.vaoBokeh = this.createBokehVAO(quadBuf, bokehBuf);

    // Single quad VAO (node glow) & single strip VAO (incoming stem line) & empty VAO (fullscreen pass)
    this.vaoQuad = this.createSimpleQuadVAO(quadBuf);
    this.vaoLine = this.createSimpleStripVAO(strip24Buf);
    this.vaoEmpty = gl.createVertexArray()!;

    // Upload static Catmull-Rom 16-point tube path once
    gl.useProgram(this.progMode1.program);
    const locPts =
      this.getU(this.progMode1, 'uTubePts') ?? this.getU(this.progMode1, 'uTubePts[0]');
    if (locPts) gl.uniform3fv(locPts, TUBE_PATH_POINTS);

    this.resize(window.innerWidth, window.innerHeight);
  }

  private createProgram(vsSource: string, fsSource: string): CompiledProgram {
    const gl = this.gl;
    const vs = this.compileShader(gl.VERTEX_SHADER, vsSource);
    const fs = this.compileShader(gl.FRAGMENT_SHADER, fsSource);
    const program = gl.createProgram()!;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const info = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(`Program link failed: ${info}`);
    }
    return { program, uniforms: {} };
  }

  private compileShader(type: number, source: string): WebGLShader {
    const gl = this.gl;
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, source);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const info = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error(`Shader compile failed: ${info}`);
    }
    return sh;
  }

  private getU(prog: CompiledProgram, name: string): WebGLUniformLocation | null {
    if (!(name in prog.uniforms)) {
      prog.uniforms[name] = this.gl.getUniformLocation(prog.program, name);
    }
    return prog.uniforms[name];
  }

  private createArrayBuffer(data: Float32Array): WebGLBuffer {
    const gl = this.gl;
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    this.buffers.push(buf);
    return buf;
  }

  private createStripBuffer(segs: number): WebGLBuffer {
    const verts = new Float32Array((segs + 1) * 2 * 2);
    let o = 0;
    for (let i = 0; i <= segs; i++) {
      const f = i / segs;
      verts[o++] = f;
      verts[o++] = -1;
      verts[o++] = f;
      verts[o++] = 1;
    }
    return this.createArrayBuffer(verts);
  }

  private createQuadBuffer(): WebGLBuffer {
    return this.createArrayBuffer(
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])
    );
  }

  private createInstancedStrandVAO(
    stripBuf: WebGLBuffer,
    s1Buf: WebGLBuffer,
    s2Buf: WebGLBuffer
  ): WebGLVertexArrayObject {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);

    gl.bindBuffer(gl.ARRAY_BUFFER, stripBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, s1Buf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(1, 1);

    gl.bindBuffer(gl.ARRAY_BUFFER, s2Buf);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(2, 1);

    gl.bindVertexArray(null);
    return vao;
  }

  private createInstancedBeadVAO(
    quadBuf: WebGLBuffer,
    s1Buf: WebGLBuffer,
    s2Buf: WebGLBuffer,
    beadBuf: WebGLBuffer
  ): WebGLVertexArrayObject {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);

    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, s1Buf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(1, 1);

    gl.bindBuffer(gl.ARRAY_BUFFER, s2Buf);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(2, 1);

    gl.bindBuffer(gl.ARRAY_BUFFER, beadBuf);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(3, 1);

    gl.bindVertexArray(null);
    return vao;
  }

  private createBokehVAO(quadBuf: WebGLBuffer, bokehBuf: WebGLBuffer): WebGLVertexArrayObject {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);

    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, bokehBuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(1, 1);

    gl.bindVertexArray(null);
    return vao;
  }

  private createSimpleQuadVAO(quadBuf: WebGLBuffer): WebGLVertexArrayObject {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    return vao;
  }

  private createSimpleStripVAO(stripBuf: WebGLBuffer): WebGLVertexArrayObject {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, stripBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    return vao;
  }

  private generateHeroSeeds(count: number, seed: number) {
    const rand = mulberry32(seed);
    const s1 = new Float32Array(count * 4);
    const s2 = new Float32Array(count * 4);

    for (let i = 0; i < count; i++) {
      // Put more strands at the outer bands; 55% snapped to 7 loose layers
      const u = rand() * 2 - 1;
      let angleNorm = Math.sign(u) * Math.pow(Math.abs(u), 0.72);
      if (rand() < 0.55) {
        const layerIdx = Math.floor(rand() * 7);
        const layerVal = (layerIdx / 6) * 2 - 1;
        angleNorm = Math.max(-1.05, Math.min(1.05, layerVal + (rand() - 0.5) * 0.14));
      }

      s1[i * 4 + 0] = angleNorm;
      s1[i * 4 + 1] = rand();
      s1[i * 4 + 2] = rand();
      s1[i * 4 + 3] = rand();

      s2[i * 4 + 0] = rand();
      s2[i * 4 + 1] = rand();
      s2[i * 4 + 2] = rand();
      s2[i * 4 + 3] = rand();
    }
    return { s1, s2 };
  }

  private generateBrushSeeds(count: number, seed: number) {
    const rand = mulberry32(seed);
    const s1 = new Float32Array(count * 4);
    const s2 = new Float32Array(count * 4);

    for (let i = 0; i < count; i++) {
      // Half above and half below stem
      const sign = i % 2 === 0 ? 1 : -1;
      const mag = Math.pow(rand(), 0.78);
      const angleNorm = sign * (0.08 + mag * 0.96);

      s1[i * 4 + 0] = angleNorm;
      s1[i * 4 + 1] = rand();
      s1[i * 4 + 2] = rand();
      s1[i * 4 + 3] = rand();

      s2[i * 4 + 0] = rand();
      s2[i * 4 + 1] = rand();
      s2[i * 4 + 2] = rand();
      s2[i * 4 + 3] = rand();
    }
    return { s1, s2 };
  }

  private generateMode1Seeds(count: number, seed: number) {
    const rand = mulberry32(seed);
    const s1 = new Float32Array(count * 4);
    const s2 = new Float32Array(count * 4);

    for (let i = 0; i < count; i++) {
      s1[i * 4 + 0] = (i + rand() * 0.65) / count; // evenly distributed around circle
      s1[i * 4 + 1] = rand();
      s1[i * 4 + 2] = rand();
      s1[i * 4 + 3] = rand();

      s2[i * 4 + 0] = rand();
      s2[i * 4 + 1] = rand();
      s2[i * 4 + 2] = rand();
      s2[i * 4 + 3] = rand();
    }
    return { s1, s2 };
  }

  private generateIrisSeeds(count: number, seed: number) {
    const rand = mulberry32(seed);
    const s1 = new Float32Array(count * 4);
    const s2 = new Float32Array(count * 4);

    for (let i = 0; i < count; i++) {
      s1[i * 4 + 0] = (i + (rand() - 0.5) * 0.85) / count;
      s1[i * 4 + 1] = rand();
      s1[i * 4 + 2] = rand();
      s1[i * 4 + 3] = rand();

      s2[i * 4 + 0] = rand();
      s2[i * 4 + 1] = rand();
      s2[i * 4 + 2] = rand();
      s2[i * 4 + 3] = rand();
    }
    return { s1, s2 };
  }

  private generateBeadData(count: number, seed: number): Float32Array {
    const rand = mulberry32(seed);
    const out = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      out[i * 4 + 0] = rand(); // <0.62 wall bead
      out[i * 4 + 1] = rand(); // size rand
      out[i * 4 + 2] = rand(); // bright rand
      out[i * 4 + 3] = rand(); // jitter & >0.93 big soft bokeh disc
    }
    return out;
  }

  private generateBokehData(count: number, seed: number): Float32Array {
    const rand = mulberry32(seed);
    const out = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      out[i * 4 + 0] = rand();
      out[i * 4 + 1] = 0.08 + rand() * 0.84;
      out[i * 4 + 2] = rand();
      out[i * 4 + 3] = rand();
    }
    return out;
  }

  private createFbo(w: number, h: number): FboTarget {
    const gl = this.gl;
    const width = Math.max(1, Math.floor(w));
    const height = Math.max(1, Math.floor(h));
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    if (this.useFloat) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }

    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, tex, width, height };
  }

  private destroyFbo(target: FboTarget | null) {
    if (!target) return;
    this.gl.deleteFramebuffer(target.fbo);
    this.gl.deleteTexture(target.tex);
  }

  public resize(cssWidth: number, cssHeight: number) {
    if (this.disposed) return;
    // DPR capped at 1.6 per spec
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    this.width = Math.max(2, Math.floor(cssWidth * this.dpr));
    this.height = Math.max(2, Math.floor(cssHeight * this.dpr));

    this.canvas.width = this.width;
    this.canvas.height = this.height;

    this.destroyFbo(this.fboScene);
    this.destroyFbo(this.fboQ1);
    this.destroyFbo(this.fboQ2);
    this.destroyFbo(this.fboE1);
    this.destroyFbo(this.fboE2);

    this.fboScene = this.createFbo(this.width, this.height);
    const qw = Math.max(2, Math.floor(this.width / 4));
    const qh = Math.max(2, Math.floor(this.height / 4));
    this.fboQ1 = this.createFbo(qw, qh);
    this.fboQ2 = this.createFbo(qw, qh);

    const ew = Math.max(2, Math.floor(this.width / 8));
    const eh = Math.max(2, Math.floor(this.height / 8));
    this.fboE1 = this.createFbo(ew, eh);
    this.fboE2 = this.createFbo(ew, eh);
  }

  public render(state: StoryState) {
    if (this.disposed || !this.fboScene || !this.fboQ1 || !this.fboQ2 || !this.fboE1 || !this.fboE2) {
      return;
    }

    const gl = this.gl;
    const aspect = this.width / Math.max(1, this.height);
    const narrowScale = this.width / this.dpr <= 820 ? 0.78 : 1.0;

    // 1. Render additive linear HDR fibres into full-res scene FBO
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboScene.fbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);

    // 1a. Background bokeh discs
    if (state.bokehAlpha > 0.002) {
      const p = this.progBokeh;
      gl.useProgram(p.program);
      gl.uniform1f(this.getU(p, 'uAspect'), aspect);
      gl.uniform2f(this.getU(p, 'uRes'), this.width, this.height);
      gl.uniform1f(this.getU(p, 'uDpr'), this.dpr);
      gl.uniform1f(this.getU(p, 'uTime'), state.time);
      gl.uniform1f(this.getU(p, 'uAlpha'), state.bokehAlpha);
      gl.uniform1f(this.getU(p, 'uParallax'), state.bokehParallax);
      gl.bindVertexArray(this.vaoBokeh);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, BOKEH_COUNT);
    }

    // 1b. Hero Fan (300 strands)
    if (state.hero.alpha > 0.002 && state.hero.reveal > 0.001) {
      const p = this.progFan;
      gl.useProgram(p.program);
      gl.uniform1f(this.getU(p, 'uAspect'), aspect);
      gl.uniform2f(this.getU(p, 'uRes'), this.width, this.height);
      gl.uniform1f(this.getU(p, 'uDpr'), this.dpr);
      gl.uniform1f(this.getU(p, 'uTime'), state.time);
      gl.uniform1f(this.getU(p, 'uCamDolly'), state.camDolly);
      gl.uniform1f(this.getU(p, 'uCamYaw'), state.camYaw);
      gl.uniform2f(this.getU(p, 'uOrigin'), state.hero.originX, state.hero.originY);
      gl.uniform1f(this.getU(p, 'uLength'), state.hero.length);
      gl.uniform1f(this.getU(p, 'uSpread'), state.hero.spread);
      gl.uniform1f(this.getU(p, 'uReveal'), state.hero.reveal);
      gl.uniform1f(this.getU(p, 'uDensity'), state.hero.density);
      gl.uniform1f(this.getU(p, 'uAlpha'), state.hero.alpha);
      gl.uniform1f(this.getU(p, 'uWaveAmp'), state.hero.waveAmp);
      gl.uniform1f(this.getU(p, 'uCurl'), state.hero.curl);
      gl.uniform1f(this.getU(p, 'uDroop'), 0.08);
      gl.uniform1f(this.getU(p, 'uHasStem'), 0.0);
      gl.uniform1f(this.getU(p, 'uTrumpet'), 0.35);
      gl.uniform1f(this.getU(p, 'uWidth'), 2.15);
      gl.uniform1f(this.getU(p, 'uFocus'), state.hero.focus);
      gl.uniform1f(this.getU(p, 'uDof'), 1.8);
      gl.uniform1f(this.getU(p, 'uWallX'), state.hero.wallX);
      gl.uniform1f(this.getU(p, 'uWallStrength'), state.hero.wallStrength);

      gl.bindVertexArray(this.vaoHeroFan);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (STRAND_SEGS + 1) * 2, HERO_STRANDS);
    }

    // 1c. Hero Particle Wall Beads (W1, 300 beads walking hero strands)
    if (state.hero.wallBeadGlow > 0.002 && state.hero.alpha > 0.01) {
      const p = this.progBeads;
      gl.useProgram(p.program);
      gl.uniform1f(this.getU(p, 'uAspect'), aspect);
      gl.uniform2f(this.getU(p, 'uRes'), this.width, this.height);
      gl.uniform1f(this.getU(p, 'uDpr'), this.dpr);
      gl.uniform1f(this.getU(p, 'uTime'), state.time);
      gl.uniform1f(this.getU(p, 'uCamDolly'), state.camDolly);
      gl.uniform1f(this.getU(p, 'uCamYaw'), state.camYaw);
      gl.uniform2f(this.getU(p, 'uOrigin'), state.hero.originX, state.hero.originY);
      gl.uniform1f(this.getU(p, 'uLength'), state.hero.length);
      gl.uniform1f(this.getU(p, 'uSpread'), state.hero.spread);
      gl.uniform1f(this.getU(p, 'uReveal'), state.hero.reveal);
      gl.uniform1f(this.getU(p, 'uDensity'), state.hero.density);
      gl.uniform1f(this.getU(p, 'uWaveAmp'), state.hero.waveAmp);
      gl.uniform1f(this.getU(p, 'uCurl'), state.hero.curl);
      gl.uniform1f(this.getU(p, 'uDroop'), 0.08);
      gl.uniform1f(this.getU(p, 'uHasStem'), 0.0);
      gl.uniform1f(this.getU(p, 'uTrumpet'), 0.35);
      gl.uniform1f(this.getU(p, 'uWallX'), state.hero.wallX);
      gl.uniform1f(this.getU(p, 'uBeadGlow'), state.hero.wallBeadGlow * state.hero.alpha);
      gl.uniform1f(this.getU(p, 'uNarrowScale'), narrowScale);

      gl.bindVertexArray(this.vaoHeroBeads);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, WALL_BEADS);
    }

    // 1d. Beat 2 Incoming Bright Line & Node Glow
    if (state.line.alpha > 0.002 && state.line.grow > 0.002) {
      const p = this.progLine;
      gl.useProgram(p.program);
      gl.uniform1f(this.getU(p, 'uAspect'), aspect);
      gl.uniform2f(this.getU(p, 'uRes'), this.width, this.height);
      gl.uniform1f(this.getU(p, 'uDpr'), this.dpr);
      gl.uniform1f(this.getU(p, 'uCamDolly'), state.camDolly);
      gl.uniform1f(this.getU(p, 'uCamYaw'), state.camYaw);
      gl.uniform2f(this.getU(p, 'uNodeScreen'), state.line.nodeX, state.line.nodeY);
      gl.uniform1f(this.getU(p, 'uGrow'), state.line.grow);
      gl.uniform1f(this.getU(p, 'uAlpha'), state.line.alpha);
      gl.bindVertexArray(this.vaoLine);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, (IRIS_SEGS + 1) * 2);
    }

    if (state.line.nodeGlow > 0.002) {
      const p = this.progNode;
      gl.useProgram(p.program);
      gl.uniform1f(this.getU(p, 'uAspect'), aspect);
      gl.uniform2f(this.getU(p, 'uRes'), this.width, this.height);
      gl.uniform1f(this.getU(p, 'uDpr'), this.dpr);
      gl.uniform1f(this.getU(p, 'uCamDolly'), state.camDolly);
      gl.uniform1f(this.getU(p, 'uCamYaw'), state.camYaw);
      gl.uniform2f(this.getU(p, 'uNodeScreen'), state.line.nodeX, state.line.nodeY);
      gl.uniform1f(this.getU(p, 'uGlowAlpha'), state.line.nodeGlow);
      gl.uniform1f(this.getU(p, 'uRadiusPx'), 44.0 * narrowScale);
      gl.bindVertexArray(this.vaoQuad);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // 1e. Node Brush (460 strands)
    if (state.brush.alpha > 0.002 && state.brush.reveal > 0.001) {
      const p = this.progFan;
      gl.useProgram(p.program);
      gl.uniform1f(this.getU(p, 'uAspect'), aspect);
      gl.uniform2f(this.getU(p, 'uRes'), this.width, this.height);
      gl.uniform1f(this.getU(p, 'uDpr'), this.dpr);
      gl.uniform1f(this.getU(p, 'uTime'), state.time);
      gl.uniform1f(this.getU(p, 'uCamDolly'), state.camDolly);
      gl.uniform1f(this.getU(p, 'uCamYaw'), state.camYaw);
      gl.uniform2f(this.getU(p, 'uOrigin'), state.brush.nodeX, state.brush.nodeY);
      gl.uniform1f(this.getU(p, 'uLength'), state.brush.length);
      gl.uniform1f(this.getU(p, 'uSpread'), state.brush.spread);
      gl.uniform1f(this.getU(p, 'uReveal'), state.brush.reveal);
      gl.uniform1f(this.getU(p, 'uDensity'), 1.0);
      gl.uniform1f(this.getU(p, 'uAlpha'), state.brush.alpha);
      gl.uniform1f(this.getU(p, 'uWaveAmp'), 0.14);
      gl.uniform1f(this.getU(p, 'uCurl'), 0.22);
      gl.uniform1f(this.getU(p, 'uDroop'), state.brush.droop);
      gl.uniform1f(this.getU(p, 'uHasStem'), 1.0);
      gl.uniform1f(this.getU(p, 'uTrumpet'), 0.92);
      gl.uniform1f(this.getU(p, 'uWidth'), state.brush.width);
      gl.uniform1f(this.getU(p, 'uFocus'), state.brush.focus);
      gl.uniform1f(this.getU(p, 'uDof'), 1.75);
      gl.uniform1f(this.getU(p, 'uWallX'), state.brush.w2X);
      gl.uniform1f(this.getU(p, 'uWallStrength'), state.brush.w2Strength);

      gl.bindVertexArray(this.vaoBrushFan);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (STRAND_SEGS + 1) * 2, BRUSH_STRANDS);
    }

    // 1f. Second Wall Beads (W2, 300 beads walking brush strands)
    if (state.brush.w2BeadGlow > 0.002 && state.brush.alpha > 0.01) {
      const p = this.progBeads;
      gl.useProgram(p.program);
      gl.uniform1f(this.getU(p, 'uAspect'), aspect);
      gl.uniform2f(this.getU(p, 'uRes'), this.width, this.height);
      gl.uniform1f(this.getU(p, 'uDpr'), this.dpr);
      gl.uniform1f(this.getU(p, 'uTime'), state.time);
      gl.uniform1f(this.getU(p, 'uCamDolly'), state.camDolly);
      gl.uniform1f(this.getU(p, 'uCamYaw'), state.camYaw);
      gl.uniform2f(this.getU(p, 'uOrigin'), state.brush.nodeX, state.brush.nodeY);
      gl.uniform1f(this.getU(p, 'uLength'), state.brush.length);
      gl.uniform1f(this.getU(p, 'uSpread'), state.brush.spread);
      gl.uniform1f(this.getU(p, 'uReveal'), state.brush.reveal);
      gl.uniform1f(this.getU(p, 'uDensity'), 1.0);
      gl.uniform1f(this.getU(p, 'uWaveAmp'), 0.14);
      gl.uniform1f(this.getU(p, 'uCurl'), 0.22);
      gl.uniform1f(this.getU(p, 'uDroop'), state.brush.droop);
      gl.uniform1f(this.getU(p, 'uHasStem'), 1.0);
      gl.uniform1f(this.getU(p, 'uTrumpet'), 0.92);
      gl.uniform1f(this.getU(p, 'uWallX'), state.brush.w2X);
      gl.uniform1f(this.getU(p, 'uBeadGlow'), state.brush.w2BeadGlow * state.brush.alpha);
      gl.uniform1f(this.getU(p, 'uNarrowScale'), narrowScale);

      gl.bindVertexArray(this.vaoBrushBeads);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, WALL_BEADS);
    }

    // 1g. Mode 1: Beam → Horn → Hourglass → Collapsed Braid → Flying Satin Tube (250 strands)
    if (state.beam.alpha > 0.002 && state.beam.reveal > 0.001) {
      const p = this.progMode1;
      gl.useProgram(p.program);
      gl.uniform1f(this.getU(p, 'uAspect'), aspect);
      gl.uniform2f(this.getU(p, 'uRes'), this.width, this.height);
      gl.uniform1f(this.getU(p, 'uDpr'), this.dpr);
      gl.uniform1f(this.getU(p, 'uTime'), state.time);
      gl.uniform1f(this.getU(p, 'uCamDolly'), state.camDolly);
      gl.uniform1f(this.getU(p, 'uCamYaw'), state.camYaw);
      gl.uniform1f(this.getU(p, 'uAlpha'), state.beam.alpha);
      gl.uniform1f(this.getU(p, 'uReveal'), state.beam.reveal);
      gl.uniform1f(this.getU(p, 'uAnchorX'), state.beam.anchorX);
      gl.uniform1f(this.getU(p, 'uHornMorph'), state.beam.hornMorph);
      gl.uniform1f(this.getU(p, 'uHornRadius'), state.beam.hornRadius);
      gl.uniform1f(this.getU(p, 'uRoll'), state.beam.roll);
      gl.uniform1f(this.getU(p, 'uFocus'), state.beam.focus);
      gl.uniform1f(this.getU(p, 'uWidth'), state.beam.width);
      gl.uniform1f(this.getU(p, 'uHourglassMorph'), state.beam.hourglassMorph);
      gl.uniform1f(this.getU(p, 'uRingRadius'), state.beam.hourglassRingRadius);
      gl.uniform1f(this.getU(p, 'uTwist'), state.beam.hourglassTwist);
      gl.uniform1f(this.getU(p, 'uTubeMorph'), state.beam.tubeMorph);
      gl.uniform1f(this.getU(p, 'uTubeBundleR'), state.beam.tubeBundleRadius);
      gl.uniform1f(this.getU(p, 'uTubeScale'), state.beam.tubeScale);
      gl.uniform1f(this.getU(p, 'uTubePushZ'), state.beam.tubePushZ);
      gl.uniform1f(this.getU(p, 'uTubeDriftX'), state.beam.tubeDriftX);
      gl.uniform1f(this.getU(p, 'uTubeTiltX'), state.beam.tubeTiltX);
      gl.uniform1f(this.getU(p, 'uPortraitScale'), state.isPortrait ? 0.66 : 1.0);
      gl.uniform1f(this.getU(p, 'uPortraitYOff'), state.isPortrait ? 0.38 : 0.0);

      gl.bindVertexArray(this.vaoMode1);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (STRAND_SEGS + 1) * 2, BEAM_STRANDS);
    }

    // 1h. Beat 11: Radial Iris (720 short radial fibres + central hot glow)
    if (state.iris.alpha > 0.002) {
      const p = this.progIris;
      gl.useProgram(p.program);
      gl.uniform1f(this.getU(p, 'uAspect'), aspect);
      gl.uniform2f(this.getU(p, 'uRes'), this.width, this.height);
      gl.uniform1f(this.getU(p, 'uDpr'), this.dpr);
      gl.uniform1f(this.getU(p, 'uTime'), state.time);
      gl.uniform1f(this.getU(p, 'uAlpha'), state.iris.alpha);
      gl.uniform1f(this.getU(p, 'uInnerR'), state.iris.innerR);
      gl.uniform1f(this.getU(p, 'uOuterR'), state.iris.outerR);
      gl.uniform1f(this.getU(p, 'uTiltX'), state.iris.tiltX);
      gl.uniform1f(this.getU(p, 'uCenterY'), state.iris.centerY);
      gl.uniform1f(this.getU(p, 'uScale'), state.isPortrait ? 0.72 : 1.0);

      gl.bindVertexArray(this.vaoIris);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (IRIS_SEGS + 1) * 2, IRIS_STRANDS);

      // Soft hot centre glow inside iris
      const pn = this.progNode;
      gl.useProgram(pn.program);
      gl.uniform1f(this.getU(pn, 'uAspect'), aspect);
      gl.uniform2f(this.getU(pn, 'uRes'), this.width, this.height);
      gl.uniform1f(this.getU(pn, 'uDpr'), this.dpr);
      gl.uniform1f(this.getU(pn, 'uCamDolly'), 0.0);
      gl.uniform1f(this.getU(pn, 'uCamYaw'), 0.0);
      gl.uniform2f(this.getU(pn, 'uNodeScreen'), 0.5, state.iris.centerY);
      gl.uniform1f(this.getU(pn, 'uGlowAlpha'), state.iris.alpha * 0.78);
      gl.uniform1f(this.getU(pn, 'uRadiusPx'), (40.0 + state.iris.innerR * 240.0) * narrowScale);
      gl.bindVertexArray(this.vaoQuad);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // 2. Two-level separable 9-tap Gaussian bloom (1/4 res and 1/8 res, 2 passes each)
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.vaoEmpty);

    // Downsample Scene -> Q1 (1/4)
    this.runDownsample(this.fboScene, this.fboQ1);
    // 2 H+V passes at 1/4 res
    this.runBlurPass(this.fboQ1, this.fboQ2, true);
    this.runBlurPass(this.fboQ2, this.fboQ1, false);
    this.runBlurPass(this.fboQ1, this.fboQ2, true);
    this.runBlurPass(this.fboQ2, this.fboQ1, false);

    // Downsample Q1 -> E1 (1/8)
    this.runDownsample(this.fboQ1, this.fboE1);
    // 2 H+V passes at 1/8 res
    this.runBlurPass(this.fboE1, this.fboE2, true);
    this.runBlurPass(this.fboE2, this.fboE1, false);
    this.runBlurPass(this.fboE1, this.fboE2, true);
    this.runBlurPass(this.fboE2, this.fboE1, false);

    // 3. Final composite & tonemap to screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    const pc = this.progComposite;
    gl.useProgram(pc.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.fboScene.tex);
    gl.uniform1i(this.getU(pc, 'uSharp'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.fboQ1.tex);
    gl.uniform1i(this.getU(pc, 'uBlurQ'), 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.fboE1.tex);
    gl.uniform1i(this.getU(pc, 'uBlurE'), 2);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }

  private runDownsample(src: FboTarget, dst: FboTarget) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
    gl.viewport(0, 0, dst.width, dst.height);
    gl.useProgram(this.progDownsample.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, src.tex);
    gl.uniform1i(this.getU(this.progDownsample, 'uTex'), 0);
    gl.uniform2f(this.getU(this.progDownsample, 'uTexel'), 1 / src.width, 1 / src.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private runBlurPass(src: FboTarget, dst: FboTarget, horizontal: boolean) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
    gl.viewport(0, 0, dst.width, dst.height);
    gl.useProgram(this.progBlur.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, src.tex);
    gl.uniform1i(this.getU(this.progBlur, 'uTex'), 0);
    gl.uniform2f(
      this.getU(this.progBlur, 'uDir'),
      horizontal ? 1 / src.width : 0,
      horizontal ? 0 : 1 / src.height
    );
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  public destroy() {
    if (this.disposed) return;
    this.disposed = true;
    const gl = this.gl;
    this.destroyFbo(this.fboScene);
    this.destroyFbo(this.fboQ1);
    this.destroyFbo(this.fboQ2);
    this.destroyFbo(this.fboE1);
    this.destroyFbo(this.fboE2);
    for (const buf of this.buffers) gl.deleteBuffer(buf);
    gl.deleteVertexArray(this.vaoHeroFan);
    gl.deleteVertexArray(this.vaoHeroBeads);
    gl.deleteVertexArray(this.vaoBrushFan);
    gl.deleteVertexArray(this.vaoBrushBeads);
    gl.deleteVertexArray(this.vaoMode1);
    gl.deleteVertexArray(this.vaoIris);
    gl.deleteVertexArray(this.vaoBokeh);
    gl.deleteVertexArray(this.vaoQuad);
    gl.deleteVertexArray(this.vaoLine);
    gl.deleteVertexArray(this.vaoEmpty);
  }
}
