"use strict";
/* Solstice Reef — flight model: thrust/drag energy, lift-limited turn,
   stall break with buffet, ground effect, flap/gear drag, terrain and
   water collision, hard-landing damage. Units are metres and seconds;
   the HUD converts to knots and feet like a real panel. */
const GRAVITY = 9.81;

function createFlightState(spec) {
  return {
    pos: [620, 330, 760], yaw: SR.deg(315), pitch: 0, roll: 0,
    speed: 52, throttle: 0.72, vspeed: 0,
    pitchRate: 0, rollRate: 0, yawRate: 0,
    fuel: 0.68, hull: 1, gearDown: false, flaps: 0,
    stalled: false, onGround: false, crashed: false, crashReason: "",
    propAngle: 0, shake: 0, gForce: 1, spec,
  };
}
function resetFlight(st, spec, preset) {
  Object.assign(st, createFlightState(spec));
  if (preset) Object.assign(st, preset);
  return st;
}
/* forward / right / up in world space from yaw-pitch-roll */
function flightAxes(st) {
  const cy = Math.cos(st.yaw), sy = Math.sin(st.yaw);
  const cp = Math.cos(st.pitch), sp = Math.sin(st.pitch);
  const cr = Math.cos(st.roll), sr = Math.sin(st.roll);
  const fwd = [-sy * cp, sp, -cy * cp];
  const right0 = [cy, 0, -sy];
  const up0 = SR.vcross(right0, fwd);
  const right = SR.vadd(SR.vscale(right0, cr), SR.vscale(up0, sr));
  const up = SR.vadd(SR.vscale(up0, cr), SR.vscale(right0, -sr));
  return { fwd, right, up };
}
function headingDeg(st) { return SR.wrapDeg(-st.yaw * 180 / Math.PI); }

function stepFlight(st, input, dt, wind) {
  if (st.crashed) return;
  const spec = st.spec;
  /* controls: authority fades at low speed, like real airflow over surfaces */
  const authority = SR.clamp(st.speed / (spec.stall * 1.6), 0.25, 1.15);
  const pitchIn = input.pitch * authority;
  const rollIn = input.roll * authority * spec.turn;
  st.pitchRate = SR.lerp(st.pitchRate, pitchIn * 0.85, 1 - Math.exp(-dt * 4.5));
  st.rollRate = SR.lerp(st.rollRate, rollIn * 1.9, 1 - Math.exp(-dt * 3.6));
  st.roll += st.rollRate * dt;
  st.roll = SR.lerp(st.roll, SR.clamp(st.roll, -2.4, 2.4), 0.4);
  if (!input.roll) st.roll = SR.lerp(st.roll, 0, 1 - Math.exp(-dt * 0.55));
  st.pitch += st.pitchRate * dt;
  st.pitch = SR.clamp(st.pitch, -1.25, 1.25);
  /* coordinated turn: banked lift turns the nose; rudder adds slip */
  const liftFactor = SR.clamp(st.speed / spec.stall, 0, 2.2);
  const turnRate = -Math.tan(SR.clamp(st.roll, -1.2, 1.2)) * GRAVITY /
                   Math.max(st.speed, 18) * Math.min(liftFactor, 1.4);
  st.yawRate = turnRate + input.yaw * 0.32 * authority;
  st.yaw += st.yawRate * dt;
  st.gForce = 1 / Math.max(Math.cos(st.roll), 0.35) *
              (1 + Math.abs(st.pitchRate) * st.speed / 90);
  /* throttle + fuel burn */
  st.throttle = SR.clamp(st.throttle + input.throttle * dt * 0.55, 0, 1);
  if (st.fuel > 0) st.fuel = Math.max(0, st.fuel - dt * (0.0016 + st.throttle * 0.0042));
  const thrust = st.fuel > 0 ? st.throttle * spec.accel : 0;
  /* drag: parasite grows with speed^2, induced with bank, flap/gear add form drag */
  const flapDrag = st.flaps * 2.6, gearDrag = st.gearDown ? 1.5 : 0;
  const parasite = 0.00165 * st.speed * st.speed *
                   (spec.maxSpeed > 120 ? 0.55 : 1) + flapDrag + gearDrag;
  const induced = Math.abs(Math.sin(st.roll)) * 3.4 +
                  Math.max(0, st.pitch) * 4.2;
  const gravityAlongPath = -GRAVITY * Math.sin(st.pitch);
  st.speed += (thrust - parasite - induced + gravityAlongPath) * dt;
  st.speed = SR.clamp(st.speed, 0, spec.maxSpeed * 1.35);
  /* stall: below stall speed (raised by bank and lowered by flap) the wing
     lets go — nose drops, buffet shakes the frame, controls go mushy */
  const stallSpeed = spec.stall * (1 + Math.abs(Math.sin(st.roll)) * 0.35) *
                     (1 - st.flaps * 0.16);
  st.stalled = st.speed < stallSpeed && !st.onGround;
  st.shake = SR.lerp(st.shake, st.stalled ? 1 : 0, 1 - Math.exp(-dt * 5));
  if (st.stalled) {
    st.pitch = SR.lerp(st.pitch, -0.42, 1 - Math.exp(-dt * 1.7));
    st.roll += Math.sin(performance.now() * 0.011) * dt * 0.5;
  }
  /* velocity: along the nose, sinking when lift runs out, cushioned in
     ground effect within roughly a wingspan of the surface */
  const axes = flightAxes(st);
  const groundH = Math.max(terrainHeight(st.pos[0], st.pos[2]), 0);
  const agl = st.pos[1] - groundH;
  const liftRatio = SR.clamp((st.speed / stallSpeed) ** 2, 0, 1.25);
  let sink = (1 - Math.min(liftRatio, 1)) * 13;
  if (agl < 13 && sink > 0) sink *= 0.35 + 0.65 * (agl / 13);
  const vel = SR.vscale(axes.fwd, st.speed);
  vel[1] -= sink;
  vel[0] += wind[0]; vel[2] += wind[2];
  const prevY = st.pos[1];
  st.pos = SR.vadd(st.pos, SR.vscale(vel, dt));
  st.vspeed = dt > 0 ? (st.pos[1] - prevY) / dt : 0;
  st.propAngle += dt * (6 + st.throttle * 46) * (st.fuel > 0 ? 1 : 0.25);
  /* world bounds: gentle turn-back wall at the chart edge */
  const edge = WORLD_SIZE * 0.62;
  st.pos[0] = SR.clamp(st.pos[0], -edge, edge);
  st.pos[2] = SR.clamp(st.pos[2], -edge, edge);
  st.pos[1] = Math.min(st.pos[1], 2400);
  collideWithWorld(st, dt);
}

function collideWithWorld(st, dt) {
  const groundH = terrainHeight(st.pos[0], st.pos[2]);
  const surface = Math.max(groundH, 0);
  const belly = st.gearDown ? 2.45 : 1.15;
  st.onGround = false;
  if (st.pos[1] - belly <= surface) {
    const overWater = groundH < 0.5;
    const runwayDist = Math.hypot(st.pos[0] - RUNWAY.x, st.pos[2] - RUNWAY.z);
    const onRunway = runwayDist < 360 && Math.abs(st.pos[2] - RUNWAY.z) < 34;
    const gentle = st.vspeed > -6.5 && Math.abs(st.roll) < 0.42 &&
                   st.pitch > -0.24 && st.pitch < 0.34;
    if (overWater && st.speed > 26) {
      crash(st, "You ditched in the reef at " + Math.round(st.speed * 1.94) + " knots");
      return;
    }
    if (!gentle && st.speed > 24) {
      crash(st, overWater ? "You hit the water hard and cartwheeled"
                          : "You flew into the island flank");
      return;
    }
    if (!st.gearDown && !overWater && st.speed > 30) {
      crash(st, "Belly landing at speed — the airframe dug in");
      return;
    }
    /* touchdown: roll out, bleed speed, take damage if it was firm */
    if (st.vspeed < -3.4) st.hull = Math.max(0, st.hull - (-st.vspeed - 3.4) * 0.09);
    st.pos[1] = surface + belly;
    st.onGround = true;
    st.pitch = SR.lerp(st.pitch, 0.02, 1 - Math.exp(-dt * 6));
    st.roll = SR.lerp(st.roll, 0, 1 - Math.exp(-dt * 6));
    const rolling = st.throttle > 0.55 && st.fuel > 0 ? st.spec.accel * 0.5 : 0;
    st.speed = Math.max(0, st.speed + (rolling - 4.5 - st.speed * 0.05) * dt);
    if (st.hull <= 0) crash(st, "The landing gear collapsed on touchdown");
    st.landedOnRunway = onRunway && st.speed < 30;
  }
}
function crash(st, reason) {
  st.crashed = true;
  st.crashReason = reason;
  st.hull = 0;
  st.shake = 1.6;
}
