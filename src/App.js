// App.jsx
import React, { useRef, useEffect, useState } from "react";

export default function App() {
  const canvasRef = useRef(null);
  const rafRef = useRef(null);
  const lastRef = useRef(null);

  // simulation parameters (tweak dt if you want more accuracy)
  const [running, setRunning] = useState(true);
  const [solver, setSolver] = useState("rk4"); // "rk4" or "euler"
  const [dt, setDt] = useState(0.01);
  const [timeRate, setTimeRate] = useState(1.0);
  const [g, setG] = useState(9.8);
  const [m1, setM1] = useState(2.0);
  const [m2, setM2] = useState(2.0);
  const [L1, setL1] = useState(1.0);
  const [L2, setL2] = useState(1.0);
  const [damping, setDamping] = useState(0.0);
  const [showEnergy, setShowEnergy] = useState(false);
  const [bg, setBg] = useState("light"); // "light" | "dark"
  const [trailOn, setTrailOn] = useState(true);

  // state: angles (radians) and angular velocities (rad/s)
  const stateRef = useRef({
    t1: Math.PI / 2 - 0.2,
    w1: 0,
    t2: Math.PI / 2 + 0.6,
    w2: 0,
    time: 0,
  });

  const viewRef = useRef({ scale: 200, offsetX: 0, offsetY: 0 }); // px per meter
  const trailRef = useRef([]);
  const seriesRef = useRef([]);
  const dragRef = useRef({ dragging: false, which: null });
  const presets = [
    { name: "Default", t1: Math.PI / 2 - 0.2, w1: 0, t2: Math.PI / 2 + 0.6, w2: 0 },
    { name: "Symmetric", t1: Math.PI / 2, w1: 0, t2: Math.PI / 2, w2: 0 },
    { name: "Chaotic", t1: Math.PI / 2, w1: 0, t2: Math.PI / 2 + 0.001, w2: 0 },
  ];

  // ---------- Physics ----------
  // using delta = t1 - t2 (common form)
  function derivatives(s) {
    const { t1, w1, t2, w2 } = s;
    const delta = t1 - t2;
    let denom = 2 * m1 + m2 - m2 * Math.cos(2 * delta);
    if (Math.abs(denom) < 1e-6) denom = denom < 0 ? -1e-6 : 1e-6;

    const a1 =
      (
        -g * (2 * m1 + m2) * Math.sin(t1)
        - m2 * g * Math.sin(t1 - 2 * t2)
        - 2 * Math.sin(delta) * m2 * (w2 * w2 * L2 + w1 * w1 * L1 * Math.cos(delta))
      ) / (L1 * denom);

    const a2 =
      (
        2 * Math.sin(delta) *
        (w1 * w1 * L1 * (m1 + m2) + g * (m1 + m2) * Math.cos(t1) + w2 * w2 * L2 * m2 * Math.cos(delta))
      ) / (L2 * denom);

    return { dt1: w1, dw1: a1 - damping * w1, dt2: w2, dw2: a2 - damping * w2 };
  }

  function rk4Step(s, h) {
    const k1 = derivatives(s);
    const s2 = {
      t1: s.t1 + 0.5 * h * k1.dt1,
      w1: s.w1 + 0.5 * h * k1.dw1,
      t2: s.t2 + 0.5 * h * k1.dt2,
      w2: s.w2 + 0.5 * h * k1.dw2,
    };
    const k2 = derivatives(s2);
    const s3 = {
      t1: s.t1 + 0.5 * h * k2.dt1,
      w1: s.w1 + 0.5 * h * k2.dw1,
      t2: s.t2 + 0.5 * h * k2.dt2,
      w2: s.w2 + 0.5 * h * k2.dw2,
    };
    const k3 = derivatives(s3);
    const s4 = {
      t1: s.t1 + h * k3.dt1,
      w1: s.w1 + h * k3.dw1,
      t2: s.t2 + h * k3.dt2,
      w2: s.w2 + h * k3.dw2,
    };
    const k4 = derivatives(s4);

    return {
      t1: s.t1 + (h / 6) * (k1.dt1 + 2 * k2.dt1 + 2 * k3.dt1 + k4.dt1),
      w1: s.w1 + (h / 6) * (k1.dw1 + 2 * k2.dw1 + 2 * k3.dw1 + k4.dw1),
      t2: s.t2 + (h / 6) * (k1.dt2 + 2 * k2.dt2 + 2 * k3.dt2 + k4.dt2),
      w2: s.w2 + (h / 6) * (k1.dw2 + 2 * k2.dw2 + 2 * k3.dw2 + k4.dw2),
    };
  }

  function eulerStep(s, h) {
    const d = derivatives(s);
    return {
      t1: s.t1 + d.dt1 * h,
      w1: s.w1 + d.dw1 * h,
      t2: s.t2 + d.dt2 * h,
      w2: s.w2 + d.dw2 * h,
    };
  }

  // integrate one sim step (h in seconds)
  function step(h) {
    let s = stateRef.current;
    s = solver === "euler" ? eulerStep(s, h) : rk4Step(s, h);
    s.time = (s.time || 0) + h;
    stateRef.current = s;

    // update trail (bob2 screen coords)
    if (trailOn) addTrailPoint(s);
    seriesRef.current.push({ t: s.time, v: s.t2 });
    if (seriesRef.current.length > 400) seriesRef.current.shift();
  }

  function addTrailPoint(s) {
    const origin = getOrigin();
    const scale = viewRef.current.scale;
    const x1 = origin.x + scale * (L1 * Math.sin(s.t1));
    const y1 = origin.y + scale * (L1 * Math.cos(s.t1));
    const x2 = x1 + scale * (L2 * Math.sin(s.t2));
    const y2 = y1 + scale * (L2 * Math.cos(s.t2));
    trailRef.current.push({ x: x2, y: y2, t: Date.now() / 1000 });
    if (trailRef.current.length > 2000) trailRef.current.shift();
  }

  // energy
  function energy(s = stateRef.current) {
    const { t1, w1, t2, w2 } = s;
    const y1 = -L1 * Math.cos(t1);
    const y2 = y1 - L2 * Math.cos(t2);
    const potential = m1 * g * y1 + m2 * g * y2;
    const v1sq = (L1 * w1) * (L1 * w1);
    const v2sq = (L1 * w1) * (L1 * w1) + (L2 * w2) * (L2 * w2) + 2 * L1 * L2 * w1 * w2 * Math.cos(t1 - t2);
    const kinetic = 0.5 * m1 * v1sq + 0.5 * m2 * v2sq;
    return { potential, kinetic, total: potential + kinetic };
  }

  // ---------- Drawing ----------
  function getOrigin() {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 300, y: 140 };
    const r = canvas.getBoundingClientRect();
    return { x: r.width / 2 + viewRef.current.offsetX, y: 120 + viewRef.current.offsetY };
  }

  function draw() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const DPR = window.devicePixelRatio || 1;
    canvas.width = canvas.clientWidth * DPR;
    canvas.height = canvas.clientHeight * DPR;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

    // background
    ctx.fillStyle = bg === "light" ? "#ffffff" : "#071428";
    ctx.fillRect(0, 0, canvas.clientWidth, canvas.clientHeight);

    const origin = getOrigin();
    const scale = viewRef.current.scale;
    const s = stateRef.current;

    const x1 = origin.x + scale * (L1 * Math.sin(s.t1));
    const y1 = origin.y + scale * (L1 * Math.cos(s.t1));
    const x2 = x1 + scale * (L2 * Math.sin(s.t2));
    const y2 = y1 + scale * (L2 * Math.cos(s.t2));

    // trail
    if (trailOn && trailRef.current.length > 1) {
      for (let i = 1; i < trailRef.current.length; i++) {
        const p0 = trailRef.current[i - 1];
        const p1 = trailRef.current[i];
        const alpha = Math.max(0.02, 1 - i / (trailRef.current.length + 0.0));
        ctx.strokeStyle = `rgba(60,130,200,${alpha})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
    }

    // rods
    ctx.strokeStyle = bg === "light" ? "#111827" : "#e6eef8";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(origin.x, origin.y);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // bobs
    ctx.fillStyle = "#f97316";
    ctx.beginPath();
    ctx.arc(x1, y1, Math.max(6, Math.sqrt(m1) * 3), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#60a5fa";
    ctx.beginPath();
    ctx.arc(x2, y2, Math.max(6, Math.sqrt(m2) * 3), 0, Math.PI * 2);
    ctx.fill();

    // pivot
    ctx.fillStyle = bg === "light" ? "#000" : "#fff";
    ctx.beginPath();
    ctx.arc(origin.x, origin.y, 4, 0, Math.PI * 2);
    ctx.fill();

    // info
    ctx.fillStyle = bg === "light" ? "#111827" : "#e6eef8";
    ctx.font = "12px monospace";
    if (showEnergy) {
      const E = energy();
      ctx.fillText(`E: ${E.total.toFixed(3)} J`, 10, 16);
      ctx.fillText(`K: ${E.kinetic.toFixed(3)} J`, 10, 32);
      ctx.fillText(`U: ${E.potential.toFixed(3)} J`, 10, 48);
    } else {
      ctx.fillText(`t = ${s.time.toFixed(2)} s`, 10, 16);
    }

    // small series graph for t2 angle bottom-right
    const gw = 200, gh = 80;
    ctx.save();
    ctx.translate(canvas.clientWidth - gw - 10, canvas.clientHeight - gh - 10);
    ctx.fillStyle = bg === "light" ? "#f9fafb" : "#021224";
    ctx.fillRect(0, 0, gw, gh);
    ctx.strokeStyle = bg === "light" ? "#374151" : "#8fa9c7";
    ctx.strokeRect(0, 0, gw, gh);
    const series = seriesRef.current;
    if (series.length > 1) {
      let min = Infinity, max = -Infinity;
      for (const p of series) { min = Math.min(min, p.v); max = Math.max(max, p.v); }
      if (!isFinite(min)) { min = -1; max = 1; }
      if (Math.abs(max - min) < 1e-3) { max = min + 0.5; min = min - 0.5; }
      ctx.beginPath();
      for (let i = 0; i < series.length; i++) {
        const x = (i / (series.length - 1)) * (gw - 8) + 4;
        const y = gh - 4 - ((series[i].v - min) / (max - min)) * (gh - 8);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = "#ff8a65";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---------- Animation ----------
  useEffect(() => {
    function loop(now) {
      if (!lastRef.current) lastRef.current = now;
      const elapsedMs = now - lastRef.current;
      lastRef.current = now;

      if (running) {
        const simDt = dt * timeRate;
        // cap elapsed to avoid huge steps on tab switch
        const safeElapsed = Math.min(elapsedMs, 120);
        let steps = Math.max(1, Math.ceil((safeElapsed / 1000) / simDt));
        steps = Math.min(10, steps);
        for (let i = 0; i < steps; i++) step(simDt);
      }
      draw();
      rafRef.current = requestAnimationFrame(loop);
    }
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, dt, solver, timeRate, m1, m2, L1, L2, g, damping, bg, showEnergy, trailOn]);

  // ---------- Mouse / touch (drag bobs & pan & zoom) ----------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let last = null;
    function localPos(e) {
      const rect = canvas.getBoundingClientRect();
      const cx = e.touches ? e.touches[0].clientX : e.clientX;
      const cy = e.touches ? e.touches[0].clientY : e.clientY;
      return { x: cx - rect.left, y: cy - rect.top };
    }
    function down(e) {
      const p = localPos(e);
      last = p;
      const origin = getOrigin();
      const scale = viewRef.current.scale;
      const s = stateRef.current;
      const x1 = origin.x + scale * (L1 * Math.sin(s.t1));
      const y1 = origin.y + scale * (L1 * Math.cos(s.t1));
      const x2 = x1 + scale * (L2 * Math.sin(s.t2));
      const y2 = y1 + scale * (L2 * Math.cos(s.t2));
      const d1 = Math.hypot(p.x - x1, p.y - y1);
      const d2 = Math.hypot(p.x - x2, p.y - y2);
      if (d1 < 20) { dragRef.current = { dragging: true, which: 1 }; }
      else if (d2 < 20) { dragRef.current = { dragging: true, which: 2 }; }
      else { dragRef.current = { dragging: true, which: "pan" }; }
      e.preventDefault?.();
    }
    function move(e) {
      if (!dragRef.current.dragging) return;
      const p = localPos(e);
      const dx = p.x - (last?.x ?? p.x);
      const dy = p.y - (last?.y ?? p.y);
      last = p;
      if (dragRef.current.which === "pan") {
        viewRef.current.offsetX += dx;
        viewRef.current.offsetY += dy;
      } else if (dragRef.current.which === 1) {
        const origin = getOrigin();
        const px = p.x - origin.x;
        const py = p.y - origin.y;
        const angle = Math.atan2(px, py);
        stateRef.current = { ...stateRef.current, t1: angle, w1: 0 };
      } else if (dragRef.current.which === 2) {
        const origin = getOrigin();
        const s = stateRef.current;
        const x1 = origin.x + viewRef.current.scale * (L1 * Math.sin(s.t1));
        const y1 = origin.y + viewRef.current.scale * (L1 * Math.cos(s.t1));
        const rx = p.x - x1;
        const ry = p.y - y1;
        const angle2 = Math.atan2(rx, ry);
        stateRef.current = { ...stateRef.current, t2: angle2, w2: 0 };
      }
      e.preventDefault?.();
    }
    function up() {
      dragRef.current = { dragging: false, which: null };
    }
    function wheel(e) {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const factor = Math.sign(e.deltaY) > 0 ? 0.9 : 1.1;
      const old = viewRef.current.scale;
      const neo = Math.max(80, Math.min(600, old * factor));
      const ox = viewRef.current.offsetX, oy = viewRef.current.offsetY;
      viewRef.current.offsetX = mx + (ox - mx) * (neo / old);
      viewRef.current.offsetY = my + (oy - my) * (neo / old);
      viewRef.current.scale = neo;
      e.preventDefault();
    }

    canvas.addEventListener("mousedown", down);
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    canvas.addEventListener("touchstart", down, { passive: false });
    window.addEventListener("touchmove", move, { passive: false });
    window.addEventListener("touchend", up);
    canvas.addEventListener("wheel", wheel, { passive: false });

    return () => {
      canvas.removeEventListener("mousedown", down);
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      canvas.removeEventListener("touchstart", down);
      window.removeEventListener("touchmove", move);
      window.removeEventListener("touchend", up);
      canvas.removeEventListener("wheel", wheel);
    };
  }, [L1, L2]);

  // ---------- Utilities ----------
  function reset() {
    stateRef.current = { t1: Math.PI / 2 - 0.2, w1: 0, t2: Math.PI / 2 + 0.6, w2: 0, time: 0 };
    trailRef.current = [];
    seriesRef.current = [];
  }
  function exportPNG() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url; a.download = "double-pendulum.png"; a.click();
  }

  // init trail
  useEffect(() => { addTrailPoint(stateRef.current); }, []);

  // ---------- UI ----------
  return (
    <div style={{ fontFamily: "system-ui, sans-serif", padding: 12, background: bg === "light" ? "#f3f4f6" : "#041426", color: bg === "light" ? "#111827" : "#e6eef8", minHeight: "100vh" }}>
      <div style={{ maxWidth: 1100, margin: "0 auto", display: "grid", gridTemplateColumns: "2fr 1fr", gap: 12 }}>
        <div style={{ background: bg === "light" ? "#fff" : "#071428", borderRadius: 12, padding: 8, boxShadow: "0 6px 18px rgba(2,6,23,0.2)" }}>
          <div style={{ height: 520, borderRadius: 8, overflow: "hidden", border: "1px solid rgba(0,0,0,0.06)" }}>
            <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8 }}>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => setRunning(r => !r)} style={btn}>{running ? "Pause" : "Run"}</button>
              <button onClick={reset} style={btn}>Reset</button>
              <button onClick={exportPNG} style={btn}>Export PNG</button>
              <button onClick={() => { trailRef.current = []; }} style={btn}>Clear Trail</button>
            </div>
            <div style={{ fontFamily: "monospace", fontSize: 13 }}>{`t = ${stateRef.current.time.toFixed(2)} s`}</div>
          </div>
        </div>

        <div style={{ background: "transparent" }}>
          <h3 style={{ margin: 0, marginBottom: 8 }}>Double Pendulum Controls</h3>
          <div style={{ display: "grid", gap: 8 }}>
            <label>Solver:
              <select value={solver} onChange={e => setSolver(e.target.value)} style={{ marginLeft: 8 }}>
                <option value="rk4">RK4</option>
                <option value="euler">Euler</option>
              </select>
            </label>

            <label>rod-1 length: {L1.toFixed(2)} m
              <input type="range" min="0.5" max="2.5" step="0.01" value={L1} onChange={e => setL1(parseFloat(e.target.value))} style={{ width: "100%" }} />
            </label>

            <label>rod-2 length: {L2.toFixed(2)} m
              <input type="range" min="0.5" max="2.5" step="0.01" value={L2} onChange={e => setL2(parseFloat(e.target.value))} style={{ width: "100%" }} />
            </label>

            <label>mass-1: {m1.toFixed(2)}
              <input type="range" min="0.1" max="10" step="0.1" value={m1} onChange={e => setM1(parseFloat(e.target.value))} style={{ width: "100%" }} />
            </label>

            <label>mass-2: {m2.toFixed(2)}
              <input type="range" min="0.1" max="10" step="0.1" value={m2} onChange={e => setM2(parseFloat(e.target.value))} style={{ width: "100%" }} />
            </label>

            <label>gravity: {g.toFixed(2)}
              <input type="range" min="0" max="20" step="0.1" value={g} onChange={e => setG(parseFloat(e.target.value))} style={{ width: "100%" }} />
            </label>

            <label>time step (dt): {dt.toFixed(3)} s
              <input type="range" min="0.005" max="0.03" step="0.001" value={dt} onChange={e => setDt(parseFloat(e.target.value))} style={{ width: "100%" }} />
            </label>

            <label>time rate: {timeRate.toFixed(2)}x
              <input type="range" min="0.1" max="3" step="0.05" value={timeRate} onChange={e => setTimeRate(parseFloat(e.target.value))} style={{ width: "100%" }} />
            </label>

            <label><input type="checkbox" checked={showEnergy} onChange={e => setShowEnergy(e.target.checked)} /> show energy</label>
            <label><input type="checkbox" checked={trailOn} onChange={e => setTrailOn(e.target.checked)} /> show trail</label>
            <label><input type="checkbox" checked={bg === "dark"} onChange={() => setBg(b => b === "light" ? "dark" : "light")} /> dark background</label>

            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {presets.map((p, i) => (
                <button key={i} onClick={() => { stateRef.current = { ...p, time: 0 }; trailRef.current = []; seriesRef.current = []; }} style={smallBtn}>{p.name}</button>
              ))}
              <button onClick={() => { stateRef.current.w1 += 1; }} style={smallBtn}>Kick 1</button>
              <button onClick={() => { stateRef.current.w2 += 1; }} style={smallBtn}>Kick 2</button>
            </div>
          </div>
        </div>
      </div>{/* Footer */}
    <div style={{ marginTop: '30px', textAlign: 'center', color: '#777' }}>
      &copy; 2025 MS Corporation — All Rights Reserved.
    </div>
    </div>
     
  );
}

// styles
const btn = { background: "#0ea5e9", color: "#fff", border: "none", padding: "6px 10px", borderRadius: 8, cursor: "pointer" };
const smallBtn = { background: "#64748b", color: "#fff", border: "none", padding: "6px 8px", borderRadius: 6, cursor: "pointer" };
