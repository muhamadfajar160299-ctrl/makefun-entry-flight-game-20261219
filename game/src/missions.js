"use strict";
/* Solstice Reef — three linked missions over one archipelago, each with its
   own light: golden-hour ring course, midday caldera cargo drop, and a dusk
   landing on Runway 09. Scoring rewards clean flying, not just finishing. */
const MISSIONS = [
  { id: "rings", kicker: "MISSION 1 · RING COURSE", title: "Thread the Ember Rings",
    light: "golden", wind: [2.2, 0, 1.1], par: 150 },
  { id: "cargo", kicker: "MISSION 2 · CARGO DROP", title: "Caldera Supply Drop",
    light: "midday", wind: [-3.4, 0, 2.0], par: 170 },
  { id: "landing", kicker: "MISSION 3 · FINAL APPROACH", title: "Bring Her Home to 09",
    light: "dusk", wind: [4.6, 0, -1.8], par: 160 },
];
/* ring course weaves from the harbour, around the volcano, out over the reef */
function ringCourse() {
  return [
    { pos: [430, 300, 60], yaw: SR.deg(-38) },
    { pos: [120, 360, -330], yaw: SR.deg(-24) },
    { pos: [-260, 470, -620], yaw: SR.deg(18) },
    { pos: [-760, 560, -760], yaw: SR.deg(72) },
    { pos: [-1080, 470, -1180], yaw: SR.deg(128) },
    { pos: [-640, 380, -1620], yaw: SR.deg(168) },
    { pos: [-60, 320, -1480], yaw: SR.deg(-158) },
    { pos: [520, 300, -980], yaw: SR.deg(-118) },
  ];
}
function createMissionState(index) {
  return {
    index, def: MISSIONS[index], rings: ringCourse(), ringIndex: 0,
    cargo: null, cargoDropped: false, cargoScore: 0,
    score: 0, elapsed: 0, finished: false, events: [],
    startPos: index === 0 ? [760, 320, 520]
            : index === 1 ? [900, 520, 620]
            : [-420, 430, 980],
    startYaw: index === 0 ? SR.deg(-42) : index === 1 ? SR.deg(52) : SR.deg(-88),
  };
}
function missionTarget(ms) {
  if (ms.def.id === "rings") {
    const r = ms.rings[ms.ringIndex];
    return r ? { pos: r.pos, label: "RING " + (ms.ringIndex + 1) } : null;
  }
  if (ms.def.id === "cargo" && !ms.cargoDropped)
    return { pos: [CARGO_TARGET.x, terrainHeight(CARGO_TARGET.x, CARGO_TARGET.z) + 6,
                   CARGO_TARGET.z], label: "DROP ZONE" };
  return { pos: [RUNWAY.x - 240, RUNWAY.elev + 26, RUNWAY.z], label: "RWY 09" };
}
function missionObjectiveText(ms, st) {
  const t = missionTarget(ms);
  if (!t) return "Course complete — climb away and enjoy the reef";
  const dx = t.pos[0] - st.pos[0], dz = t.pos[2] - st.pos[2];
  const distNm = Math.hypot(dx, dz) / 1852;
  const brg = SR.wrapDeg(Math.atan2(dx, -dz) * 180 / Math.PI);
  const brgTxt = String(Math.round(brg)).padStart(3, "0") + "°";
  if (ms.def.id === "rings")
    return "Ring " + (ms.ringIndex + 1) + " of " + ms.rings.length +
           " · " + distNm.toFixed(1) + " NM · bearing " + brgTxt;
  if (ms.def.id === "cargo")
    return ms.cargoDropped ? "Crate away — watch it drift to the shelf"
      : "Press SPACE over the shelf · " + distNm.toFixed(1) + " NM · bearing " + brgTxt;
  return "Gear down, flaps set, 65 kt over the fence · " +
         distNm.toFixed(1) + " NM · bearing " + brgTxt;
}
function missionProgress(ms) {
  if (ms.def.id === "rings") return ms.ringIndex / ms.rings.length;
  if (ms.def.id === "cargo") return ms.cargoDropped ? 0.85 : 0.3;
  return 0.55;
}

/* returns a toast string when something scorable happens */
function stepMission(ms, st, dt) {
  if (ms.finished) return null;
  ms.elapsed += dt;
  if (ms.def.id === "rings") {
    const ring = ms.rings[ms.ringIndex];
    if (!ring) { ms.finished = true; return "COURSE COMPLETE"; }
    const d = SR.vlen(SR.vsub(st.pos, ring.pos));
    if (d < 36) {
      const centreBonus = Math.round(SR.clamp(36 - d, 0, 36) * 14);
      const gained = 750 + centreBonus;
      ms.score += gained;
      ms.ringIndex++;
      if (ms.ringIndex >= ms.rings.length) {
        ms.score += Math.max(0, Math.round((ms.def.par - ms.elapsed) * 22));
        ms.finished = true;
        return "FINAL RING +" + gained + " · COURSE COMPLETE";
      }
      return "RING CLEARED +" + gained;
    }
  }
  if (ms.def.id === "cargo" && ms.cargo) {
    const c = ms.cargo;
    c.vel[1] -= GRAVITY * dt * 0.32;                    /* parachute drag */
    c.vel[1] = Math.max(c.vel[1], -7.5);
    c.vel[0] = SR.lerp(c.vel[0], ms.def.wind[0] * 1.6, dt * 0.7);
    c.vel[2] = SR.lerp(c.vel[2], ms.def.wind[2] * 1.6, dt * 0.7);
    c.pos = SR.vadd(c.pos, SR.vscale(c.vel, dt));
    const ground = Math.max(terrainHeight(c.pos[0], c.pos[2]), 0);
    if (c.pos[1] <= ground + 1) {
      c.pos[1] = ground + 1;
      const miss = Math.hypot(c.pos[0] - CARGO_TARGET.x, c.pos[2] - CARGO_TARGET.z);
      ms.cargoScore = Math.max(0, Math.round(2400 - miss * 9));
      ms.score += ms.cargoScore;
      ms.cargo = null;
      ms.finished = true;
      return miss < 60 ? "BULLSEYE DROP +" + ms.cargoScore
                       : "CARGO DOWN " + Math.round(miss) + " M OUT +" + ms.cargoScore;
    }
  }
  if (ms.def.id === "landing" && st.landedOnRunway && st.onGround && st.speed < 14) {
    const sinkBonus = Math.round(SR.clamp(900 + st.vspeed * 90, 150, 900));
    ms.score += 1600 + sinkBonus + Math.round(st.hull * 600);
    ms.finished = true;
    return "TOUCHDOWN · WELCOME HOME";
  }
  return null;
}
function dropCargo(ms, st) {
  if (ms.def.id !== "cargo" || ms.cargoDropped) return null;
  const axes = flightAxes(st);
  ms.cargoDropped = true;
  ms.cargo = { pos: SR.vadd(st.pos, [0, -2.4, 0]),
               vel: SR.vscale(axes.fwd, st.speed * 0.92) };
  return "CARGO AWAY";
}
function debriefRows(ms, st) {
  const mins = String(Math.floor(ms.elapsed / 60)).padStart(2, "0");
  const secs = String(Math.floor(ms.elapsed % 60)).padStart(2, "0");
  const rows = [
    ["MISSION", ms.def.title],
    ["TIME", mins + ":" + secs + "  (par " + Math.floor(ms.def.par / 60) + ":" +
             String(ms.def.par % 60).padStart(2, "0") + ")"],
    ["FUEL REMAINING", Math.round(st.fuel * 100) + "%"],
    ["HULL", Math.round(st.hull * 100) + "%"],
  ];
  if (ms.def.id === "rings") rows.push(["RINGS", ms.ringIndex + " / " + ms.rings.length]);
  if (ms.def.id === "cargo") rows.push(["DROP SCORE", ms.cargoScore.toLocaleString("en-US")]);
  rows.push(["MISSION SCORE", ms.score.toLocaleString("en-US")]);
  return rows;
}
function gradeFor(ms, st) {
  const ratio = ms.score / 7000 + st.hull * 0.18;
  return ratio > 1.12 ? "S" : ratio > 0.92 ? "A" : ratio > 0.7 ? "B" : ratio > 0.45 ? "C" : "D";
}
