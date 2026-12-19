"use strict";
/* Solstice Reef — three flyable airframes built from lathe, loft and airfoil
   sections: the M-9 Seabird prop tourer, the VF-2 Lantern jet trainer and
   the B-4 Mangrove bush plane. Nose points down -Z, right wing is +X. */
const AIRCRAFT = [
  { id: "seabird", name: "M-9 SEABIRD", kind: "prop", maxSpeed: 86, stall: 27,
    accel: 15, turn: 1.0, paint: 0xf2f0ea, accent: 0xe8542e, accent2: 0x1c4e79 },
  { id: "lantern", name: "VF-2 LANTERN", kind: "jet", maxSpeed: 176, stall: 43,
    accel: 30, turn: 0.82, paint: 0xdfe6ec, accent: 0x2456a6, accent2: 0xf2b138 },
  { id: "mangrove", name: "B-4 MANGROVE", kind: "bush", maxSpeed: 58, stall: 20,
    accel: 11, turn: 1.18, paint: 0xe9e2c8, accent: 0x2e7d4f, accent2: 0xb5533c },
];

/* fuselage lathe: profile of [z, radius, centreY] from spinner to tail cone */
function latheFuselage(mb, profile, paint, accent, accent2, seg) {
  seg = seg || 20;
  const ringPt = (p, a) => {
    const squash = 0.92;                                   /* slightly oval section */
    return [Math.cos(a) * p[1], p[2] + Math.sin(a) * p[1] / squash, p[0]];
  };
  for (let i = 0; i < profile.length - 1; i++) {
    const p0 = profile[i], p1 = profile[i + 1];
    for (let j = 0; j < seg; j++) {
      const a0 = j / seg * Math.PI * 2, a1 = (j + 1) / seg * Math.PI * 2;
      const midY = Math.sin((a0 + a1) / 2);
      let col = paint;
      if (midY < -0.25) col = SR.shadeCol(paint, 0.82);    /* belly shade */
      if (p0[0] > 2.6 && p0[0] < 3.6) col = accent;        /* tail band */
      if (Math.abs(midY) < 0.34 && p0[0] > -2.4 && p0[0] < 2.6)
        col = SR.mixCol(paint, accent2, 0.85);             /* cheatline */
      const n0 = [Math.cos(a0), Math.sin(a0), 0], n1 = [Math.cos(a1), Math.sin(a1), 0];
      mb.triSmooth(ringPt(p0, a0), ringPt(p1, a0), ringPt(p1, a1), n0, n0, n1, col);
      mb.triSmooth(ringPt(p0, a0), ringPt(p1, a1), ringPt(p0, a1), n0, n1, n1, col);
    }
  }
}

/* tapered wing loft with a simple airfoil thickness, dihedral and washout */
function loftWing(mb, opts) {
  const { rootX, span, rootChord, tipChord, y, z, dihedral, sweep, thick,
          paint, tipCol, side } = opts;
  const sections = 6;
  const section = t => {
    const x = side * (rootX + span * t);
    const chord = SR.lerp(rootChord, tipChord, t);
    const cy = y + Math.tan(dihedral) * span * t;
    const cz = z + sweep * t;
    const th = thick * chord * (1 - t * 0.35);
    return { x, chord, cy, cz, th };
  };
  const pt = (s, u, top) => [
    s.x,
    s.cy + (top ? 1 : -1) * Math.sin(Math.PI * Math.pow(u, 0.75)) * s.th * (top ? 1 : 0.55),
    s.cz - s.chord / 2 + u * s.chord,
  ];
  for (let i = 0; i < sections; i++) {
    const s0 = section(i / sections), s1 = section((i + 1) / sections);
    const col = i >= sections - 2 ? tipCol : paint;
    const steps = 5;
    for (let k = 0; k < steps; k++) {
      const u0 = k / steps, u1 = (k + 1) / steps;
      mb.quad(pt(s0, u0, true), pt(s1, u0, true), pt(s1, u1, true), pt(s0, u1, true),
              SR.shadeCol(col, 1.0));
      mb.quad(pt(s0, u1, false), pt(s1, u1, false), pt(s1, u0, false), pt(s0, u0, false),
              SR.shadeCol(col, 0.78));
    }
    /* leading-edge highlight strip */
    mb.quad(pt(s0, 0, true), pt(s1, 0, true), pt(s1, 0, false), pt(s0, 0, false),
            SR.shadeCol(col, 1.08));
  }
  const tip = section(1);
  mb.quad(pt(tip, 0, true), pt(tip, 1, true), pt(tip, 1, false), pt(tip, 0, false), tipCol);
}

/* vertical fin + rudder with accent flash */
function buildFin(mb, paint, accent) {
  const prof = [[3.1, 0.55], [4.15, 2.35], [4.95, 2.5], [5.45, 0.75], [5.5, 0.2]];
  const th = 0.09;
  for (const side of [-1, 1]) {
    for (let i = 0; i < prof.length - 1; i++) {
      const a = prof[i], b = prof[i + 1];
      mb.quad([side * th, a[1], a[0]], [side * th, b[1], b[0]],
              [side * th, 0.1, b[0]], [side * th, 0.1, a[0]],
              i === 1 ? accent : paint);
    }
  }
  mb.quad([-th, 2.35, 4.15], [th, 2.35, 4.15], [th, 2.5, 4.95], [-th, 2.5, 4.95], accent);
}

/* glossy canopy bubble: scaled sphere shell, drawn with high specular */
function buildCanopyMesh(gl, kind) {
  const mb = new SR.MeshBuilder();
  const seg = 18, rings = 10;
  const cz = kind === "jet" ? -1.15 : -0.55;
  const len = kind === "jet" ? 2.5 : 2.15;
  for (let j = 0; j < rings; j++) {
    const v0 = j / rings, v1 = (j + 1) / rings;
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      const pt = (v, a) => {
        const phi = v * Math.PI;
        const r = Math.sin(phi);
        return [Math.cos(a) * r * 0.62,
                0.78 + Math.cos(phi) * 0.0 + Math.sin(a) * r * 0.58 + (1 - Math.abs(v - 0.5) * 2) * 0.34,
                cz + (v - 0.5) * len * 2 * 0.62];
      };
      const col = SR.hex(0x10222e);
      mb.quad(pt(v0, a0), pt(v1, a0), pt(v1, a1), pt(v0, a1), col);
    }
  }
  /* canopy frame spine */
  addBox(mb, 0, 1.52, cz, 0.1, 0.1, len * 1.1, SR.hex(0x22282e), 0);
  return SR.uploadMesh(gl, mb.build());
}

function buildPropMesh(gl) {
  const mb = new SR.MeshBuilder();
  for (let b = 0; b < 3; b++) {
    const a = b / 3 * Math.PI * 2;
    const dir = [Math.cos(a), Math.sin(a)];
    const perp = [-dir[1], dir[0]];
    const root = [dir[0] * 0.32, dir[1] * 0.32];
    const tip = [dir[0] * 2.05, dir[1] * 2.05];
    const w0 = 0.17, w1 = 0.11;
    const p = (c, w, z) => [c[0] + perp[0] * w, c[1] + perp[1] * w, z];
    mb.quad(p(root, -w0, 0), p(tip, -w1, -0.05), p(tip, w1, -0.05), p(root, w0, 0),
            SR.hex(0x1d2126));
    mb.quad(p([SR.lerp(root[0], tip[0], 0.82), SR.lerp(root[1], tip[1], 0.82)], -w1 * 1.4, -0.055),
            p(tip, -w1, -0.055), p(tip, w1, -0.055),
            p([SR.lerp(root[0], tip[0], 0.82), SR.lerp(root[1], tip[1], 0.82)], w1 * 1.4, -0.055),
            SR.hex(0xf2b138));
  }
  /* translucent blur disc so a spinning prop reads at speed */
  const seg = 28;
  for (let i = 0; i < seg; i++) {
    const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
    mb.tri([0, 0, 0.03],
           [Math.cos(a0) * 2.08, Math.sin(a0) * 2.08, 0.03],
           [Math.cos(a1) * 2.08, Math.sin(a1) * 2.08, 0.03],
           [0.75, 0.78, 0.82, 0.13]);
  }
  return SR.uploadMesh(gl, mb.build());
}

function buildGearMesh(gl, kind) {
  const mb = new SR.MeshBuilder();
  const big = kind === "bush" ? 1.55 : 1.0;
  const leg = SR.hex(0xc8ccd2), tyre = SR.hex(0x181a1c), hub = SR.hex(0xe8e8e8);
  const wheel = (x, y, z, r) => {
    addCylinder(mb, x - 0.16, y - r, z, r, 0.001, tyre, 12);
    for (let i = 0; i < 12; i++) {
      const a0 = i / 12 * Math.PI * 2, a1 = (i + 1) / 12 * Math.PI * 2;
      mb.quad([x - 0.17, y + Math.cos(a0) * r, z + Math.sin(a0) * r],
              [x + 0.17, y + Math.cos(a0) * r, z + Math.sin(a0) * r],
              [x + 0.17, y + Math.cos(a1) * r, z + Math.sin(a1) * r],
              [x - 0.17, y + Math.cos(a1) * r, z + Math.sin(a1) * r], tyre);
    }
    addBox(mb, x, y, z, 0.4, r * 0.9, r * 0.9, hub, 0);
  };
  for (const side of [-1, 1]) {
    addBox(mb, side * 1.55, -1.15, 0.25, 0.16, 1.5, 0.16, leg, 0);
    addBox(mb, side * 1.1, -0.75, 0.25, 1.0, 0.12, 0.12, leg, 0);
    wheel(side * 1.55, -1.95, 0.25, 0.46 * big);
  }
  addBox(mb, 0, -1.05, -3.1, 0.14, 1.3, 0.14, leg, 0);
  wheel(0, -1.8, -3.1, 0.36 * big);
  return SR.uploadMesh(gl, mb.build());
}

/* full airframe; returns body + moving parts as separate meshes */
function buildAircraft(gl, spec) {
  const paint = SR.hex(spec.paint), accent = SR.hex(spec.accent),
        accent2 = SR.hex(spec.accent2);
  const mb = new SR.MeshBuilder();
  const jet = spec.kind === "jet", bush = spec.kind === "bush";
  const profile = jet
    ? [[-5.6, 0.06, 0.05], [-5.0, 0.42, 0.05], [-4.0, 0.68, 0.08], [-2.6, 0.82, 0.12],
       [-1.0, 0.88, 0.14], [0.8, 0.86, 0.14], [2.6, 0.74, 0.18], [4.2, 0.52, 0.3],
       [5.4, 0.3, 0.42], [5.9, 0.16, 0.48]]
    : [[-5.05, 0.3, 0.02], [-4.7, 0.72, 0.02], [-3.9, 0.88, 0.05], [-2.6, 0.94, 0.1],
       [-1.0, 0.97, 0.14], [0.8, 0.92, 0.16], [2.6, 0.72, 0.26], [4.2, 0.44, 0.42],
       [5.3, 0.2, 0.55], [5.7, 0.05, 0.6]];
  latheFuselage(mb, profile, paint, accent, accent2, 22);
  /* engine cowling / jet intake + exhaust */
  if (jet) {
    addCylinder(mb, 0, -0.1, -5.62, 0.34, 0.001, SR.hex(0x14181d), 14);
    for (const side of [-1, 1])
      addBox(mb, side * 0.85, -0.28, -1.7, 0.34, 0.62, 1.7, SR.shadeCol(paint, 0.9), 0);
    addCone(mb, 0, 0.48, 5.95, 0.3, 0.001, SR.hex(0x2a2e33), 12);
  } else {
    for (const side of [-1, 1]) {
      addBox(mb, side * 0.62, -0.42, -4.55, 0.5, 0.34, 0.5, SR.hex(0x1d2126), 0);
      addBox(mb, side * 0.8, -0.72, -3.6, 0.14, 0.14, 1.1, SR.hex(0x6a5a4a), 0);
    }
    /* spinner cone */
    const seg = 16;
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      mb.tri([Math.cos(a0) * 0.34, Math.sin(a0) * 0.34 + 0.02, -5.02],
             [Math.cos(a1) * 0.34, Math.sin(a1) * 0.34 + 0.02, -5.02],
             [0, 0.02, -5.85], accent);
    }
  }
  /* main wing: low wing tourer / swept jet / high bush wing with struts */
  const wingY = bush ? 1.02 : jet ? -0.28 : -0.42;
  const wingSpan = bush ? 5.6 : jet ? 4.4 : 5.1;
  for (const side of [-1, 1]) {
    loftWing(mb, { rootX: 0.55, span: wingSpan, rootChord: jet ? 2.5 : 2.15,
      tipChord: jet ? 1.05 : 1.3, y: wingY, z: jet ? 0.55 : 0.05,
      dihedral: bush ? 0.045 : 0.07, sweep: jet ? 1.9 : 0.35,
      thick: 0.085, paint, tipCol: accent, side });
    if (bush) {
      addBox(mb, side * 2.2, 0.1, -0.2, 0.1, 1.9, 0.1, SR.shadeCol(paint, 0.85), 0);
      addBox(mb, side * 2.2, 0.1, 0.75, 0.1, 1.9, 0.1, SR.shadeCol(paint, 0.85), 0);
    }
    if (jet) /* underwing tanks */
      addBox(mb, side * 2.5, wingY - 0.55, 0.9, 0.5, 0.5, 2.6, SR.shadeCol(paint, 0.92), 0);
    /* aileron hinge line hint */
    addBox(mb, side * (wingSpan * 0.72), wingY + 0.34, 0.92, wingSpan * 0.5, 0.05, 0.07,
           SR.shadeCol(paint, 0.7), 0);
  }
  /* tailplane */
  for (const side of [-1, 1])
    loftWing(mb, { rootX: 0.18, span: 2.05, rootChord: 1.25, tipChord: 0.8,
      y: 0.62, z: 4.85, dihedral: 0.03, sweep: 0.3, thick: 0.07,
      paint, tipCol: accent, side });
  buildFin(mb, paint, accent);
  /* antenna mast + pitot + nav-light housings */
  addBox(mb, 0, 1.75, 1.9, 0.05, 0.55, 0.05, SR.hex(0x22282e), 0);
  addBox(mb, -3.4, wingY - 0.12, -0.85, 0.05, 0.05, 0.7, SR.hex(0xc8ccd2), 0);
  const tipX = 0.55 + wingSpan;
  addBox(mb, -tipX, wingY + 0.42, 0.1, 0.22, 0.18, 0.5, SR.hex(0xff2e2e), 0);
  addBox(mb, tipX, wingY + 0.42, 0.1, 0.22, 0.18, 0.5, SR.hex(0x2eff6a), 0);
  addBox(mb, 0, 0.62, 5.72, 0.16, 0.16, 0.16, SR.hex(0xffffff), 0);
  /* wing walk + door outline hints on the tourer */
  if (!jet && !bush) for (const side of [-1, 1])
    addBox(mb, side * 1.25, wingY + 0.3, 0.55, 1.3, 0.04, 1.5, SR.hex(0x2c3036), 0);
  return {
    body: SR.uploadMesh(gl, mb.build()),
    canopy: buildCanopyMesh(gl, spec.kind),
    prop: jet ? null : buildPropMesh(gl),
    gear: buildGearMesh(gl, spec.kind),
    spec,
  };
}

/* cockpit interior hint for the cockpit camera: glareshield + panel + yoke */
function buildCockpitMesh(gl) {
  const mb = new SR.MeshBuilder();
  const dark = SR.hex(0x1a2027), panel = SR.hex(0x232b34);
  addBox(mb, 0, 0.52, -1.62, 1.7, 0.13, 0.5, dark, 0);           /* glareshield */
  addBox(mb, 0, 0.02, -1.38, 1.66, 0.88, 0.14, panel, 0);        /* instrument panel */
  const dialCols = [0x57d7ff, 0xffd76a, 0x57ffd7, 0xff9a3c, 0xbdf1ff, 0x8fd8ff];
  for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++)
    addBox(mb, -0.62 + i * 0.25, 0.22 - r * 0.38, -1.3, 0.18, 0.28, 0.03,
           SR.hex(dialCols[(i + r * 3) % dialCols.length]), 0);
  addBox(mb, 0, -0.56, -0.95, 0.09, 0.09, 0.55, dark, 0);        /* yoke column */
  addBox(mb, 0, -0.46, -0.72, 0.62, 0.09, 0.09, dark, 0);        /* yoke bar */
  for (const side of [-1, 1]) {
    addBox(mb, side * 0.88, -0.5, -0.4, 0.12, 1.15, 2.4, SR.shadeCol(dark, 1.25), 0);
    addBox(mb, side * 0.82, 0.42, -1.35, 0.09, 1.0, 0.09, dark, 0); /* A-pillar */
  }
  addBox(mb, 0, 0.95, -1.3, 1.72, 0.1, 0.12, dark, 0);           /* header rail */
  return SR.uploadMesh(gl, mb.build());
}

/* cargo crate with parachute, dropped in mission 2 */
function buildCargoMesh(gl) {
  const mb = new SR.MeshBuilder();
  addBox(mb, 0, 0, 0, 1.5, 1.1, 1.5, SR.hex(0x8a6a42), 0);
  addBox(mb, 0, 0.58, 0, 1.6, 0.1, 1.6, SR.hex(0x6e5434), 0);
  addCone(mb, 0, 2.6, 0, 2.6, 1.1, SR.hex(0xe8542e), 12);
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + 0.78;
    addBox(mb, Math.cos(a) * 1.2, 1.7, Math.sin(a) * 1.2, 0.04, 1.9, 0.04,
           SR.hex(0xf2f0ea), 0);
  }
  return SR.uploadMesh(gl, mb.build());
}
