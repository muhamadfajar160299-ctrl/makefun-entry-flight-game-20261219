"use strict";
/* Solstice Reef — tiny WebGL2 engine written for this game.
   Programs: lit vertex-coloured meshes, gradient sky dome with sun,
   specular ocean with shore foam, soft cloud billboards, additive glow. */
const SR = window.SR = {};

/* ---------- math ---------- */
SR.clamp = (v, a, b) => v < a ? a : v > b ? b : v;
SR.lerp = (a, b, t) => a + (b - a) * t;
SR.smooth = (a, b, x) => { const t = SR.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
SR.deg = d => d * Math.PI / 180;
SR.wrapDeg = d => ((d % 360) + 360) % 360;
SR.v3 = (x, y, z) => [x || 0, y || 0, z || 0];
SR.vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
SR.vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
SR.vscale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
SR.vlen = a => Math.hypot(a[0], a[1], a[2]);
SR.vnorm = a => { const l = SR.vlen(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
SR.vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
SR.vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
SR.vlerp = (a, b, t) => [SR.lerp(a[0], b[0], t), SR.lerp(a[1], b[1], t), SR.lerp(a[2], b[2], t)];

/* deterministic RNG so every screenshot and chart matches the world */
SR.makeRng = seed => {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
};

/* 4x4 matrices, column-major like WebGL expects */
SR.matIdentity = () => [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
SR.matMul = (a, b) => {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] +
                   a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
};
SR.matPerspective = (fovY, aspect, near, far) => {
  const f = 1 / Math.tan(fovY / 2), nf = 1 / (near - far);
  return [f / aspect,0,0,0, 0,f,0,0, 0,0,(far + near) * nf,-1, 0,0,2 * far * near * nf,0];
};
SR.matLookAt = (eye, target, up) => {
  const z = SR.vnorm(SR.vsub(eye, target));
  const x = SR.vnorm(SR.vcross(up, z));
  const y = SR.vcross(z, x);
  return [x[0],y[0],z[0],0, x[1],y[1],z[1],0, x[2],y[2],z[2],0,
          -SR.vdot(x, eye), -SR.vdot(y, eye), -SR.vdot(z, eye), 1];
};
SR.matTranslate = (x, y, z) => [1,0,0,0, 0,1,0,0, 0,0,1,0, x,y,z,1];
SR.matScale = (x, y, z) => [x,0,0,0, 0,y,0,0, 0,0,z,0, 0,0,0,1];
SR.matRotX = a => { const c = Math.cos(a), s = Math.sin(a);
  return [1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]; };
SR.matRotY = a => { const c = Math.cos(a), s = Math.sin(a);
  return [c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]; };
SR.matRotZ = a => { const c = Math.cos(a), s = Math.sin(a);
  return [c,s,0,0, -s,c,0,0, 0,0,1,0, 0,0,0,1]; };
/* aircraft orientation: heading yaw, then pitch, then bank roll */
SR.matAircraft = (pos, yaw, pitch, roll) =>
  SR.matMul(SR.matTranslate(pos[0], pos[1], pos[2]),
    SR.matMul(SR.matRotY(yaw), SR.matMul(SR.matRotX(pitch), SR.matRotZ(roll))));

/* ---------- shader plumbing ---------- */
function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src); gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS))
    throw new Error(gl.getShaderInfoLog(sh) + "\n" + src);
  return sh;
}
function makeProgram(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compileShader(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compileShader(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const uni = {}, att = {};
  const nu = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < nu; i++) { const inf = gl.getActiveUniform(p, i);
    uni[inf.name] = gl.getUniformLocation(p, inf.name); }
  const na = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
  for (let i = 0; i < na; i++) { const inf = gl.getActiveAttrib(p, i);
    att[inf.name] = gl.getAttribLocation(p, inf.name); }
  return { prog: p, uni, att };
}

const LIT_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in vec4 aCol;
uniform mat4 uMVP; uniform mat4 uModel;
out vec3 vNor; out vec4 vCol; out vec3 vWorld;
void main(){
  vec4 w = uModel * vec4(aPos,1.0);
  vWorld = w.xyz;
  vNor = normalize(mat3(uModel) * aNor);
  vCol = aCol;
  gl_Position = uMVP * vec4(aPos,1.0);
}`;
const LIT_FS = `#version 300 es
precision highp float;
in vec3 vNor; in vec4 vCol; in vec3 vWorld;
uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uSkyCol;
uniform vec3 uGroundCol; uniform vec3 uCamPos;
uniform vec3 uFogCol; uniform float uFogDensity;
uniform float uSpec; uniform float uEmissive; uniform float uTime;
uniform vec3 uTint;
out vec4 frag;
void main(){
  vec3 N = normalize(vNor);
  vec3 V = normalize(uCamPos - vWorld);
  float diff = max(dot(N, uSunDir), 0.0);
  vec3 hemi = mix(uGroundCol, uSkyCol, N.y * 0.5 + 0.5);
  vec3 base = vCol.rgb * uTint;
  vec3 col = base * (hemi + uSunCol * diff);
  vec3 H = normalize(uSunDir + V);
  col += uSunCol * pow(max(dot(N,H),0.0), 64.0) * uSpec;
  col += base * uEmissive;
  float dist = length(uCamPos - vWorld);
  float fog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
  col = mix(col, uFogCol, clamp(fog,0.0,1.0));
  frag = vec4(col, vCol.a);
}`;

const SKY_VS = `#version 300 es
layout(location=0) in vec3 aPos;
uniform mat4 uMVP;
out vec3 vDir;
void main(){ vDir = aPos; vec4 p = uMVP * vec4(aPos,1.0);
  gl_Position = p.xyww; }`;
const SKY_FS = `#version 300 es
precision highp float;
in vec3 vDir;
uniform vec3 uSunDir; uniform vec3 uZenith; uniform vec3 uHorizon;
uniform vec3 uSunCol; uniform float uTime;
out vec4 frag;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
void main(){
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -0.08, 1.0);
  float sunAmt = max(dot(d, uSunDir), 0.0);
  vec3 horizonNeutral = mix(uHorizon, uZenith, 0.62);
  vec3 horizonHere = mix(horizonNeutral, uHorizon, pow(sunAmt, 2.0));
  vec3 col = mix(horizonHere, uZenith, pow(max(h,0.0), 0.30));
  col += uSunCol * pow(sunAmt, 600.0) * 4.5;          /* solar disc */
  col += uSunCol * pow(sunAmt, 90.0) * 0.9;           /* corona */
  col += uSunCol * pow(sunAmt, 10.0) * 0.34;          /* warm haze */
  if (d.y > 0.12) {                                    /* faint high stars at dusk */
    vec2 sp = d.xz / (d.y + 0.4) * 60.0;
    float st = step(0.9985, hash(floor(sp)));
    col += vec3(st) * smoothstep(0.12, 0.6, d.y) * 0.25;
  }
  frag = vec4(col, 1.0);
}`;

const OCEAN_VS = `#version 300 es
layout(location=0) in vec3 aPos;
uniform mat4 uMVP;
out vec3 vWorld;
void main(){ vWorld = aPos; gl_Position = uMVP * vec4(aPos,1.0); }`;
const OCEAN_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
uniform vec3 uCamPos; uniform vec3 uSunDir; uniform vec3 uSunCol;
uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSkyCol;
uniform vec3 uFogCol; uniform float uFogDensity; uniform float uTime;
uniform sampler2D uHeight; uniform float uWorldSize;
out vec4 frag;
float waveH(vec2 p){
  float t = uTime;
  return sin(p.x*0.045 + t*1.15 + sin(p.y*0.013)*3.0) * 0.4
       + sin(p.y*0.061 - t*0.9 + sin(p.x*0.017)*3.0) * 0.32
       + sin((p.x*0.7+p.y)*0.11 + t*1.7) * 0.12
       + sin(p.x*0.31 - t*2.3 + sin(p.y*0.09)*2.0) * sin(p.y*0.27 + t*1.9) * 0.05;
}
void main(){
  vec2 p = vWorld.xz;
  float e = 2.6;
  float hC = waveH(p);
  float hX = waveH(p + vec2(e,0.0));
  float hZ = waveH(p + vec2(0.0,e));
  vec3 N = normalize(vec3(-(hX-hC)/e, 1.0, -(hZ-hC)/e));
  vec3 V = normalize(uCamPos - vWorld);
  float fres = pow(1.0 - max(dot(N,V),0.0), 3.0);
  vec2 huv = p / uWorldSize + 0.5;
  float ground = texture(uHeight, huv).r * 900.0 - 120.0;
  float depth = clamp(-ground / 26.0, 0.0, 1.0);
  vec3 base = mix(uShallow, uDeep, depth);
  vec3 col = mix(base, uSkyCol, 0.10 + fres * 0.46);
  vec3 R = reflect(-V, N);
  float glitter = pow(max(dot(R, uSunDir), 0.0), 240.0);
  col += uSunCol * glitter * 2.6;
  col += uSunCol * pow(max(dot(R, uSunDir), 0.0), 24.0) * 0.18;
  float foamBand = smoothstep(2.2, 0.2, abs(ground + 0.6));
  float foamN = sin(p.x*0.9 + uTime*1.6) * sin(p.y*1.1 - uTime*1.3);
  float foam = foamBand * smoothstep(0.15, 0.85, foamN * 0.5 + 0.5 + foamBand*0.35);
  col = mix(col, vec3(0.97,0.99,1.0), foam * 0.75);
  float dist = length(uCamPos - vWorld);
  float fog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
  col = mix(col, uFogCol, clamp(fog,0.0,1.0));
  frag = vec4(col, 1.0);
}`;

const BILL_VS = `#version 300 es
layout(location=0) in vec3 aPos;      /* centre */
layout(location=1) in vec2 aCorner;   /* -1..1 */
layout(location=2) in vec4 aData;     /* size, alpha, tint, seed */
uniform mat4 uVP; uniform vec3 uRight; uniform vec3 uUp;
out vec2 vUv; out vec4 vData;
void main(){
  vec3 w = aPos + (uRight * aCorner.x + uUp * aCorner.y) * aData.x;
  vUv = aCorner * 0.5 + 0.5; vData = aData;
  gl_Position = uVP * vec4(w, 1.0);
}`;
const BILL_FS = `#version 300 es
precision highp float;
in vec2 vUv; in vec4 vData;
uniform sampler2D uTex; uniform vec3 uTintWarm; uniform vec3 uTintCool;
uniform vec3 uFogCol; uniform float uFogAmt;
out vec4 frag;
void main(){
  vec4 t = texture(uTex, vUv);
  vec3 tint = mix(uTintCool, uTintWarm, vData.z);
  vec3 col = mix(tint, uFogCol, uFogAmt);
  frag = vec4(col, t.a * vData.y);
}`;

SR.createEngine = canvas => {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: false });
  if (!gl) throw new Error("WebGL2 unavailable");
  const eng = { gl,
    lit: makeProgram(gl, LIT_VS, LIT_FS),
    sky: makeProgram(gl, SKY_VS, SKY_FS),
    ocean: makeProgram(gl, OCEAN_VS, OCEAN_FS),
    bill: makeProgram(gl, BILL_VS, BILL_FS),
  };
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  return eng;
};

/* upload a vertex-coloured mesh: positions, normals, rgba */
SR.uploadMesh = (gl, mesh) => {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const mk = (loc, data, size) => {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    return buf;
  };
  mk(0, mesh.pos, 3); mk(1, mesh.nor, 3); mk(2, mesh.col, 4);
  let count = mesh.pos.length / 3, indexBuf = null;
  if (mesh.idx) {
    indexBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(mesh.idx), gl.STATIC_DRAW);
    count = mesh.idx.length;
  }
  gl.bindVertexArray(null);
  return { vao, count, indexed: !!mesh.idx };
};

/* mesh builder with flat or smooth normals */
SR.MeshBuilder = class {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.idx = null; }
  vert(p, n, c) {
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(n[0], n[1], n[2]);
    this.col.push(c[0], c[1], c[2], c.length > 3 ? c[3] : 1);
  }
  tri(a, b, c, colA, colB, colC) {
    const n = SR.vnorm(SR.vcross(SR.vsub(b, a), SR.vsub(c, a)));
    this.vert(a, n, colA); this.vert(b, n, colB || colA); this.vert(c, n, colC || colA);
  }
  quad(a, b, c, d, col) { this.tri(a, b, c, col); this.tri(a, c, d, col); }
  /* smooth-shaded triangle with supplied normals */
  triSmooth(a, b, c, na, nb, nc, col) {
    this.vert(a, na, col); this.vert(b, nb, col); this.vert(c, nc, col);
  }
  build() { return { pos: this.pos, nor: this.nor, col: this.col }; }
};

/* hex colour helper: 0xffb35c -> [r,g,b] linear-ish */
SR.hex = (h, a) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255,
                    a === undefined ? 1 : a];
SR.mixCol = (a, b, t) => [SR.lerp(a[0], b[0], t), SR.lerp(a[1], b[1], t),
                          SR.lerp(a[2], b[2], t), a.length > 3 ? a[3] : 1];
SR.shadeCol = (c, s) => [c[0] * s, c[1] * s, c[2] * s, c.length > 3 ? c[3] : 1];

/* procedural soft-puff texture for clouds and smoke */
SR.makePuffTexture = gl => {
  const cv = document.createElement("canvas"); cv.width = cv.height = 128;
  const ctx = cv.getContext("2d");
  const rng = SR.makeRng(987654);
  for (let i = 0; i < 52; i++) {
    const x = 34 + rng() * 60, y = 44 + rng() * 40, r = 10 + rng() * 24;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(255,255,255,0.42)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  }
  /* elliptical falloff mask so the billboard edge never shows */
  ctx.globalCompositeOperation = "destination-in";
  const mask = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  mask.addColorStop(0, "rgba(255,255,255,1)");
  mask.addColorStop(0.42, "rgba(255,255,255,0.58)");
  mask.addColorStop(0.78, "rgba(255,255,255,0)");
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, 128, 128);
  ctx.globalCompositeOperation = "source-over";
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
};
