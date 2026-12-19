"use strict";
/* Solstice Reef — game shell: renderer, three lights of day, chase/cockpit/
   orbit cameras, keyboard+mouse controls, mission flow and the deterministic
   scene presets used for the entry screenshots (?scene=cover|cockpit|rings|landing). */
const canvas = document.getElementById("gl");
const eng = SR.createEngine(canvas);
const gl = eng.gl;

const LIGHTS = {
  golden: { az: 314, el: 12, sunCol: [1.38, 0.84, 0.52], skyCol: [0.34, 0.44, 0.60],
    groundCol: [0.40, 0.33, 0.23], zenith: [0.05, 0.20, 0.52], horizon: [1.05, 0.58, 0.32],
    fogCol: [0.93, 0.71, 0.54], fogDensity: 0.000105, deep: [0.012, 0.15, 0.30],
    shallow: [0.09, 0.54, 0.57], skyReflect: [0.98, 0.62, 0.40],
    cloudWarm: [1.08, 0.74, 0.58], cloudCool: [0.58, 0.64, 0.82], exposure: 1.06 },
  midday: { az: 168, el: 57, sunCol: [1.28, 1.20, 1.06], skyCol: [0.42, 0.54, 0.70],
    groundCol: [0.36, 0.38, 0.28], zenith: [0.11, 0.37, 0.79], horizon: [0.70, 0.84, 0.95],
    fogCol: [0.74, 0.85, 0.94], fogDensity: 0.000085, deep: [0.01, 0.17, 0.36],
    shallow: [0.08, 0.58, 0.62], skyReflect: [0.55, 0.74, 0.92],
    cloudWarm: [1.05, 1.02, 0.98], cloudCool: [0.72, 0.78, 0.90], exposure: 1.02 },
  dusk: { az: 267, el: 6, sunCol: [1.30, 0.62, 0.38], skyCol: [0.30, 0.36, 0.55],
    groundCol: [0.26, 0.22, 0.19], zenith: [0.09, 0.17, 0.42], horizon: [0.99, 0.52, 0.34],
    fogCol: [0.76, 0.50, 0.46], fogDensity: 0.00012, deep: [0.01, 0.11, 0.26],
    shallow: [0.06, 0.38, 0.46], skyReflect: [0.88, 0.52, 0.40],
    cloudWarm: [1.0, 0.64, 0.54], cloudCool: [0.44, 0.48, 0.66], exposure: 1.02 },
};
function sunDirection(light) {
  const az = SR.deg(light.az), el = SR.deg(light.el);
  return SR.vnorm([Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)]);
}

/* ---------- world meshes (built once) ---------- */
const world = {
  terrain: buildTerrainMesh(gl),
  ocean: buildOceanMesh(gl),
  sky: buildSkyMesh(gl),
  props: buildPropsMesh(gl),
  runway: buildRunwayMesh(gl),
  runwayLights: buildRunwayLightsMesh(gl),
  ring: buildRingMesh(gl),
  clouds: uploadBillboards(gl, buildCloudInstances()),
  puffTex: SR.makePuffTexture(gl),
  heightTex: buildHeightTexture(gl),
  cockpit: buildCockpitMesh(gl),
  cargo: buildCargoMesh(gl),
};
const aircraftMeshes = AIRCRAFT.map(spec => buildAircraft(gl, spec));

/* soft blob shadow so altitude reads over water and sand */
function buildShadowMesh() {
  const mb = new SR.MeshBuilder();
  const seg = 20;
  for (let i = 0; i < seg; i++) {
    const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
    mb.tri([0, 0, 0], [Math.cos(a0) * 8.5, 0, Math.sin(a0) * 5.2],
           [Math.cos(a1) * 8.5, 0, Math.sin(a1) * 5.2], [0.02, 0.04, 0.07, 0.34]);
  }
  return SR.uploadMesh(gl, mb.build());
}
const shadowMesh = buildShadowMesh();

/* ---------- game state ---------- */
const game = {
  mode: "menu",               /* menu | flying | paused | debrief | crashed */
  craftIndex: 0,
  missionIndex: 0,
  freeFlight: false,
  totalScore: 0,
  best: 18920,
  camera: "chase",            /* chase | cockpit | orbit */
  time: 0,
  toastUntil: 0,
  scenePreset: null,
};
try {
  const saved = Number(localStorage.getItem("solstice-reef-best"));
  if (saved > 0) game.best = saved;
} catch (e) { /* private mode: keep the house best */ }
let flight = createFlightState(AIRCRAFT[0]);
let mission = createMissionState(0);
const keys = {};
let mouseSteer = { x: 0, y: 0, active: false };

function currentLight() {
  return LIGHTS[game.freeFlight ? "golden" : mission.def.light];
}
function showToast(text) {
  const toast = document.getElementById("toast");
  toast.textContent = text;
  toast.classList.remove("hidden");
  game.toastUntil = game.time + 2.6;
}
function setMode(mode) {
  game.mode = mode;
  document.getElementById("menu").classList.toggle("hidden", mode !== "menu");
  document.getElementById("hud").classList.toggle("hidden", mode === "menu");
  document.getElementById("pause").classList.toggle("hidden", mode !== "paused");
  document.getElementById("debrief").classList.toggle("hidden", mode !== "debrief");
  document.getElementById("crash").classList.toggle("hidden", mode !== "crashed");
}
function startMission(index, free) {
  game.missionIndex = index;
  game.freeFlight = !!free;
  mission = createMissionState(index);
  const spec = AIRCRAFT[game.craftIndex];
  flight = resetFlight(flight, spec, {
    pos: free ? [760, 340, 560] : mission.startPos.slice(),
    yaw: free ? SR.deg(-42) : mission.startYaw,
    speed: spec.kind === "jet" ? 92 : 54,
    throttle: 0.74,
    gearDown: index === 2,
    flaps: index === 2 ? 0.66 : 0,
  });
  game.camera = "chase";
  setMode("flying");
  FlightAudio.unlock();
  showToast(free ? "FREE FLIGHT · THE REEF IS YOURS" : mission.def.title.toUpperCase());
}
function finishMission() {
  game.totalScore += mission.score;
  if (game.totalScore > game.best) {
    game.best = game.totalScore;
    try { localStorage.setItem("solstice-reef-best", String(game.best)); } catch (e) {}
  }
  document.getElementById("debrief-title").textContent =
    mission.def.id === "landing" ? "Home Safe on Runway 09" : mission.def.title + " — Complete";
  document.getElementById("debrief-rows").innerHTML = debriefRows(mission, flight)
    .map(([k, v]) => '<div class="score-row"><span>' + k + "</span><b>" + v + "</b></div>")
    .join("");
  document.getElementById("debrief-grade").textContent = gradeFor(mission, flight);
  document.getElementById("btn-next").textContent =
    game.missionIndex >= 2 ? "BACK TO HANGAR" : "NEXT MISSION ▶";
  setMode("debrief");
  FlightAudio.fanfare();
}
function onCrash() {
  document.getElementById("crash-title").textContent = flight.crashReason;
  document.getElementById("crash-sub").textContent =
    "Score banked so far: " + game.totalScore.toLocaleString("en-US") +
    ". A fresh " + flight.spec.name + " is fuelled on the ramp.";
  setMode("crashed");
}

/* ---------- input ---------- */
addEventListener("keydown", e => {
  keys[e.code] = true;
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code))
    e.preventDefault();
  if (game.mode === "flying") {
    if (e.code === "KeyP" || e.code === "Escape") {
      document.getElementById("pause-stats").textContent =
        "Score " + (game.totalScore + mission.score).toLocaleString("en-US") +
        " · " + mission.def.title;
      setMode("paused");
    }
    if (e.code === "KeyC")
      game.camera = game.camera === "chase" ? "cockpit"
                  : game.camera === "cockpit" ? "orbit" : "chase";
    if (e.code === "KeyG") flight.gearDown = !flight.gearDown;
    if (e.code === "KeyF") flight.flaps = flight.flaps > 0.8 ? 0 : flight.flaps + 0.5;
    if (e.code === "Space") {
      const msg = dropCargo(mission, flight);
      if (msg) { showToast(msg); FlightAudio.cargoThump(); }
    }
    if (e.code === "KeyR") startMission(game.missionIndex, game.freeFlight);
  } else if (game.mode === "paused" && (e.code === "KeyP" || e.code === "Escape")) {
    setMode("flying");
  } else if (game.mode === "crashed" && e.code === "KeyR") {
    startMission(game.missionIndex, game.freeFlight);
  }
});
addEventListener("keyup", e => { keys[e.code] = false; });
canvas.addEventListener("mousemove", e => {
  mouseSteer.x = (e.clientX / innerWidth - 0.5) * 2;
  mouseSteer.y = (e.clientY / innerHeight - 0.5) * 2;
  mouseSteer.active = true;
});
canvas.addEventListener("mousedown", () => FlightAudio.unlock());
function readInput() {
  const input = { pitch: 0, roll: 0, yaw: 0, throttle: 0 };
  if (keys.KeyW || keys.ArrowUp) input.pitch -= 1;
  if (keys.KeyS || keys.ArrowDown) input.pitch += 1;
  if (keys.KeyA || keys.ArrowLeft) input.roll -= 1;
  if (keys.KeyD || keys.ArrowRight) input.roll += 1;
  if (keys.KeyQ) input.yaw += 1;
  if (keys.KeyE) input.yaw -= 1;
  if (keys.ShiftLeft || keys.ShiftRight) input.throttle += 1;
  if (keys.ControlLeft || keys.ControlRight) input.throttle -= 1;
  if (mouseSteer.active && !input.roll && !input.pitch) {
    input.roll = SR.clamp(mouseSteer.x * 1.5, -1, 1);
    input.pitch = SR.clamp(mouseSteer.y * 1.3, -1, 1);
    if (Math.abs(input.roll) < 0.08) input.roll = 0;
    if (Math.abs(input.pitch) < 0.08) input.pitch = 0;
  }
  return input;
}

/* menu wiring */
document.querySelectorAll(".craft").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".craft").forEach(b => b.classList.remove("selected"));
    btn.classList.add("selected");
    game.craftIndex = Number(btn.dataset.craft);
    FlightAudio.unlock(); FlightAudio.click();
  });
});
document.getElementById("btn-fly").addEventListener("click", () => {
  game.totalScore = 0; startMission(0, false);
});
document.getElementById("btn-free").addEventListener("click", () => startMission(0, true));
document.getElementById("btn-how").addEventListener("click", () =>
  document.getElementById("how").classList.toggle("hidden"));
document.getElementById("btn-resume").addEventListener("click", () => setMode("flying"));
document.getElementById("btn-restart").addEventListener("click", () =>
  startMission(game.missionIndex, game.freeFlight));
document.getElementById("btn-quit").addEventListener("click", () => setMode("menu"));
document.getElementById("btn-next").addEventListener("click", () => {
  if (game.missionIndex >= 2) setMode("menu");
  else startMission(game.missionIndex + 1, false);
});
document.getElementById("btn-again").addEventListener("click", () => {
  game.totalScore -= mission.score;
  startMission(game.missionIndex, false);
});
document.getElementById("btn-respawn").addEventListener("click", () =>
  startMission(game.missionIndex, game.freeFlight));

/* ---------- deterministic screenshot scenes ---------- */
function applyScenePreset(name) {
  game.scenePreset = name;
  game.totalScore = 12480;
  if (name === "cover") {
    mission = createMissionState(0);
    mission.ringIndex = 2; mission.elapsed = 167; mission.score = 0;
    flight = resetFlight(flight, AIRCRAFT[0], {
      pos: [-28, 414, -18], yaw: SR.deg(21), pitch: 0.055, roll: 0.34,
      speed: 54, throttle: 0.78, fuel: 0.68, vspeed: 2.1,
    });
    game.camera = "chase";
  } else if (name === "cockpit") {
    mission = createMissionState(0);
    mission.ringIndex = 2; mission.elapsed = 181;
    flight = resetFlight(flight, AIRCRAFT[0], {
      pos: [-168, 452, -392], yaw: SR.deg(17), pitch: 0.03, roll: 0.16,
      speed: 56, throttle: 0.8, fuel: 0.64, vspeed: 1.2,
    });
    game.camera = "cockpit";
  } else if (name === "rings") {
    mission = createMissionState(0);
    mission.ringIndex = 1; mission.elapsed = 96;
    flight = resetFlight(flight, AIRCRAFT[1], {
      pos: [392, 318, 118], yaw: SR.deg(34), pitch: 0.09, roll: -0.42,
      speed: 104, throttle: 0.86, fuel: 0.74, vspeed: 4.4,
    });
    game.craftIndex = 1;
    game.camera = "chase";
  } else if (name === "landing") {
    mission = createMissionState(2);
    mission.elapsed = 214;
    flight = resetFlight(flight, AIRCRAFT[2], {
      pos: [392, 118, 986], yaw: SR.deg(-90), pitch: 0.045, roll: 0.05,
      speed: 33, throttle: 0.42, fuel: 0.41, gearDown: true, flaps: 1, vspeed: -2.6,
    });
    game.craftIndex = 2;
    game.camera = "chase";
  }
  setMode("flying");
  game.time = 12;
}
const sceneParam = new URLSearchParams(location.search).get("scene");
if (sceneParam) applyScenePreset(sceneParam);

/* ---------- renderer ---------- */
function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.floor(innerWidth * dpr);
  canvas.height = Math.floor(innerHeight * dpr);
  gl.viewport(0, 0, canvas.width, canvas.height);
}
addEventListener("resize", resize);
resize();

let camPos = [900, 420, 900], camTarget = [0, 300, 0];
function updateCamera(dt) {
  const axes = flightAxes(flight);
  let wantPos, wantTarget, snap = 1 - Math.exp(-dt * 4.2);
  if (game.mode === "menu") {
    const t = game.time * 0.045;
    wantPos = [VOLCANO.x + Math.cos(t) * 1750, 560 + Math.sin(game.time * 0.11) * 90,
               VOLCANO.z + Math.sin(t) * 1750];
    wantTarget = [VOLCANO.x, 330, VOLCANO.z];
    snap = 1 - Math.exp(-dt * 1.4);
    flight.pos = [VOLCANO.x + Math.cos(t + 2.4) * 980, 520,
                  VOLCANO.z + Math.sin(t + 2.4) * 980];
    flight.yaw = -(t + 2.4) - Math.PI / 2 + Math.PI;
    flight.roll = 0.38; flight.pitch = 0.02; flight.speed = 56;
    flight.propAngle += dt * 38;
  } else if (game.camera === "cockpit") {
    wantPos = SR.vadd(flight.pos, SR.vadd(SR.vscale(axes.up, 1.48),
                                          SR.vscale(axes.fwd, -0.62)));
    wantTarget = SR.vadd(wantPos, SR.vadd(SR.vscale(axes.fwd, 120),
                                          SR.vscale(axes.up, -13)));
    snap = 1;
  } else if (game.camera === "orbit") {
    const t = game.time * 0.16;
    wantPos = SR.vadd(flight.pos, [Math.cos(t) * 34, 9, Math.sin(t) * 34]);
    wantTarget = SR.vadd(flight.pos, SR.vscale(axes.fwd, 26));
  } else {
    const back = game.scenePreset === "landing" ? 23 : 17.5;
    const side = game.scenePreset === "cover" ? 6.4
               : game.scenePreset === "landing" ? 9.5 : 4.6;
    const up = game.scenePreset === "rings" ? 7.5 : 4.4;
    wantPos = SR.vadd(flight.pos,
      SR.vadd(SR.vscale(axes.fwd, -back),
        SR.vadd(SR.vscale(axes.right, side), SR.vscale(axes.up, up))));
    wantTarget = SR.vadd(flight.pos, SR.vscale(axes.fwd, 58));
    if (game.scenePreset) snap = 1;
  }
  camPos = SR.vlerp(camPos, wantPos, snap);
  camTarget = SR.vlerp(camTarget, wantTarget, Math.min(1, snap * 1.5));
  if (flight.shake > 0.02 && game.mode === "flying" && !game.scenePreset) {
    const s = flight.shake * 0.14;
    camPos = SR.vadd(camPos, [(Math.random() - 0.5) * s,
                              (Math.random() - 0.5) * s, (Math.random() - 0.5) * s]);
  }
  const minY = Math.max(terrainHeight(camPos[0], camPos[2]), 0) + 3;
  if (camPos[1] < minY) camPos[1] = minY;
}

function drawLit(mesh, model, vp, light, opts) {
  opts = opts || {};
  const p = eng.lit;
  gl.useProgram(p.prog);
  gl.uniformMatrix4fv(p.uni.uModel, false, model);
  gl.uniformMatrix4fv(p.uni.uMVP, false, SR.matMul(vp, model));
  gl.uniform3fv(p.uni.uSunDir, sunDirection(light));
  gl.uniform3fv(p.uni.uSunCol, SR.vscale(light.sunCol, light.exposure));
  gl.uniform3fv(p.uni.uSkyCol, light.skyCol);
  gl.uniform3fv(p.uni.uGroundCol, light.groundCol);
  gl.uniform3fv(p.uni.uCamPos, camPos);
  gl.uniform3fv(p.uni.uFogCol, light.fogCol);
  gl.uniform1f(p.uni.uFogDensity, light.fogDensity);
  gl.uniform1f(p.uni.uSpec, opts.spec || 0);
  gl.uniform1f(p.uni.uEmissive, opts.emissive || 0);
  gl.uniform1f(p.uni.uTime, game.time);
  gl.uniform3fv(p.uni.uTint, opts.tint || [1, 1, 1]);
  if (opts.noDepthWrite) gl.depthMask(false);
  if (opts.noDepthTest) gl.disable(gl.DEPTH_TEST);
  gl.bindVertexArray(mesh.vao);
  if (mesh.indexed) gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
  else gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  gl.bindVertexArray(null);
  if (opts.noDepthTest) gl.enable(gl.DEPTH_TEST);
  if (opts.noDepthWrite) gl.depthMask(true);
}

function render() {
  const light = currentLight();
  const aspect = canvas.width / canvas.height;
  const proj = SR.matPerspective(SR.deg(game.camera === "cockpit" ? 72 : 62),
                                 aspect, 0.4, 16000);
  const axes = flightAxes(flight);
  const up = game.camera === "cockpit"
    ? SR.vlerp([0, 1, 0], axes.up, 0.82) : [0, 1, 0];
  const view = SR.matLookAt(camPos, camTarget, up);
  const vp = SR.matMul(proj, view);
  gl.clearColor(light.fogCol[0], light.fogCol[1], light.fogCol[2], 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  /* sky dome follows the camera */
  {
    const p = eng.sky;
    gl.useProgram(p.prog);
    gl.depthMask(false);
    gl.depthFunc(gl.LEQUAL);
    gl.uniformMatrix4fv(p.uni.uMVP, false,
      SR.matMul(vp, SR.matTranslate(camPos[0], camPos[1], camPos[2])));
    gl.uniform3fv(p.uni.uSunDir, sunDirection(light));
    gl.uniform3fv(p.uni.uZenith, light.zenith);
    gl.uniform3fv(p.uni.uHorizon, light.horizon);
    gl.uniform3fv(p.uni.uSunCol, light.sunCol);
    gl.uniform1f(p.uni.uTime, game.time);
    gl.bindVertexArray(world.sky.vao);
    gl.drawArrays(gl.TRIANGLES, 0, world.sky.count);
    gl.bindVertexArray(null);
    gl.depthFunc(gl.LESS);
    gl.depthMask(true);
  }
  /* ocean */
  {
    const p = eng.ocean;
    gl.useProgram(p.prog);
    gl.uniformMatrix4fv(p.uni.uMVP, false, vp);
    gl.uniform3fv(p.uni.uCamPos, camPos);
    gl.uniform3fv(p.uni.uSunDir, sunDirection(light));
    gl.uniform3fv(p.uni.uSunCol, light.sunCol);
    gl.uniform3fv(p.uni.uDeep, light.deep);
    gl.uniform3fv(p.uni.uShallow, light.shallow);
    gl.uniform3fv(p.uni.uSkyCol, light.skyReflect);
    gl.uniform3fv(p.uni.uFogCol, light.fogCol);
    gl.uniform1f(p.uni.uFogDensity, light.fogDensity);
    gl.uniform1f(p.uni.uTime, game.time);
    gl.uniform1f(p.uni.uWorldSize, WORLD_SIZE);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, world.heightTex);
    gl.uniform1i(p.uni.uHeight, 0);
    gl.bindVertexArray(world.ocean.vao);
    gl.drawArrays(gl.TRIANGLES, 0, world.ocean.count);
    gl.bindVertexArray(null);
  }
  const identity = SR.matIdentity();
  drawLit(world.terrain, identity, vp, light, { spec: 0.02 });
  drawLit(world.props, identity, vp, light, { spec: 0.05 });
  drawLit(world.runway, identity, vp, light, { spec: 0.08 });
  drawLit(world.runwayLights, identity, vp, light,
          { emissive: mission.def.light === "dusk" ? 1.5 : 0.75 });

  /* blob shadow on the surface below the aircraft */
  {
    const groundY = Math.max(terrainHeight(flight.pos[0], flight.pos[2]), 0) + 0.7;
    const agl = flight.pos[1] - groundY;
    if (agl < 420 && game.camera !== "cockpit") {
      const scale = 1 + agl / 160;
      const model = SR.matMul(
        SR.matTranslate(flight.pos[0] + agl * 0.32, groundY, flight.pos[2] + agl * 0.18),
        SR.matMul(SR.matRotY(flight.yaw), SR.matScale(scale, 1, scale)));
      drawLit(shadowMesh, model, vp, light, { noDepthWrite: true });
    }
  }

  /* ember rings: active ring pulses gold, the rest glow cyan */
  if (!game.freeFlight && mission.def.id === "rings" && game.mode !== "menu") {
    mission.rings.forEach((ring, i) => {
      if (i < mission.ringIndex) return;
      const active = i === mission.ringIndex;
      const pulse = active ? 1 + Math.sin(game.time * 3.2) * 0.045 : 1;
      const model = SR.matMul(
        SR.matTranslate(ring.pos[0], ring.pos[1], ring.pos[2]),
        SR.matMul(SR.matRotY(ring.yaw), SR.matScale(pulse, pulse, pulse)));
      drawLit(world.ring, model, vp, light,
              { emissive: active ? 1.5 : 0.8, spec: 0.2,
                tint: active ? [1.0, 0.62, 0.16] : [0.25, 0.85, 0.95] });
    });
  }
  /* cargo crate under its parachute */
  if (mission.cargo) {
    const c = mission.cargo;
    const sway = Math.sin(game.time * 1.7) * 0.14;
    const model = SR.matMul(SR.matTranslate(c.pos[0], c.pos[1], c.pos[2]),
                            SR.matRotZ(sway));
    drawLit(world.cargo, model, vp, light, { spec: 0.05 });
  }
  /* drop-zone marker rings on the shelf */
  if (!game.freeFlight && mission.def.id === "cargo" && game.mode !== "menu") {
    const gy = Math.max(terrainHeight(CARGO_TARGET.x, CARGO_TARGET.z), 0) + 1.2;
    for (const [r, em] of [[1.5, 1.2], [0.95, 0.9], [0.45, 1.4]]) {
      const model = SR.matMul(SR.matTranslate(CARGO_TARGET.x, gy, CARGO_TARGET.z),
        SR.matMul(SR.matRotX(Math.PI / 2), SR.matScale(r, r, 0.4)));
      drawLit(world.ring, model, vp, light, { emissive: em, tint: [1.0, 0.62, 0.16] });
    }
  }

  /* the aircraft */
  const craft = aircraftMeshes[game.craftIndex];
  const planeModel = SR.matAircraft(flight.pos, flight.yaw, -flight.pitch, flight.roll);
  if (game.camera === "cockpit" && game.mode !== "menu") {
    drawLit(craft.body, planeModel, vp, light, { spec: 0.35 });
    if (craft.prop) {
      const propModel = SR.matMul(planeModel,
        SR.matMul(SR.matTranslate(0, 0.02, -5.1), SR.matRotZ(flight.propAngle)));
      drawLit(craft.prop, propModel, vp, light, { noDepthWrite: true });
    }
    drawLit(world.cockpit, planeModel, vp, light,
            { emissive: 0.6, spec: 0.1, noDepthTest: true });
  } else {
    drawLit(craft.body, planeModel, vp, light, { spec: 0.42 });
    drawLit(craft.canopy, planeModel, vp, light, { spec: 1.5, emissive: 0.04 });
    if (craft.prop) {
      const propModel = SR.matMul(planeModel,
        SR.matMul(SR.matTranslate(0, 0.02, -5.1), SR.matRotZ(flight.propAngle)));
      drawLit(craft.prop, propModel, vp, light, { noDepthWrite: true });
    }
    if (flight.gearDown) drawLit(craft.gear, planeModel, vp, light, { spec: 0.2 });
  }

  /* clouds last, depth-tested but not depth-writing */
  {
    const p = eng.bill;
    gl.useProgram(p.prog);
    gl.depthMask(false);
    gl.uniformMatrix4fv(p.uni.uVP, false, vp);
    const right = [view[0], view[4], view[8]];
    const upv = [view[1], view[5], view[9]];
    gl.uniform3fv(p.uni.uRight, right);
    gl.uniform3fv(p.uni.uUp, upv);
    gl.uniform3fv(p.uni.uTintWarm, light.cloudWarm);
    gl.uniform3fv(p.uni.uTintCool, light.cloudCool);
    gl.uniform3fv(p.uni.uFogCol, light.fogCol);
    gl.uniform1f(p.uni.uFogAmt, 0.22);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, world.puffTex);
    gl.uniform1i(p.uni.uTex, 0);
    gl.bindVertexArray(world.clouds.vao);
    gl.drawArrays(gl.TRIANGLES, 0, world.clouds.count);
    gl.bindVertexArray(null);
    gl.depthMask(true);
  }
  return vp;
}

/* project the mission target to a screen-space diamond marker */
function updateTargetMarker(vp) {
  const marker = document.getElementById("target-marker");
  if (game.mode !== "flying" || game.freeFlight) { marker.classList.add("hidden"); return; }
  const target = missionTarget(mission);
  if (!target) { marker.classList.add("hidden"); return; }
  const p = target.pos;
  const clip = [
    vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12],
    vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13],
    vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15],
  ];
  if (clip[2] <= 0) { marker.classList.add("hidden"); return; }
  const sx = (clip[0] / clip[2] * 0.5 + 0.5) * innerWidth;
  const sy = (0.5 - clip[1] / clip[2] * 0.5) * innerHeight;
  if (sx < -40 || sx > innerWidth + 40 || sy < -40 || sy > innerHeight + 40) {
    marker.classList.add("hidden"); return;
  }
  marker.classList.remove("hidden");
  marker.style.left = sx + "px";
  marker.style.top = sy + "px";
  const distNm = SR.vlen(SR.vsub(p, flight.pos)) / 1852;
  document.getElementById("tm-dist").textContent =
    target.label + " · " + distNm.toFixed(1) + " NM";
}

/* ---------- main loop ---------- */
let lastStamp = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min((now - lastStamp) / 1000, 0.05);
  lastStamp = now;
  if (game.scenePreset) dt = 0;
  game.time += game.scenePreset ? 0 : dt;
  if (game.mode === "flying" && !game.scenePreset) {
    const wasGround = flight.onGround;
    stepFlight(flight, readInput(), dt, game.freeFlight ? [2.2, 0, 1.1] : mission.def.wind);
    if (!wasGround && flight.onGround && !flight.crashed) FlightAudio.touchdown();
    if (flight.crashed) { onCrash(); }
    else if (!game.freeFlight) {
      const toast = stepMission(mission, flight, dt);
      if (toast) {
        showToast(toast);
        if (toast.includes("RING")) FlightAudio.ringChime();
        if (mission.finished) setTimeout(finishMission, 1400);
      }
    }
    FlightAudio.update(flight, true);
  } else {
    FlightAudio.update(flight, game.mode === "menu");
  }
  if (game.time > game.toastUntil)
    document.getElementById("toast").classList.add("hidden");
  updateCamera(game.scenePreset ? 1 : dt);
  const vp = render();
  if (game.mode !== "menu") {
    HUD.update(flight, game.freeFlight ? null : mission,
               game.totalScore + (game.freeFlight ? 0 : mission.score), game.best);
    updateTargetMarker(vp);
  }
}
setMode(game.scenePreset ? "flying" : "menu");
requestAnimationFrame(frame);
