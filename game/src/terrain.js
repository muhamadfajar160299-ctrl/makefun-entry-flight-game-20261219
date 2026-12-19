"use strict";
/* Solstice Reef — the archipelago itself: a volcanic main island with a
   glowing caldera, reef shallows, a runway islet, jungle, a harbour village,
   a lighthouse, boats, ember rings and layered cloud decks. All procedural,
   all deterministic from one seed so chart, physics and render agree. */
const WORLD_SIZE = 7600;
const VOLCANO = { x: -620, z: -980, peak: 640, radius: 1650 };
const RUNWAY = { x: 1180, z: 980, heading: 90, length: 620, width: 46, elev: 14 };
const CARGO_TARGET = { x: -60, z: -420 };

function latticeHash(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function valueNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = latticeHash(ix, iz), b = latticeHash(ix + 1, iz);
  const c = latticeHash(ix, iz + 1), d = latticeHash(ix + 1, iz + 1);
  return SR.lerp(SR.lerp(a, b, sx), SR.lerp(c, d, sx), sz);
}
function fbm(x, z, oct) {
  let sum = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += valueNoise(x * f, z * f) * amp;
    norm += amp; amp *= 0.5; f *= 2.03;
  }
  return sum / norm;
}
function cone(x, z, cx, cz, radius, peak, power) {
  const d = Math.hypot(x - cx, z - cz) / radius;
  if (d >= 1) return 0;
  return peak * Math.pow(1 - d, power);
}

/* the one height function: render mesh, physics, minimap and ocean all use it */
function terrainHeight(x, z) {
  let h = -46;
  const dv = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
  h += cone(x, z, VOLCANO.x, VOLCANO.z, VOLCANO.radius, 330, 1.35);
  h += cone(x, z, VOLCANO.x, VOLCANO.z, 880, VOLCANO.peak - 300, 1.7);
  const crater = Math.exp(-(dv * dv) / (2 * 150 * 150));
  h -= crater * 150;
  h += (fbm(x * 0.0016 + 7, z * 0.0016 + 3, 4) - 0.5) * 205 * SR.smooth(60, 320, h + 46);
  const ang = Math.atan2(z - VOLCANO.z, x - VOLCANO.x);
  h -= Math.abs(Math.sin(ang * 9 + fbm(x * 0.004, z * 0.004, 2) * 3)) *
       26 * SR.smooth(1400, 500, dv) * SR.smooth(60, 260, h);
  h += cone(x, z, 1500, -1500, 980, 300, 1.5);
  h += cone(x, z, -2100, 700, 820, 230, 1.6);
  h += cone(x, z, 300, 2100, 900, 190, 1.7);
  h += cone(x, z, -1500, -2400, 700, 210, 1.6);
  h += (fbm(x * 0.003 + 21, z * 0.003 + 9, 3) - 0.5) * 44 * SR.smooth(-10, 90, h);
  h += (fbm(x * 0.011 + 5, z * 0.011 + 31, 3) - 0.5) * 17 * SR.smooth(4, 120, h);
  h += cone(x, z, RUNWAY.x, RUNWAY.z, 1050, 86, 1.5);
  const rd = Math.hypot((x - RUNWAY.x) / 880, (z - RUNWAY.z) / 520);
  const flat = SR.smooth(1.15, 0.55, rd);
  h = SR.lerp(h, RUNWAY.elev + (fbm(x * 0.01, z * 0.01, 2) - 0.5) * 3, flat * 0.96);
  const vd = Math.hypot(x - 520, z - 260);
  h = SR.lerp(h, 16, SR.smooth(430, 180, vd) * 0.85);
  return h;
}
function terrainNormal(x, z) {
  const e = 6;
  const hx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
  const hz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
  return SR.vnorm([-hx / (2 * e), 1, -hz / (2 * e)]);
}

function terrainColour(x, z, h, slope) {
  const moist = fbm(x * 0.004 + 40, z * 0.004 + 17, 3);
  const grain = 0.92 + fbm(x * 0.05, z * 0.05, 2) * 0.16;
  let col;
  if (h < -14) col = SR.hex(0x8a7a52);                              /* reef floor */
  else if (h < 2.5) col = SR.mixCol(SR.hex(0xd9bd82), SR.hex(0xf2e2b2), moist);
  else if (h < 26) col = SR.mixCol(SR.hex(0x7fae4e), SR.hex(0xa9c45e), moist);
  else if (h < 190) col = SR.mixCol(SR.hex(0x35743a), SR.hex(0x5da34a), moist);
  else if (h < 380) col = SR.mixCol(SR.hex(0x47683a), SR.hex(0x7d7a52), moist);
  else col = SR.mixCol(SR.hex(0x5c5148), SR.hex(0x8a7c6c), moist);
  const patch = fbm(x * 0.0019 + 63, z * 0.0019 + 48, 3);
  col = SR.mixCol(col, SR.hex(0x86a04c), SR.smooth(0.58, 0.8, patch) * SR.smooth(2, 40, h) * 0.55);
  col = SR.mixCol(col, SR.hex(0x1f4d2a), SR.smooth(0.42, 0.2, patch) * SR.smooth(2, 40, h) * 0.6);
  const strata = 0.92 + 0.13 * Math.sin(h * 0.11 + moist * 5.0);
  col = SR.shadeCol(col, strata);
  const rock = SR.mixCol(SR.hex(0x4a423c), SR.hex(0x77685a), moist);
  col = SR.mixCol(col, rock, SR.smooth(0.32, 0.62, slope));
  const dv = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
  if (dv < 240 && h > 330) {                                        /* caldera */
    const lava = SR.smooth(190, 60, dv);
    col = SR.mixCol(SR.hex(0x2b2320), SR.hex(0xff5a1e), lava * (0.55 + moist * 0.6));
  }
  return SR.shadeCol(col, grain);
}

function buildTerrainMesh(gl) {
  const N = 220, half = WORLD_SIZE / 2, step = WORLD_SIZE / N;
  const pos = [], nor = [], col = [], idx = [];
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const x = -half + i * step, z = -half + j * step;
    const h = terrainHeight(x, z);
    const n = terrainNormal(x, z);
    pos.push(x, h, z); nor.push(n[0], n[1], n[2]);
    const c = terrainColour(x, z, h, 1 - n[1]);
    col.push(c[0], c[1], c[2], 1);
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  return SR.uploadMesh(gl, { pos, nor, col, idx });
}

/* height data texture so the ocean shader knows where the shore is */
function buildHeightTexture(gl) {
  const N = 256, data = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i / (N - 1) - 0.5) * WORLD_SIZE;
    const z = (j / (N - 1) - 0.5) * WORLD_SIZE;
    const h = terrainHeight(x, z);
    data[j * N + i] = SR.clamp((h + 120) / 900, 0, 1) * 255;
  }
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, N, N, 0, gl.RED, gl.UNSIGNED_BYTE, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

function buildOceanMesh(gl) {
  const S = WORLD_SIZE * 1.9;
  const mb = new SR.MeshBuilder();
  mb.quad([-S, 0, -S], [-S, 0, S], [S, 0, S], [S, 0, -S], [1, 1, 1, 1]);
  return SR.uploadMesh(gl, mb.build());
}

function buildSkyMesh(gl) {
  const mb = new SR.MeshBuilder();
  const seg = 24, rings = 12;
  for (let j = 0; j < rings; j++) {
    const p0 = (j / rings - 0.12) * Math.PI, p1 = ((j + 1) / rings - 0.12) * Math.PI;
    for (let i = 0; i < seg; i++) {
      const t0 = i / seg * Math.PI * 2, t1 = (i + 1) / seg * Math.PI * 2;
      const pt = (p, t) => [Math.cos(p) * Math.sin(t), Math.sin(p), Math.cos(p) * Math.cos(t)];
      mb.quad(pt(p0, t0), pt(p0, t1), pt(p1, t1), pt(p1, t0), [1, 1, 1, 1]);
    }
  }
  return SR.uploadMesh(gl, mb.build());
}

/* ---- shared primitive helpers for props ---- */
function addBox(mb, cx, cy, cz, sx, sy, sz, col, yaw) {
  const c = Math.cos(yaw || 0), s = Math.sin(yaw || 0);
  const corner = (dx, dy, dz) => [cx + dx * c + dz * s, cy + dy, cz - dx * s + dz * c];
  const x = sx / 2, y = sy / 2, z = sz / 2;
  const p = [corner(-x,-y,-z), corner(x,-y,-z), corner(x,-y,z), corner(-x,-y,z),
             corner(-x, y,-z), corner(x, y,-z), corner(x, y,z), corner(-x, y,z)];
  const faces = [[0,1,2,3],[7,6,5,4],[4,5,1,0],[5,6,2,1],[6,7,3,2],[7,4,0,3]];
  const shades = [0.55, 1.0, 0.8, 0.92, 0.68, 0.75];
  faces.forEach((f, i) => mb.quad(p[f[0]], p[f[1]], p[f[2]], p[f[3]],
                                  SR.shadeCol(col, shades[i])));
}
function addCone(mb, cx, cy, cz, r, h, col, seg) {
  seg = seg || 8;
  for (let i = 0; i < seg; i++) {
    const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
    mb.tri([cx + Math.cos(a0) * r, cy, cz + Math.sin(a0) * r],
           [cx + Math.cos(a1) * r, cy, cz + Math.sin(a1) * r],
           [cx, cy + h, cz], SR.shadeCol(col, 0.8 + 0.25 * Math.cos(a0)));
  }
}
function addCylinder(mb, cx, cy, cz, r, h, col, seg) {
  seg = seg || 10;
  for (let i = 0; i < seg; i++) {
    const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
    const p = (a, y) => [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r];
    mb.quad(p(a0, cy), p(a1, cy), p(a1, cy + h), p(a0, cy + h),
            SR.shadeCol(col, 0.75 + 0.3 * Math.cos(a0 + 0.6)));
  }
}

/* jungle canopy, palms, rocks, village, lighthouse, boats — one merged mesh */
function buildPropsMesh(gl) {
  const mb = new SR.MeshBuilder();
  const rng = SR.makeRng(20261219);
  const greens = [0x2e6b34, 0x3c7f3a, 0x4d9440, 0x27602f, 0x5da34a].map(h => SR.hex(h));
  let trees = 0;
  for (let i = 0; i < 9000 && trees < 3300; i++) {
    const x = (rng() - 0.5) * WORLD_SIZE * 0.92;
    const z = (rng() - 0.5) * WORLD_SIZE * 0.92;
    const h = terrainHeight(x, z);
    if (h < 4 || h > 300) continue;
    if (Math.hypot(x - RUNWAY.x, z - RUNWAY.z) < 430) continue;
    if (Math.hypot(x - 520, z - 260) < 260) continue;
    const n = terrainNormal(x, z);
    if (n[1] < 0.72) continue;
    const s = 1.05 + rng() * 1.5;
    addCylinder(mb, x, h - 1, z, 0.55 * s, 5 * s, SR.hex(0x5a4230), 5);
    const g = greens[(rng() * greens.length) | 0];
    if (h < 30 && rng() < 0.45) {                       /* palm */
      addCone(mb, x, h + 6.5 * s, z, 4.6 * s, 2.2 * s, SR.hex(0x3f9e4d), 7);
      addCone(mb, x, h + 8 * s, z, 3.2 * s, 1.8 * s, SR.hex(0x53b45c), 7);
    } else {                                            /* jungle canopy */
      addCone(mb, x, h + 3.5 * s, z, 4.4 * s, 7 * s, g, 7);
      addCone(mb, x, h + 7.5 * s, z, 3.0 * s, 5.5 * s, SR.shadeCol(g, 1.12), 7);
    }
    trees++;
  }
  for (let i = 0; i < 260; i++) {                       /* shoreline rocks */
    const x = (rng() - 0.5) * WORLD_SIZE * 0.9;
    const z = (rng() - 0.5) * WORLD_SIZE * 0.9;
    const h = terrainHeight(x, z);
    if (h < -6 || h > 60) continue;
    const s = 2 + rng() * 7;
    addCone(mb, x, Math.max(h, -2) - 1, z, s, s * (0.7 + rng()), SR.hex(0x6a6058), 6);
  }
  /* harbour village: white walls, terracotta roofs, a church tower */
  const wallCols = [0xf3ead8, 0xe9dcc2, 0xf7f2e6, 0xe4cfb4].map(h => SR.hex(h));
  const roofCols = [0xb5533c, 0xc96a44, 0xa84a34].map(h => SR.hex(h));
  for (let i = 0; i < 64; i++) {
    const a = rng() * Math.PI * 2, r = 40 + rng() * 210;
    const x = 520 + Math.cos(a) * r, z = 260 + Math.sin(a) * r * 0.8;
    const h = terrainHeight(x, z);
    if (h < 3) continue;
    const w = 12 + rng() * 14, d = 10 + rng() * 12, ht = 7 + rng() * 9;
    const yaw = rng() * Math.PI;
    addBox(mb, x, h + ht / 2, z, w, ht, d, wallCols[(rng() * 4) | 0], yaw);
    addCone(mb, x, h + ht, z, Math.max(w, d) * 0.72, 4.5, roofCols[(rng() * 3) | 0], 4);
  }
  addBox(mb, 520, terrainHeight(520, 260) + 17, 260, 11, 34, 11, SR.hex(0xf7f2e6), 0.4);
  addCone(mb, 520, terrainHeight(520, 260) + 34, 260, 9, 13, SR.hex(0x8a4a3a), 4);
  /* lighthouse on the reef point */
  const lx = 330, lz = -260, lh = Math.max(terrainHeight(lx, lz), 2);
  for (let i = 0; i < 5; i++)
    addCylinder(mb, lx, lh + i * 9, lz, 6.5 - i * 0.55, 9,
                SR.hex(i % 2 ? 0xd84a3a : 0xf5f0e4), 12);
  addCylinder(mb, lx, lh + 45, lz, 4.6, 6, SR.hex(0xffe9a8), 12);
  addCone(mb, lx, lh + 51, lz, 5.6, 6, SR.hex(0x333a44), 12);
  /* boats with white sails on the reef */
  const boatSpots = [[180, -140], [760, -420], [-240, 520], [1050, 240], [-900, -60], [420, 760]];
  for (const [bx, bz] of boatSpots) {
    const yaw = rng() * Math.PI * 2, c = Math.cos(yaw), s = Math.sin(yaw);
    const pt = (dx, dy, dz) => [bx + dx * c + dz * s, dy, bz - dx * s + dz * c];
    mb.quad(pt(-13, 1, -3.4), pt(15, 1.6, -2.2), pt(15, 1.6, 2.2), pt(-13, 1, 3.4), SR.hex(0x8a4a34));
    mb.tri(pt(-1, 2, 0), pt(-1, 30, 0), pt(-12, 3, 0), SR.hex(0xfbf6ea));
    mb.tri(pt(1, 2, 0), pt(1, 26, 0), pt(13, 3, 0), SR.hex(0xf3ead8));
  }
  /* windsock + hangars beside the runway */
  const ry = RUNWAY.elev + 1;
  addBox(mb, RUNWAY.x - 120, ry + 9, RUNWAY.z + 95, 64, 18, 40, SR.hex(0x9fb4c0), 0);
  addCone(mb, RUNWAY.x - 120, ry + 18, RUNWAY.z + 95, 40, 10, SR.hex(0x5c6e7c), 4);
  addBox(mb, RUNWAY.x + 40, ry + 7, RUNWAY.z + 95, 46, 14, 34, SR.hex(0xb8c8d2), 0);
  addCylinder(mb, RUNWAY.x - 260, ry, RUNWAY.z + 62, 0.5, 17, SR.hex(0xd8dee4), 6);
  addCone(mb, RUNWAY.x - 252, ry + 14.5, RUNWAY.z + 62, 2.2, 5, SR.hex(0xff7a2e), 8);
  return SR.uploadMesh(gl, mb.build());
}

/* runway strip with painted markings as vertex-coloured quads */
function buildRunwayMesh(gl) {
  const mb = new SR.MeshBuilder();
  const { x: cx, z: cz, length: L, width: W, elev } = RUNWAY;
  const y = elev + 0.55;
  const quad = (x0, z0, x1, z1, col, lift) => {
    const yy = y + (lift || 0);
    mb.quad([cx + x0, yy, cz + z0], [cx + x0, yy, cz + z1],
            [cx + x1, yy, cz + z1], [cx + x1, yy, cz + z0], col);
  };
  quad(-L / 2 - 26, -W / 2 - 9, L / 2 + 26, W / 2 + 9, SR.hex(0x8f9296));   /* apron */
  quad(-L / 2, -W / 2, L / 2, W / 2, SR.hex(0x2c3036), 0.06);             /* asphalt */
  quad(-L / 2, -W / 2, L / 2, -W / 2 + 1.6, SR.hex(0xf2f2ee), 0.12);      /* edge lines */
  quad(-L / 2, W / 2 - 1.6, L / 2, W / 2, SR.hex(0xf2f2ee), 0.12);
  for (let i = -9; i <= 9; i++)                                            /* centreline */
    if (i % 2 === 0) quad(i * 30 - 9, -0.9, i * 30 + 9, 0.9, SR.hex(0xf6f6f0), 0.12);
  for (const end of [-1, 1])                                               /* thresholds */
    for (let i = 0; i < 6; i++)
      quad(end * (L / 2 - 26), -W / 2 + 4 + i * 6.4,
           end * (L / 2 - 6), -W / 2 + 7.4 + i * 6.4, SR.hex(0xf6f6f0), 0.12);
  for (let i = 0; i < 4; i++)                                              /* touchdown zone */
    quad(-L / 2 + 60 + i * 26, -8, -L / 2 + 76 + i * 26, -4.5, SR.hex(0xf6f6f0), 0.12);
  return SR.uploadMesh(gl, mb.build());
}

/* emissive edge / threshold lights, drawn with high emissive uniform */
function buildRunwayLightsMesh(gl) {
  const mb = new SR.MeshBuilder();
  const { x: cx, z: cz, length: L, width: W, elev } = RUNWAY;
  for (let i = -10; i <= 10; i++) for (const side of [-1, 1])
    addBox(mb, cx + i * (L / 20), elev + 1.6, cz + side * (W / 2 + 3.4),
           1.5, 1.5, 1.5, SR.hex(0xffd76a), 0);
  for (let i = 0; i < 6; i++) {
    addBox(mb, cx - L / 2 - 4, elev + 1.6, cz - W / 2 + 3 + i * 8, 1.7, 1.7, 1.7, SR.hex(0x51ff8a), 0);
    addBox(mb, cx + L / 2 + 4, elev + 1.6, cz - W / 2 + 3 + i * 8, 1.7, 1.7, 1.7, SR.hex(0xff5348), 0);
  }
  for (let i = 0; i < 4; i++)                                             /* PAPI */
    addBox(mb, cx - L / 2 + 92, elev + 1.8, cz - W / 2 - 12 - i * 5,
           2.2, 2.2, 2.2, SR.hex(i < 2 ? 0xffffff : 0xff4030), 0);
  return SR.uploadMesh(gl, mb.build());
}

/* torus ring the pilot threads; rebuilt per ring with its own transform */
function buildRingMesh(gl) {
  const mb = new SR.MeshBuilder();
  const R = 34, tube = 1.7, seg = 42, tseg = 10;
  for (let i = 0; i < seg; i++) {
    const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
    for (let j = 0; j < tseg; j++) {
      const b0 = j / tseg * Math.PI * 2, b1 = (j + 1) / tseg * Math.PI * 2;
      const pt = (a, b) => [(R + tube * Math.cos(b)) * Math.cos(a),
                            (R + tube * Math.cos(b)) * Math.sin(a),
                            tube * Math.sin(b)];
      mb.quad(pt(a0, b0), pt(a1, b0), pt(a1, b1), pt(a0, b1), [1, 1, 1, 1]);
    }
  }
  return SR.uploadMesh(gl, mb.build());
}

/* layered cloud decks: billboard instances, warm tops and cool bases */
function buildCloudInstances() {
  const rng = SR.makeRng(777001);
  const items = [];
  const deck = (count, yBase, ySpread, sizeMin, sizeMax, alpha) => {
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2, r = 500 + rng() * 3400;
      items.push({
        pos: [Math.cos(a) * r, yBase + rng() * ySpread, Math.sin(a) * r],
        size: sizeMin + rng() * (sizeMax - sizeMin),
        alpha: alpha * (0.55 + rng() * 0.45),
        tint: rng(), seed: rng(),
      });
    }
  };
  deck(110, 660, 280, 110, 300, 0.66);      /* fair-weather cumulus */
  deck(46, 1250, 320, 240, 520, 0.44);      /* high deck */
  deck(26, 340, 140, 70, 150, 0.36);        /* low scud over the reef */
  /* a hero cloud bank near the volcano summit */
  for (let i = 0; i < 22; i++) {
    const a = rng() * Math.PI * 2, r = 260 + rng() * 520;
    items.push({ pos: [VOLCANO.x + Math.cos(a) * r, 600 + rng() * 170,
                       VOLCANO.z + Math.sin(a) * r],
                 size: 130 + rng() * 240, alpha: 0.62, tint: 0.75, seed: rng() });
  }
  return items;
}
function uploadBillboards(gl, items) {
  const pos = [], corner = [], data = [];
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
  for (const it of items) for (const c of corners) {
    pos.push(it.pos[0], it.pos[1], it.pos[2]);
    corner.push(c[0], c[1] * 0.52);
    data.push(it.size, it.alpha, it.tint, it.seed);
  }
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const mk = (loc, arr, size) => {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  };
  mk(0, pos, 3); mk(1, corner, 2); mk(2, data, 4);
  gl.bindVertexArray(null);
  return { vao, count: items.length * 6 };
}
