"use strict";
/* Solstice Reef — lit instruments: attitude ball, compass tape, reef chart
   minimap, speed/altitude tapes and the mission card. Canvas dials are
   redrawn each frame; the chart base is painted once from terrainHeight. */
const HUD = (() => {
  const el = id => document.getElementById(id);
  let chartBase = null;

  function paintChartBase() {
    chartBase = document.createElement("canvas");
    chartBase.width = chartBase.height = 188;
    const ctx = chartBase.getContext("2d");
    const N = 94, cell = 188 / N;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (i / (N - 1) - 0.5) * WORLD_SIZE * 0.86;
      const z = (j / (N - 1) - 0.5) * WORLD_SIZE * 0.86;
      const h = terrainHeight(x, z);
      ctx.fillStyle = h < -22 ? "#123a5c" : h < -4 ? "#1d6f8e" : h < 2 ? "#57b8a8"
        : h < 16 ? "#e3cf96" : h < 120 ? "#3f7d3c" : h < 300 ? "#2e5c33"
        : h < 470 ? "#6b5c48" : "#8a4a34";
      ctx.fillRect(i * cell, j * cell, cell + 1, cell + 1);
    }
    const toMap = (x, z) => [(x / (WORLD_SIZE * 0.86) + 0.5) * 188,
                             (z / (WORLD_SIZE * 0.86) + 0.5) * 188];
    ctx.fillStyle = "#f2f2ee";
    const [rx, ry] = toMap(RUNWAY.x, RUNWAY.z);
    ctx.save(); ctx.translate(rx, ry); ctx.fillRect(-11, -1.6, 22, 3.2); ctx.restore();
    ctx.fillStyle = "#ffd76a";
    ctx.font = "bold 9px sans-serif";
    ctx.fillText("09", rx - 12, ry - 5);
    const [vx, vy] = toMap(VOLCANO.x, VOLCANO.z);
    ctx.fillStyle = "#ff7a3c";
    ctx.beginPath(); ctx.arc(vx, vy, 3.4, 0, 7); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.fillText("MT EMBER", vx - 20, vy - 7);
  }

  function drawAttitude(st) {
    const cv = el("attitude"), ctx = cv.getContext("2d");
    const cx = 84, cy = 84, R = 80;
    ctx.clearRect(0, 0, 168, 168);
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(st.roll);
    const pitchPx = SR.clamp(st.pitch, -0.9, 0.9) * 95;
    ctx.translate(0, pitchPx);
    const sky = ctx.createLinearGradient(0, -R - 60, 0, 0);
    sky.addColorStop(0, "#2e7fd6"); sky.addColorStop(1, "#9fd4f5");
    ctx.fillStyle = sky; ctx.fillRect(-R - 40, -R - 90, (R + 40) * 2, R + 90);
    const gnd = ctx.createLinearGradient(0, 0, 0, R + 60);
    gnd.addColorStop(0, "#a9743f"); gnd.addColorStop(1, "#5e4020");
    ctx.fillStyle = gnd; ctx.fillRect(-R - 40, 0, (R + 40) * 2, R + 90);
    ctx.fillStyle = "#ffffff"; ctx.fillRect(-R - 40, -1.4, (R + 40) * 2, 2.8);
    ctx.strokeStyle = "rgba(255,255,255,0.85)"; ctx.lineWidth = 2;
    ctx.fillStyle = "#ffffff"; ctx.font = "bold 11px sans-serif"; ctx.textAlign = "center";
    for (const deg of [-30, -20, -10, 10, 20, 30]) {
      const y = -deg * 95 / 57.3, w = deg % 20 === 0 ? 34 : 20;
      ctx.beginPath(); ctx.moveTo(-w, y); ctx.lineTo(w, y); ctx.stroke();
      ctx.fillText(String(Math.abs(deg)), w + 14, y + 4);
      ctx.fillText(String(Math.abs(deg)), -w - 14, y + 4);
    }
    ctx.restore();
    /* fixed aircraft symbol + bank scale */
    ctx.strokeStyle = "#ffd76a"; ctx.lineWidth = 4; ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx - 44, cy); ctx.lineTo(cx - 14, cy); ctx.lineTo(cx - 14, cy + 9);
    ctx.moveTo(cx + 44, cy); ctx.lineTo(cx + 14, cy); ctx.lineTo(cx + 14, cy + 9);
    ctx.stroke();
    ctx.fillStyle = "#ffd76a";
    ctx.beginPath(); ctx.arc(cx, cy, 4, 0, 7); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.lineWidth = 2;
    for (const bank of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
      const a = SR.deg(bank - 90), len = bank % 30 === 0 ? 11 : 7;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (R - 2), cy + Math.sin(a) * (R - 2));
      ctx.lineTo(cx + Math.cos(a) * (R - 2 - len), cy + Math.sin(a) * (R - 2 - len));
      ctx.stroke();
    }
    const ba = -Math.PI / 2 - st.roll;
    ctx.fillStyle = "#ffd76a";
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ba) * (R - 15), cy + Math.sin(ba) * (R - 15));
    ctx.lineTo(cx + Math.cos(ba + 0.09) * (R - 26), cy + Math.sin(ba + 0.09) * (R - 26));
    ctx.lineTo(cx + Math.cos(ba - 0.09) * (R - 26), cy + Math.sin(ba - 0.09) * (R - 26));
    ctx.fill();
    ctx.strokeStyle = "rgba(140,210,255,0.65)"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(cx, cy, R - 1, 0, 7); ctx.stroke();
  }

  function drawCompass(st, target) {
    const cv = el("compass"), ctx = cv.getContext("2d");
    const W = 520, H = 44, hdg = headingDeg(st);
    ctx.clearRect(0, 0, W, H);
    const pxPerDeg = 3.4;
    ctx.textAlign = "center";
    for (let d = -80; d <= 80; d += 5) {
      const deg = SR.wrapDeg(Math.round((hdg + d) / 5) * 5);
      const x = W / 2 + (deg - hdg + 540) % 360 - 180;
      const px = W / 2 + ((deg - hdg + 540) % 360 - 180) * pxPerDeg;
      if (px < 6 || px > W - 6) continue;
      const major = deg % 30 === 0;
      ctx.strokeStyle = major ? "#ffffff" : "rgba(190,225,255,0.55)";
      ctx.lineWidth = major ? 2.4 : 1.2;
      ctx.beginPath(); ctx.moveTo(px, H - 6);
      ctx.lineTo(px, H - (major ? 20 : 13)); ctx.stroke();
      if (major) {
        const label = deg === 0 ? "N" : deg === 90 ? "E" : deg === 180 ? "S"
          : deg === 270 ? "W" : String(deg / 10).padStart(2, "0");
        ctx.fillStyle = deg % 90 === 0 ? "#ffd76a" : "#eaf4ff";
        ctx.font = "bold " + (deg % 90 === 0 ? 17 : 13) + "px sans-serif";
        ctx.fillText(label, px, 17);
      }
    }
    if (target) {
      const brg = SR.wrapDeg(Math.atan2(target.pos[0] - st.pos[0],
                                         -(target.pos[2] - st.pos[2])) * 180 / Math.PI);
      const rel = ((brg - hdg + 540) % 360) - 180;
      if (Math.abs(rel) < 74) {
        const px = W / 2 + rel * pxPerDeg;
        ctx.fillStyle = "#ffd76a";
        ctx.beginPath();
        ctx.moveTo(px, H - 4); ctx.lineTo(px - 7, H - 17); ctx.lineTo(px + 7, H - 17);
        ctx.fill();
      }
    }
    ctx.fillStyle = "#57d7ff";
    ctx.beginPath();
    ctx.moveTo(W / 2, 2); ctx.lineTo(W / 2 - 8, 13); ctx.lineTo(W / 2 + 8, 13);
    ctx.fill();
  }

  function drawMinimap(st, ms) {
    if (!chartBase) paintChartBase();
    const cv = el("minimap"), ctx = cv.getContext("2d");
    ctx.drawImage(chartBase, 0, 0);
    const toMap = (x, z) => [(x / (WORLD_SIZE * 0.86) + 0.5) * 188,
                             (z / (WORLD_SIZE * 0.86) + 0.5) * 188];
    if (ms && ms.def.id === "rings") {
      ms.rings.forEach((ring, i) => {
        const [x, y] = toMap(ring.pos[0], ring.pos[2]);
        ctx.strokeStyle = i < ms.ringIndex ? "rgba(87,255,215,0.5)"
          : i === ms.ringIndex ? "#ffd76a" : "rgba(255,255,255,0.75)";
        ctx.lineWidth = i === ms.ringIndex ? 2.6 : 1.6;
        ctx.beginPath(); ctx.arc(x, y, i === ms.ringIndex ? 6 : 4.4, 0, 7); ctx.stroke();
      });
    }
    const target = ms ? missionTarget(ms) : null;
    if (target) {
      const [tx, ty] = toMap(target.pos[0], target.pos[2]);
      ctx.fillStyle = "#ffd76a";
      ctx.save(); ctx.translate(tx, ty); ctx.rotate(Math.PI / 4);
      ctx.fillRect(-4.4, -4.4, 8.8, 8.8); ctx.restore();
    }
    const [px, py] = toMap(st.pos[0], st.pos[2]);
    ctx.save(); ctx.translate(px, py); ctx.rotate(-st.yaw);
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#0a2c44"; ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -9); ctx.lineTo(6.5, 7); ctx.lineTo(0, 3.6); ctx.lineTo(-6.5, 7);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = "rgba(140,210,255,0.5)"; ctx.lineWidth = 1.4;
    ctx.strokeRect(0.7, 0.7, 186.6, 186.6);
    ctx.fillStyle = "#ffffff"; ctx.font = "bold 11px sans-serif"; ctx.textAlign = "center";
    ctx.fillText("N", 94, 14);
  }

  function fmt(n) { return Math.round(n).toLocaleString("en-US"); }

  function update(st, ms, totalScore, best) {
    const knots = st.speed * 1.944;
    const altFt = st.pos[1] * 3.281;
    const groundFt = Math.max(terrainHeight(st.pos[0], st.pos[2]), 0) * 3.281;
    el("ias").textContent = fmt(knots);
    el("mach").textContent = "M " + (st.speed / 343).toFixed(2);
    el("ias-fill").style.width = SR.clamp(knots / 360 * 100, 0, 100) + "%";
    const fpm = st.vspeed * 196.85;
    el("vspeed").textContent = "VS " + (fpm >= 0 ? "+" : "") + fmt(fpm) + " FPM";
    el("alt").textContent = fmt(altFt);
    el("agl").textContent = "AGL " + fmt(Math.max(0, altFt - groundFt)) + " FT";
    el("alt-fill").style.width = SR.clamp(altFt / 8000 * 100, 0, 100) + "%";
    el("hdg").textContent = String(Math.round(headingDeg(st)) % 360).padStart(3, "0") + "°";
    el("thr-fill").style.width = (st.throttle * 100) + "%";
    el("thr-val").textContent = Math.round(st.throttle * 100) + "%";
    el("fuel-fill").style.width = (st.fuel * 100) + "%";
    el("fuel-val").textContent = Math.round(st.fuel * 100) + "%";
    el("hull-fill").style.width = (st.hull * 100) + "%";
    el("hull-val").textContent = Math.round(st.hull * 100) + "%";
    el("gear-light").textContent = st.gearDown ? "GEAR ▼ DOWN" : "GEAR ▲ UP";
    el("gear-light").style.color = st.gearDown ? "#57ffd7" : "#ffd9a0";
    el("flap-light").textContent = "FLAP " + Math.round(st.flaps * 30) + "°";
    if (ms) {
      el("mission-kicker").textContent = ms.def.kicker;
      el("mission-title").textContent = ms.def.title;
      el("mission-obj").textContent = missionObjectiveText(ms, st);
      el("mission-fill").style.width = (missionProgress(ms) * 100) + "%";
      const wind = ms.def.wind;
      const windFrom = SR.wrapDeg(Math.atan2(-wind[0], wind[2]) * 180 / Math.PI);
      el("wind-read").textContent = "WIND " + String(Math.round(windFrom)).padStart(3, "0") +
        "°/" + Math.round(Math.hypot(wind[0], wind[2]) * 1.944) + "KT";
      const mins = String(Math.floor(ms.elapsed / 60)).padStart(2, "0");
      const secs = String(Math.floor(ms.elapsed % 60)).padStart(2, "0");
      el("timer").textContent = mins + ":" + secs;
    }
    el("score").textContent = fmt(totalScore);
    el("best").textContent = fmt(best);
    const warn = el("warn");
    if (st.stalled) { warn.textContent = "STALL"; warn.classList.remove("hidden"); }
    else if (st.fuel < 0.14 && st.fuel > 0) {
      warn.textContent = "LOW FUEL"; warn.classList.remove("hidden");
    } else if (st.fuel <= 0) {
      warn.textContent = "ENGINE OUT"; warn.classList.remove("hidden");
    } else warn.classList.add("hidden");
    drawAttitude(st);
    drawCompass(st, ms ? missionTarget(ms) : null);
    drawMinimap(st, ms);
  }
  return { update };
})();
