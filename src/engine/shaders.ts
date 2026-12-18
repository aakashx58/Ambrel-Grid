// GLSL ES 3.00 shaders for Ambrel Grid Energy Fibres WebGL2 engine

const COMMON_GLSL = /* glsl */ `
const float PI = 3.14159265359;
const float TWO_PI = 6.28318530718;
const float FOV_F = 3.7320508; // 1.0 / tan(15 deg)
const float HH = 1.60769515;   // 6.0 * tan(15 deg)

// Palette in linear space (squared sRGB channels)
const vec3 COL_STAGE = vec3(0.003014, 0.001246, 0.000246); // #0e0904
const vec3 COL_HIGH  = vec3(0.9382,   0.8135,   0.5908);   // #f7e6c4
const vec3 COL_GOLD  = vec3(0.8206,   0.5493,   0.1538);   // #e7bd64
const vec3 COL_DEEP  = vec3(0.4187,   0.1861,   0.0448);   // #a56e36

float wx(float sx, float aspect) {
  return (sx - 0.5) * 2.0 * (HH * aspect);
}

float wy(float sy) {
  return (0.5 - sy) * 2.0 * HH;
}

vec3 toViewSpace(vec3 p, float dolly, float yaw) {
  float cy = cos(yaw);
  float sy = sin(yaw);
  vec3 r = vec3(p.x * cy - p.z * sy, p.y, p.x * sy + p.z * cy);
  r.z -= (6.0 - dolly);
  return r;
}

vec4 projectView(vec3 vp, float aspect) {
  float w = max(-vp.z, 0.08);
  vec2 ndc = vec2(vp.x * FOV_F / (aspect * w), vp.y * FOV_F / w);
  return vec4(ndc, w, -vp.z);
}
`;

const FAN_EVAL_GLSL = /* glsl */ `
// Evaluates a fan strand in 20 arc-length steps.
// Supports both Hero Fan (uHasStem == 0) and Node Brush (uHasStem == 1).
vec3 evalFanStrand(
  float tSeg,
  vec4 s1,
  vec4 s2,
  float aspect,
  float time,
  vec2 originScreen,
  float totalLenWorld,
  float spread,
  float waveAmp,
  float curlAmt,
  float droopAmt,
  float hasStem,
  float trumpetFactor,
  float reveal
) {
  float hw = HH * aspect;
  float strandLenMul = mix(0.76, 1.12, s1.w);
  float activeLen = totalLenWorld * strandLenMul * reveal;

  // Stem segment from right edge (x = 1.0) to node (originScreen)
  if (hasStem > 0.5) {
    float stemStartX = wx(1.04, aspect);
    float nodeX = wx(originScreen.x, aspect);
    float nodeY = wy(originScreen.y);
    float stemFrac = 0.18;

    if (tSeg <= stemFrac) {
      float u = tSeg / stemFrac;
      float jitter = (s1.x - 0.5) * 0.008 * smoothstep(0.5, 1.0, u);
      return vec3(mix(stemStartX, nodeX, u), nodeY + jitter, (s2.w - 0.5) * 0.02);
    }
    tSeg = (tSeg - stemFrac) / (1.0 - stemFrac);
  }

  vec3 pos = vec3(wx(originScreen.x, aspect), wy(originScreen.y), 0.0);
  if (activeLen <= 0.0001 || tSeg <= 0.0) {
    return pos;
  }

  // Target angle from seed1.x (pre-shaped in [-1, 1] range)
  float theta0 = s1.x * spread * 0.52;

  // 3.5% of strands pass close to lens for organic depth-of-field foreground blur
  float nearLens = step(0.965, s2.w);
  float az = (s2.w - 0.5) * 1.4 + nearLens * 0.72;

  float freq = mix(1.6, 3.6, s2.z);
  float speed = mix(0.65, 1.45, s2.y);
  float phase = s2.x * TWO_PI;
  float baseWave = mix(0.06, 0.16, fract(s1.z * 7.13));
  float effWave = baseWave * 0.55 + waveAmp * mix(0.65, 1.25, s1.y);

  float sTotal = tSeg * activeLen;
  const int STEPS = 20;
  float ds = sTotal / float(STEPS);
  float s0 = max(totalLenWorld * mix(0.24, 0.42, s1.y), 0.25);

  for (int i = 0; i < STEPS; i++) {
    float frac = (float(i) + 0.5) / float(STEPS);
    float si = frac * sTotal;
    float rRatio = si / s0;

    // Blend between trumpet curve 1-exp(-s/s0) and late bend 1-exp(-(s/s0)^2)
    float trumpet = 1.0 - exp(-rRatio);
    float lateBend = 1.0 - exp(-rRatio * rRatio);
    float bend = mix(lateBend, trumpet, mix(0.45, 0.85, trumpetFactor));
    float theta = theta0 * (bend + 0.12 * (si / max(totalLenWorld, 0.5)));

    // Travelling wave fades in over first 35% of strand
    float waveFade = smoothstep(0.0, 0.35, si / max(activeLen, 0.1));
    theta += sin(si * freq + phase - time * speed * 1.4) * effWave * waveFade;

    // Extra curl softening fan into flowing wing
    float extraCurl = curlAmt * (1.0 - s2.z * 0.65) * theta0 * 0.55 * mix(0.4, 1.0, s1.w);
    theta += extraCurl * pow(si / max(totalLenWorld, 0.5), 1.35);

    // Gravity droop (heading capped at straight down -1.62 rad)
    float droop = droopAmt * pow(si / max(totalLenWorld, 0.6), 1.28);
    theta = max(theta - droop, -1.62);

    float ct = cos(theta);
    float st = sin(theta);
    // Mirrored scene: strands point left (-x)
    vec3 dir = vec3(-ct * cos(az), st, ct * sin(az));
    pos += dir * ds;
  }

  return pos;
}
`;

export const FAN_STRAND_VS = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aQuad;  // x = segFrac [0..1], y = side [-1, +1]
layout(location = 1) in vec4 aSeed1; // x=angleNorm[-1..1], y=thick, z=bright, w=len
layout(location = 2) in vec4 aSeed2; // x=phase, y=speed, z=freq, w=az/order

uniform float uAspect;
uniform vec2 uRes;
uniform float uDpr;
uniform float uTime;
uniform float uCamDolly;
uniform float uCamYaw;

uniform vec2 uOrigin;
uniform float uLength;      // in units of HW
uniform float uSpread;
uniform float uReveal;
uniform float uDensity;
uniform float uAlpha;
uniform float uWaveAmp;
uniform float uCurl;
uniform float uDroop;
uniform float uHasStem;
uniform float uTrumpet;
uniform float uWidth;
uniform float uFocus;
uniform float uDof;

uniform float uWallX;
uniform float uWallStrength;

out float vSide;
out float vSeg;
out float vAlpha;
out vec3 vColor;

${COMMON_GLSL}
${FAN_EVAL_GLSL}

void main() {
  // Progressive density reveal during intro and thinning during beat 5
  float strandRank = fract(aSeed1.z * 13.71 + aSeed2.x * 5.37);
  float densMask = smoothstep(uDensity, max(uDensity - 0.08, 0.0), strandRank);
  // Invert so strands with rank <= uDensity are visible
  float visible = 1.0 - smoothstep(max(uDensity - 0.05, 0.0), uDensity + 0.02, strandRank);

  if (uAlpha <= 0.001 || uReveal <= 0.001 || visible <= 0.001) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAlpha = 0.0;
    vSide = 0.0;
    vSeg = 0.0;
    vColor = vec3(0.0);
    return;
  }

  float hw = HH * uAspect;
  float totalLenWorld = uLength * hw;

  float t = aQuad.x;
  float eps = 1.0 / 96.0;
  float tPrev = max(0.0, t - eps);
  float tNext = min(1.0, t + eps);

  vec3 p0 = evalFanStrand(t, aSeed1, aSeed2, uAspect, uTime, uOrigin, totalLenWorld, uSpread, uWaveAmp, uCurl, uDroop, uHasStem, uTrumpet, uReveal);
  vec3 pPrev = evalFanStrand(tPrev, aSeed1, aSeed2, uAspect, uTime, uOrigin, totalLenWorld, uSpread, uWaveAmp, uCurl, uDroop, uHasStem, uTrumpet, uReveal);
  vec3 pNext = evalFanStrand(tNext, aSeed1, aSeed2, uAspect, uTime, uOrigin, totalLenWorld, uSpread, uWaveAmp, uCurl, uDroop, uHasStem, uTrumpet, uReveal);

  vec3 v0 = toViewSpace(p0, uCamDolly, uCamYaw);
  vec3 vPrev = toViewSpace(pPrev, uCamDolly, uCamYaw);
  vec3 vNext = toViewSpace(pNext, uCamDolly, uCamYaw);

  vec4 pr0 = projectView(v0, uAspect);
  vec4 prPrev = projectView(vPrev, uAspect);
  vec4 prNext = projectView(vNext, uAspect);

  if (pr0.w < 0.15) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAlpha = 0.0;
    return;
  }

  vec2 scr0 = pr0.xy * uRes * 0.5;
  vec2 scrPrev = prPrev.xy * uRes * 0.5;
  vec2 scrNext = prNext.xy * uRes * 0.5;

  vec2 tang = scrNext - scrPrev;
  float tangLen = length(tang);
  vec2 normPx = tangLen > 0.0001 ? vec2(-tang.y, tang.x) / tangLen : vec2(0.0, 1.0);

  float wDist = pr0.z;
  float basePx = uWidth * uDpr * (6.0 / wDist) * (0.55 + 0.9 * aSeed1.y);
  float dofPx = abs(wDist - uFocus) * uDof * uDpr;
  float totalPx = min(basePx + dofPx, 48.0 * uDpr);
  float dofAlpha = basePx / max(totalPx, 0.001);

  vec2 ndcOffset = (normPx * aQuad.y * totalPx) / (uRes * 0.5);
  gl_Position = vec4(pr0.xy + ndcOffset, 0.0, 1.0);

  // Soft 6% tip fade and gentle origin fade
  float tipFade = smoothstep(1.0, 0.94, t);
  float rootFade = smoothstep(0.0, 0.025, t);

  // Particle wall ragged edge dim: left of ragged wallX dims to 30%
  float raggedOffset = (aSeed1.w - 0.5) * 2.0 * 0.0175 * (2.0 * hw);
  float wallWorldX = wx(uWallX, uAspect) + raggedOffset;
  float edgeSoft = 0.018 * (2.0 * hw);
  float leftOfWall = smoothstep(wallWorldX + edgeSoft, wallWorldX - edgeSoft, p0.x);
  float wallDim = mix(1.0, 0.30, uWallStrength * leftOfWall);

  // Slight luminous crest right at the wall crossing
  float wallEdgeBoost = exp(-pow((p0.x - wallWorldX) / (0.016 * hw), 2.0)) * 0.38 * uWallStrength;

  // Color progression from bright origin / inner band to gold body and deep far/outer strands
  float outerBand = abs(aSeed1.x);
  vec3 col = mix(COL_GOLD, COL_DEEP, clamp(t * 0.65 + outerBand * 0.42, 0.0, 1.0));
  col = mix(col, COL_HIGH, (1.0 - smoothstep(0.0, 0.22, t)) * 0.58 + wallEdgeBoost * 0.55);

  float bright = mix(0.52, 1.35, aSeed1.z);
  vColor = col;
  vAlpha = uAlpha * visible * tipFade * rootFade * dofAlpha * wallDim * bright * (1.0 + wallEdgeBoost) * 0.31;
  vSide = aQuad.y;
  vSeg = t;
}
`;

export const STRAND_FS = /* glsl */ `#version 300 es
precision highp float;

in float vSide;
in float vSeg;
in float vAlpha;
in vec3 vColor;

out vec4 fragColor;

const vec3 COL_HIGH = vec3(0.9382, 0.8135, 0.5908);

void main() {
  if (vAlpha <= 0.0005) discard;
  float x2 = vSide * vSide;
  // Gaussian body + thin hot core
  float body = exp(-x2 * 2.4);
  float core = exp(-x2 * 14.0);
  vec3 col = vColor * body + COL_HIGH * (core * 0.72);
  float a = vAlpha * (body + core * 0.35);
  fragColor = vec4(col * a, a);
}
`;

export const WALL_BEADS_VS = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aCorner; // [-1, 1] quad corners
layout(location = 1) in vec4 aSeed1;
layout(location = 2) in vec4 aSeed2;
layout(location = 3) in vec4 aBead;   // x=isWall(0..1), y=sizeRand, z=brightRand, w=jitter/bokeh

uniform float uAspect;
uniform vec2 uRes;
uniform float uDpr;
uniform float uTime;
uniform float uCamDolly;
uniform float uCamYaw;

uniform vec2 uOrigin;
uniform float uLength;
uniform float uSpread;
uniform float uReveal;
uniform float uDensity;
uniform float uWaveAmp;
uniform float uCurl;
uniform float uDroop;
uniform float uHasStem;
uniform float uTrumpet;

uniform float uWallX;
uniform float uBeadGlow;
uniform float uNarrowScale;

out vec2 vUv;
out float vAlpha;
out float vIsBig;
out vec3 vColor;

${COMMON_GLSL}
${FAN_EVAL_GLSL}

void main() {
  float strandRank = fract(aSeed1.z * 13.71 + aSeed2.x * 5.37);
  float visible = 1.0 - smoothstep(max(uDensity - 0.05, 0.0), uDensity + 0.02, strandRank);

  if (uBeadGlow <= 0.001 || uReveal <= 0.02 || visible <= 0.01) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAlpha = 0.0;
    vUv = aCorner;
    vIsBig = 0.0;
    vColor = vec3(0.0);
    return;
  }

  float hw = HH * uAspect;
  float totalLenWorld = uLength * hw;

  // Ragged wall x for this strand minus 0.008
  float raggedOffset = (aSeed1.w - 0.5) * 2.0 * 0.0175 * (2.0 * hw);
  float targetX = wx(uWallX - 0.008, uAspect) + raggedOffset;

  bool isWallBead = aBead.x < 0.62;
  vec3 beadPos = vec3(0.0);
  float found = 0.0;

  if (isWallBead) {
    // Walk the strand in 28 steps to find exact crossing with targetX
    const int WALK = 28;
    vec3 prevP = evalFanStrand(0.0, aSeed1, aSeed2, uAspect, uTime, uOrigin, totalLenWorld, uSpread, uWaveAmp, uCurl, uDroop, uHasStem, uTrumpet, uReveal);
    for (int i = 1; i <= WALK; i++) {
      float t = float(i) / float(WALK);
      vec3 curP = evalFanStrand(t, aSeed1, aSeed2, uAspect, uTime, uOrigin, totalLenWorld, uSpread, uWaveAmp, uCurl, uDroop, uHasStem, uTrumpet, uReveal);
      if ((prevP.x >= targetX && curP.x <= targetX) || (prevP.x <= targetX && curP.x >= targetX)) {
        float denom = curP.x - prevP.x;
        float f = abs(denom) > 0.00001 ? clamp((targetX - prevP.x) / denom, 0.0, 1.0) : 0.5;
        beadPos = mix(prevP, curP, f);
        // Small horizontal jitter
        beadPos.x += (aBead.w - 0.5) * 0.024 * hw;
        found = 1.0;
        break;
      }
      prevP = curP;
    }
  } else {
    // Remaining 38% twinkle along visible strand near wall edge
    float tPick = mix(0.28, 0.78, fract(aBead.y * 3.7 + uTime * 0.025 * mix(0.5, 1.4, aSeed2.y)));
    beadPos = evalFanStrand(tPick, aSeed1, aSeed2, uAspect, uTime, uOrigin, totalLenWorld, uSpread, uWaveAmp, uCurl, uDroop, uHasStem, uTrumpet, uReveal);
    float nearEdge = exp(-pow((beadPos.x - targetX) / (0.28 * hw), 2.0));
    float twinkle = 0.45 + 0.55 * sin(uTime * mix(2.2, 5.1, aBead.z) + aSeed2.x * 12.0);
    found = nearEdge * twinkle * 0.85;
  }

  if (found <= 0.01) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAlpha = 0.0;
    return;
  }

  vec3 vp = toViewSpace(beadPos, uCamDolly, uCamYaw);
  vec4 pr = projectView(vp, uAspect);
  if (pr.w < 0.15) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAlpha = 0.0;
    return;
  }

  float wDist = pr.z;
  float r = aBead.y;
  float dotPx = min((3.0 + r * r * 10.0) * (6.0 / wDist), 13.0) * uNarrowScale;

  // About 7% of wall beads become big soft discs (7x size, capped at 110px, 16% alpha)
  float isBig = isWallBead ? step(0.93, aBead.w) : 0.0;
  float finalPx = isBig > 0.5 ? min(dotPx * 7.0, 110.0) : dotPx;
  float bright = mix(0.7, 1.9, aBead.z);

  vec2 ndcOffset = (aCorner * finalPx * uDpr) / (uRes * 0.5);
  gl_Position = vec4(pr.xy + ndcOffset, 0.0, 1.0);

  vUv = aCorner;
  vIsBig = isBig;
  vColor = mix(COL_GOLD, COL_HIGH, isBig > 0.5 ? 0.35 : 0.72);
  vAlpha = uBeadGlow * visible * found * bright * (isBig > 0.5 ? 0.16 : 0.62);
}
`;

export const WALL_BEADS_FS = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
in float vAlpha;
in float vIsBig;
in vec3 vColor;

out vec4 fragColor;

const vec3 COL_HIGH = vec3(0.9382, 0.8135, 0.5908);

void main() {
  if (vAlpha <= 0.0005) discard;
  float r2 = dot(vUv, vUv);
  if (r2 > 1.0) discard;

  float shape;
  vec3 col = vColor;
  if (vIsBig > 0.5) {
    // Soft defocused bokeh disc
    float r = sqrt(r2);
    float disc = smoothstep(1.0, 0.38, r);
    float ring = exp(-pow((r - 0.68) * 5.0, 2.0)) * 0.22;
    shape = disc * 0.78 + ring;
  } else {
    // Crisp glowing spark dot with hot highlight core
    float glow = exp(-r2 * 4.2);
    float hot = exp(-r2 * 16.0);
    shape = glow * 0.85 + hot * 0.55;
    col = mix(vColor, COL_HIGH, hot);
  }

  float a = vAlpha * shape;
  fragColor = vec4(col * a, a);
}
`;

export const BOKEH_VS = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aBokeh; // x=sx, y=sy, z=sizeRand, w=speed/phase

uniform float uAspect;
uniform vec2 uRes;
uniform float uDpr;
uniform float uTime;
uniform float uAlpha;
uniform float uParallax;

out vec2 vUv;
out float vAlpha;
out vec3 vColor;

${COMMON_GLSL}

void main() {
  if (uAlpha <= 0.001) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAlpha = 0.0;
    return;
  }

  float r = aBokeh.z;
  float sizePx = 10.0 + r * r * 150.0;
  float driftSpeed = mix(0.005, 0.014, fract(aBokeh.w * 3.7));
  float sx = fract(aBokeh.x - uTime * driftSpeed + 10.0) * 1.3 - 0.15;
  float sy = aBokeh.y + sin(uTime * mix(0.32, 0.75, aBokeh.w) + aBokeh.w * 19.0) * 0.032 - uParallax * (0.4 + r * 0.9);

  vec2 ndc = vec2((sx - 0.5) * 2.0, (0.5 - sy) * 2.0);
  vec2 ndcOffset = (aCorner * sizePx * 0.5 * uDpr) / (uRes * 0.5);
  gl_Position = vec4(ndc + ndcOffset, 0.0, 1.0);

  vUv = aCorner;
  vColor = mix(COL_DEEP, COL_GOLD, mix(0.35, 0.85, fract(aBokeh.w * 9.3)));
  vAlpha = uAlpha * 0.42 * mix(0.45, 1.0, 1.0 - r * 0.55);
}
`;

export const BOKEH_FS = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
in float vAlpha;
in vec3 vColor;

out vec4 fragColor;

void main() {
  if (vAlpha <= 0.0005) discard;
  float r = length(vUv);
  if (r > 1.0) discard;
  float body = smoothstep(1.0, 0.25, r);
  float rim = exp(-pow((r - 0.72) * 5.2, 2.0)) * 0.2;
  float a = vAlpha * (body * 0.42 + rim * 0.28);
  fragColor = vec4(vColor * a, a);
}
`;

export const NODE_GLOW_VS = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aCorner;

uniform float uAspect;
uniform vec2 uRes;
uniform float uDpr;
uniform float uCamDolly;
uniform float uCamYaw;
uniform vec2 uNodeScreen;
uniform float uGlowAlpha;
uniform float uRadiusPx;

out vec2 vUv;
out float vAlpha;

${COMMON_GLSL}

void main() {
  if (uGlowAlpha <= 0.001) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAlpha = 0.0;
    return;
  }
  vec3 worldPos = vec3(wx(uNodeScreen.x, uAspect), wy(uNodeScreen.y), 0.0);
  vec3 vp = toViewSpace(worldPos, uCamDolly, uCamYaw);
  vec4 pr = projectView(vp, uAspect);
  float px = uRadiusPx * (6.0 / pr.z) * uDpr;
  vec2 ndcOffset = (aCorner * px) / (uRes * 0.5);
  gl_Position = vec4(pr.xy + ndcOffset, 0.0, 1.0);
  vUv = aCorner;
  vAlpha = uGlowAlpha;
}
`;

export const NODE_GLOW_FS = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
in float vAlpha;

out vec4 fragColor;

const vec3 COL_HIGH = vec3(0.9382, 0.8135, 0.5908);
const vec3 COL_GOLD = vec3(0.8206, 0.5493, 0.1538);

void main() {
  if (vAlpha <= 0.0005) discard;
  float r2 = dot(vUv, vUv);
  if (r2 > 1.0) discard;
  float core = exp(-r2 * 18.0);
  float halo = exp(-r2 * 3.8);
  vec3 col = COL_HIGH * (core * 1.45) + COL_GOLD * (halo * 0.55);
  float a = vAlpha * (core * 0.85 + halo * 0.45);
  fragColor = vec4(col * a, a);
}
`;

export const LINE_STEM_VS = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aQuad; // x = segFrac [0..1], y = side [-1, +1]

uniform float uAspect;
uniform vec2 uRes;
uniform float uDpr;
uniform float uCamDolly;
uniform float uCamYaw;
uniform vec2 uNodeScreen;
uniform float uGrow;
uniform float uAlpha;

out float vSide;
out float vSeg;
out float vAlpha;
out vec3 vColor;

${COMMON_GLSL}

void main() {
  if (uAlpha <= 0.001 || uGrow <= 0.001) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAlpha = 0.0;
    return;
  }

  float startX = wx(1.04, uAspect);
  float endX = wx(uNodeScreen.x, uAspect);
  float y = wy(uNodeScreen.y);

  float t = aQuad.x * uGrow;
  vec3 p0 = vec3(mix(startX, endX, t), y, 0.0);
  vec3 p1 = vec3(mix(startX, endX, min(t + 0.02, 1.0)), y, 0.0);

  vec3 v0 = toViewSpace(p0, uCamDolly, uCamYaw);
  vec3 v1 = toViewSpace(p1, uCamDolly, uCamYaw);
  vec4 pr0 = projectView(v0, uAspect);
  vec4 pr1 = projectView(v1, uAspect);

  vec2 tang = (pr1.xy - pr0.xy) * uRes * 0.5;
  float tl = length(tang);
  vec2 normPx = tl > 0.0001 ? vec2(-tang.y, tang.x) / tl : vec2(0.0, 1.0);

  float px = 4.5 * uDpr * (6.0 / pr0.z);
  vec2 ndcOffset = (normPx * aQuad.y * px) / (uRes * 0.5);
  gl_Position = vec4(pr0.xy + ndcOffset, 0.0, 1.0);

  vSide = aQuad.y;
  vSeg = aQuad.x;
  vColor = mix(COL_GOLD, COL_HIGH, 0.65);
  vAlpha = uAlpha * smoothstep(1.0, 0.92, aQuad.x) * 1.1;
}
`;

// Mode 1: Beam → Horn → Hourglass → Collapsed Braid → 16-point Catmull-Rom Flying Tube
export const MODE1_VS = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aQuad;
layout(location = 1) in vec4 aSeed1; // x=angle01, y=thick, z=bright, w=len
layout(location = 2) in vec4 aSeed2; // x=phase, y=speed, z=freq, w=radial

uniform float uAspect;
uniform vec2 uRes;
uniform float uDpr;
uniform float uTime;
uniform float uCamDolly;
uniform float uCamYaw;

uniform float uAlpha;
uniform float uReveal;
uniform float uAnchorX;
uniform float uHornMorph;
uniform float uHornRadius;
uniform float uRoll;
uniform float uFocus;
uniform float uWidth;
uniform float uHourglassMorph;
uniform float uRingRadius;
uniform float uTwist;
uniform float uTubeMorph;
uniform float uTubeBundleR;
uniform float uTubeScale;
uniform float uTubePushZ;
uniform float uTubeDriftX;
uniform float uTubeTiltX;
uniform float uPortraitScale;
uniform float uPortraitYOff;

uniform vec3 uTubePts[16];

out float vSide;
out float vSeg;
out float vAlpha;
out vec3 vColor;

${COMMON_GLSL}

vec3 catmullRom(float u) {
  float scaled = clamp(u, 0.0, 1.0) * 13.0 + 1.0; // index 1..14
  int idx = int(floor(scaled));
  idx = clamp(idx, 1, 13);
  float t = scaled - float(idx);

  vec3 p0 = uTubePts[idx - 1];
  vec3 p1 = uTubePts[idx];
  vec3 p2 = uTubePts[idx + 1];
  vec3 p3 = uTubePts[idx + 2];

  float t2 = t * t;
  float t3 = t2 * t;
  return 0.5 * (
    (2.0 * p1) +
    (-p0 + p2) * t +
    (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2 +
    (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
  );
}

vec3 rotZ(vec3 p, float a) {
  float c = cos(a), s = sin(a);
  return vec3(p.x * c - p.y * s, p.x * s + p.y * c, p.z);
}

vec3 rotX(vec3 p, float a) {
  float c = cos(a), s = sin(a);
  return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c);
}

vec3 evalMode1(float segFrac, vec4 s1, vec4 s2, out float outTubePh) {
  float hw = HH * uAspect;

  // Snap to 72 evenly ordered angles for clean woven hourglass pinch
  float snappedAngle = (floor(s1.x * 72.0) + 0.5) / 72.0 * TWO_PI;
  float rawAngle = s1.x * TWO_PI;
  float phi = mix(rawAngle, snappedAngle, uHourglassMorph * (1.0 - uTubeMorph * 0.5));

  // Subtle living flow wave
  float freq = mix(1.8, 3.4, s2.z);
  float flow = sin(segFrac * freq * PI + s2.x * TWO_PI - uTime * mix(0.8, 1.5, s2.y)) * 0.032;

  // --- A. Beam Brush → Horn ---
  float sBeam = segFrac * uReveal;
  float anchorW = wx(uAnchorX, uAspect);
  float beamLen = hw * 1.72 * uPortraitScale;
  // Center along X as horn forms
  float xStart = mix(anchorW, beamLen * 0.5, uHornMorph);
  float xLocal = mix(xStart, xStart - beamLen, sBeam);

  // Brush flare into horn radius
  float flare = pow(sBeam, mix(1.35, 0.72, uHornMorph));
  float hornProfile = mix(0.025 + flare * 0.78, uHornRadius * (0.28 + 1.15 * abs(sBeam - 0.5) * 2.0 + 0.35 * sin(sBeam * PI)), uHornMorph);
  float radWeight = mix(0.35, 1.0, sqrt(s2.w));
  float hornR = hornProfile * radWeight * uPortraitScale;
  float hornTwist = sBeam * mix(0.15, 0.85, uHornMorph);

  vec3 posHorn = vec3(
    xLocal,
    cos(phi + hornTwist) * hornR + flow * (1.0 - uHornMorph * 0.5),
    sin(phi + hornTwist) * hornR
  );
  // Center around origin before rolling
  vec3 pivot = vec3(mix(anchorW * 0.35, 0.0, uHornMorph), 0.0, 0.0);
  posHorn = rotZ(posHorn - pivot, uRoll) + pivot;

  // --- B. Ruled Hourglass (straight strands between two twisted rings) ---
  float halfH = 1.18 * uPortraitScale;
  float ringR = uRingRadius * uPortraitScale * mix(0.95, 1.04, s2.w);
  float phiTop = phi + uTime * 0.08;
  float phiBot = phiTop + uTwist;
  vec3 pTop = vec3(ringR * cos(phiTop), halfH, ringR * sin(phiTop));
  vec3 pBot = vec3(ringR * cos(phiBot), -halfH, ringR * sin(phiBot));
  // Straight ruled segment between rings
  vec3 posHourglass = mix(pTop, pBot, segFrac);
  // Gentle roll alignment as hourglass morph completes (at tau 14.5 roll == -PI)
  float residualRoll = (uRoll + PI) * 0.45;
  posHourglass = rotZ(posHourglass, residualRoll);
  // Slight organic harmonic ripple
  posHourglass.x += flow * 0.25 * sin(segFrac * PI);

  vec3 posMid = mix(posHorn, posHourglass, uHourglassMorph);

  // --- C. 16-Point Catmull-Rom Flying Tube ---
  vec3 c0 = catmullRom(segFrac);
  vec3 cPrev = catmullRom(max(0.0, segFrac - 0.015));
  vec3 cNext = catmullRom(min(1.0, segFrac + 0.015));
  vec3 T = normalize(cNext - cPrev + vec3(0.0001, 0.0, 0.0));
  vec3 upRef = abs(T.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
  vec3 N = normalize(cross(upRef, T));
  vec3 B = normalize(cross(T, N));

  // Braided helical phase around the bundle
  float braidPh = rawAngle + segFrac * 5.2 - uTime * 0.4;
  // View-facing satin angle: N is roughly screen-radial, B points toward viewer Z
  outTubePh = rawAngle;
  float bRad = uTubeBundleR * mix(0.35, 1.0, sqrt(s2.w));
  vec3 posTube = c0 + (N * sin(braidPh) + B * cos(braidPh)) * bRad;

  // Apply tube scale, X tilt, drift left/down, and strong Z push towards camera
  posTube = rotX(posTube * (uTubeScale * uPortraitScale), uTubeTiltX);
  posTube += vec3(-uTubeDriftX * 1.15, -uTubeDriftX * 0.38, uTubePushZ);

  vec3 finalPos = mix(posMid, posTube, uTubeMorph);
  finalPos.y += uPortraitYOff;
  return finalPos;
}

void main() {
  if (uAlpha <= 0.001 || uReveal <= 0.001) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAlpha = 0.0;
    return;
  }

  float t = aQuad.x;
  float eps = 1.0 / 96.0;
  float ph0 = 0.0, phDummy = 0.0;
  vec3 p0 = evalMode1(t, aSeed1, aSeed2, ph0);
  vec3 pPrev = evalMode1(max(0.0, t - eps), aSeed1, aSeed2, phDummy);
  vec3 pNext = evalMode1(min(1.0, t + eps), aSeed1, aSeed2, phDummy);

  vec3 v0 = toViewSpace(p0, uCamDolly, uCamYaw);
  vec3 vPrev = toViewSpace(pPrev, uCamDolly, uCamYaw);
  vec3 vNext = toViewSpace(pNext, uCamDolly, uCamYaw);

  vec4 pr0 = projectView(v0, uAspect);
  vec4 prPrev = projectView(vPrev, uAspect);
  vec4 prNext = projectView(vNext, uAspect);

  if (pr0.w < 0.14) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAlpha = 0.0;
    return;
  }

  vec2 tang = (prNext.xy - prPrev.xy) * uRes * 0.5;
  float tangLen = length(tang);
  vec2 normPx = tangLen > 0.0001 ? vec2(-tang.y, tang.x) / tangLen : vec2(0.0, 1.0);

  float wDist = pr0.z;
  float basePx = uWidth * uDpr * (6.0 / wDist) * (0.55 + 0.9 * aSeed1.y);
  // Soft depth-of-field blur (strongest around tau 13.2-13.5 where focus = 6+9)
  float dofStrength = mix(1.45, 2.1, smoothstep(6.5, 14.0, uFocus));
  float dofPx = abs(wDist - uFocus) * dofStrength * uDpr;
  float totalPx = min(basePx + dofPx, 64.0 * uDpr);
  float dofAlpha = basePx / max(totalPx, 0.001);

  vec2 ndcOffset = (normPx * aQuad.y * totalPx) / (uRes * 0.5);
  gl_Position = vec4(pr0.xy + ndcOffset, 0.0, 1.0);

  // Satin tube shading: ph = seed * 2pi, rim = |cos ph|^2 -> centre 1.5x, edges 0.12x
  float rim = pow(abs(cos(ph0)), 2.0);
  float satinMul = mix(1.0, mix(0.12, 1.5, rim), uTubeMorph);

  // Waist luminance boost in hourglass
  float waist = exp(-pow((t - 0.5) * 4.2, 2.0)) * uHourglassMorph * (1.0 - uTubeMorph);

  float endFade = smoothstep(0.0, 0.05, t) * smoothstep(1.0, 0.94, t);
  vec3 col = mix(COL_DEEP, COL_GOLD, mix(0.45, 0.95, 1.0 - abs(t - 0.5) * 1.4));
  col = mix(col, COL_HIGH, clamp(waist * 0.65 + uTubeMorph * rim * 0.72, 0.0, 0.95));

  float bright = mix(0.65, 1.35, aSeed1.z) * satinMul * (1.0 + waist * 0.55);
  vColor = col;
  vAlpha = uAlpha * endFade * dofAlpha * bright * 0.34;
  vSide = aQuad.y;
  vSeg = t;
}
`;

// Beat 11: Radial Iris (720 short radial fibres on shallow cone facing camera)
export const IRIS_VS = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aQuad;  // x = radial frac [0..1], y = side [-1, +1]
layout(location = 1) in vec4 aSeed1; // x=angle01, y=thick, z=bright, w=outerMulRand
layout(location = 2) in vec4 aSeed2; // x=phase, y=speed, z=jitter, w=coneVar

uniform float uAspect;
uniform vec2 uRes;
uniform float uDpr;
uniform float uTime;
uniform float uAlpha;
uniform float uInnerR;
uniform float uOuterR;
uniform float uTiltX;
uniform float uCenterY;
uniform float uScale;

out float vSide;
out float vSeg;
out float vAlpha;
out vec3 vColor;

${COMMON_GLSL}

vec3 evalIris(float u, vec4 s1, vec4 s2) {
  float theta = s1.x * TWO_PI + sin(uTime * 0.35 + s2.x * TWO_PI) * 0.015;
  float outerVar = mix(0.86, 1.10, s1.w);
  float rIn = uInnerR * uScale;
  float rOut = uOuterR * outerVar * uScale;
  float r = mix(rIn, rOut, u);

  // Subtle living radial shimmer wave
  float wave = sin(u * 4.5 - uTime * mix(1.2, 2.2, s2.y) + s2.x * TWO_PI) * 0.012 * u;
  float ang = theta + wave;

  // Shallow cone facing the camera
  float coneZ = -(r - rIn) * mix(0.32, 0.52, s2.w);
  vec3 p = vec3(cos(ang) * r, sin(ang) * r, coneZ);

  // Tilt in X (0.8 -> 0.5 rad)
  float cx = cos(uTiltX), sx = sin(uTiltX);
  p = vec3(p.x, p.y * cx - p.z * sx, p.y * sx + p.z * cx);
  p.y += wy(uCenterY);
  return p;
}

void main() {
  if (uAlpha <= 0.001) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAlpha = 0.0;
    return;
  }

  float t = aQuad.x;
  float eps = 1.0 / 24.0;
  vec3 p0 = evalIris(t, aSeed1, aSeed2);
  vec3 pPrev = evalIris(max(0.0, t - eps), aSeed1, aSeed2);
  vec3 pNext = evalIris(min(1.0, t + eps), aSeed1, aSeed2);

  vec3 v0 = toViewSpace(p0, 0.0, 0.0);
  vec3 vPrev = toViewSpace(pPrev, 0.0, 0.0);
  vec3 vNext = toViewSpace(pNext, 0.0, 0.0);

  vec4 pr0 = projectView(v0, uAspect);
  vec4 prPrev = projectView(vPrev, uAspect);
  vec4 prNext = projectView(vNext, uAspect);

  vec2 tang = (prNext.xy - prPrev.xy) * uRes * 0.5;
  float tangLen = length(tang);
  vec2 normPx = tangLen > 0.0001 ? vec2(-tang.y, tang.x) / tangLen : vec2(0.0, 1.0);

  float basePx = 1.75 * uDpr * (6.0 / pr0.z) * (0.55 + 0.85 * aSeed1.y);
  vec2 ndcOffset = (normPx * aQuad.y * basePx) / (uRes * 0.5);
  gl_Position = vec4(pr0.xy + ndcOffset, 0.0, 1.0);

  // Hot white centre -> gold mid -> deep ends; brightness falls off 1.1 -> 0.7
  vec3 col = mix(COL_HIGH, COL_GOLD, smoothstep(0.0, 0.45, t));
  col = mix(col, COL_DEEP, smoothstep(0.45, 1.0, t));

  float radialFalloff = mix(1.1, 0.7, t);
  float tipFade = smoothstep(0.0, 0.04, t) * smoothstep(1.0, 0.88, t);
  float shimmer = 0.82 + 0.18 * sin(uTime * 1.9 + aSeed2.x * 16.0);

  vColor = col;
  vAlpha = uAlpha * radialFalloff * tipFade * shimmer * mix(0.55, 1.25, aSeed1.z) * 0.25;
  vSide = aQuad.y;
  vSeg = t;
}
`;

// Fullscreen triangle vertex shader for bloom & composite
export const FULLSCREEN_VS = /* glsl */ `#version 300 es
precision highp float;

out vec2 vUv;

void main() {
  vec2 pos = vec2(
    (gl_VertexID == 1) ? 3.0 : -1.0,
    (gl_VertexID == 2) ? 3.0 : -1.0
  );
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

export const DOWNSAMPLE_FS = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexel;

out vec4 fragColor;

void main() {
  vec3 c = vec3(0.0);
  c += texture(uTex, vUv + vec2(-0.5, -0.5) * uTexel).rgb;
  c += texture(uTex, vUv + vec2( 0.5, -0.5) * uTexel).rgb;
  c += texture(uTex, vUv + vec2(-0.5,  0.5) * uTexel).rgb;
  c += texture(uTex, vUv + vec2( 0.5,  0.5) * uTexel).rgb;
  fragColor = vec4(c * 0.25, 1.0);
}
`;

// 9-tap separable Gaussian blur
export const BLUR9_FS = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir; // (1/w, 0) or (0, 1/h)

out vec4 fragColor;

void main() {
  // 9-tap Gaussian kernel (sigma ~ 2.2)
  const float w0 = 0.197448;
  const float w1 = 0.174697;
  const float w2 = 0.120999;
  const float w3 = 0.065602;
  const float w4 = 0.027840;

  vec3 sum = texture(uTex, vUv).rgb * w0;
  sum += (texture(uTex, vUv + uDir * 1.0).rgb + texture(uTex, vUv - uDir * 1.0).rgb) * w1;
  sum += (texture(uTex, vUv + uDir * 2.0).rgb + texture(uTex, vUv - uDir * 2.0).rgb) * w2;
  sum += (texture(uTex, vUv + uDir * 3.0).rgb + texture(uTex, vUv - uDir * 3.0).rgb) * w3;
  sum += (texture(uTex, vUv + uDir * 4.0).rgb + texture(uTex, vUv - uDir * 4.0).rgb) * w4;

  fragColor = vec4(sum, 1.0);
}
`;

// Composite sharp + blur1/4 * 0.26 + blur1/8 * 0.34, apply tone curve 1 - exp(-c*0.95) over stage color
export const COMPOSITE_FS = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uSharp;
uniform sampler2D uBlurQ;
uniform sampler2D uBlurE;

out vec4 fragColor;

const vec3 COL_STAGE = vec3(0.003014, 0.001246, 0.000246); // #0e0904 linear (squared)

void main() {
  vec3 sharp = texture(uSharp, vUv).rgb;
  vec3 blurQ = texture(uBlurQ, vUv).rgb;
  vec3 blurE = texture(uBlurE, vUv).rgb;

  vec3 c = sharp + blurQ * 0.26 + blurE * 0.34;
  vec3 tone = 1.0 - exp(-c * 0.95);

  // Composite over stage colour in linear space, then sqrt back to sRGB (matching squared inputs)
  vec3 lin = COL_STAGE + tone * (1.0 - COL_STAGE);
  fragColor = vec4(sqrt(max(lin, 0.0)), 1.0);
}
`;
