(() => {
  'use strict';

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const BG = '#04111d';
  const K = 9;
  const TAU = Math.PI * 2;
  const smooth = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* colour ramp: navy-blue to gold */
  const stops = [
    [86, 132, 205, 0.46],
    [150, 186, 238, 0.66],
    [218, 226, 240, 0.82],
    [234, 170, 0, 0.95],
    [255, 226, 140, 1.0]
  ];
  const ramp = [];
  for (let k = 0; k < K; k++) {
    const t = (k / (K - 1)) * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(t));
    const f = t - i;
    const c = stops[i].map((v, j) => v + (stops[i + 1][j] - v) * f);
    ramp.push('rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + c[3].toFixed(2) + ')');
  }
  const bucketOf = v => (v < 0.02 ? 0 : clamp(Math.floor(v * (K - 1) * 0.9) + 1, 0, K - 1));

  function createField(cv, host) {
    const ctx = cv.getContext('2d', { alpha: false });
    let W = 0, H = 0, DPR = 1, S = 20, rh = 17, cols = 0, rows = 0, N = 0, B = 0;
    let x, y, vx, vy, x0, y0, fx, fy, fixed, heat;
    let ba, bb, bL, bL0, bThr, bThr0, bBroken, bBucket, bLen;
    let broken = 0, peak = 0, frames = 0;
    let pT = 0, pE = 0;
    let sc = null, scName = '';
    let switching = false, visible = true, running = true;
    let auto = null;
    const mouse = { x: -9999, y: -9999, last: -1e9, inside: false };
    const self = { hud: null };

    /* ---------- lattice ---------- */
    function buildLattice() {
      S = Math.max(15, Math.min(26, W / 64));
      rh = S * 0.8660254;
      cols = Math.ceil(W / S) + 3; rows = Math.ceil(H / rh) + 3;
      N = cols * rows;
      x = new Float32Array(N); y = new Float32Array(N);
      vx = new Float32Array(N); vy = new Float32Array(N);
      x0 = new Float32Array(N); y0 = new Float32Array(N);
      fx = new Float32Array(N); fy = new Float32Array(N);
      heat = new Float32Array(N); fixed = new Uint8Array(N);
      const r1 = rng(11);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c;
          x0[i] = (c - 1) * S + ((r & 1) ? S / 2 : 0) + (r1() - 0.5) * S * 0.26;
          y0[i] = (r - 1) * rh + (r1() - 0.5) * S * 0.26;
        }
      }
      const A = [], Bn = [];
      const link = (a, b) => { A.push(a); Bn.push(b); };
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c;
          if (c + 1 < cols) link(i, i + 1);
          if (r + 1 < rows) {
            if ((r & 1) === 0) { if (c > 0) link(i, i + cols - 1); link(i, i + cols); }
            else { link(i, i + cols); if (c + 1 < cols) link(i, i + cols + 1); }
          }
        }
      }
      B = A.length;
      ba = Int32Array.from(A); bb = Int32Array.from(Bn);
      bL = new Float32Array(B); bL0 = new Float32Array(B);
      bThr = new Float32Array(B); bThr0 = new Float32Array(B);
      bBroken = new Uint8Array(B); bBucket = new Int8Array(B); bLen = new Float32Array(B);
      const r2 = rng(23);
      for (let b = 0; b < B; b++) {
        bL0[b] = Math.hypot(x0[ba[b]] - x0[bb[b]], y0[ba[b]] - y0[bb[b]]);
        bThr0[b] = 1.11 * (1 + (r2() - 0.5) * 0.04);
      }
    }

    function latticeReset() {
      for (let i = 0; i < N; i++) { x[i] = x0[i]; y[i] = y0[i]; vx[i] = vy[i] = 0; heat[i] = 0; fixed[i] = 0; }
      for (let b = 0; b < B; b++) { bBroken[b] = 0; bL[b] = bL0[b]; bThr[b] = bThr0[b]; }
      broken = 0; peak = 0;
    }

    function probe(strength, R) {
      if (!mouse.inside) return;
      const R2 = R * R;
      for (let i = 0; i < N; i++) {
        if (fixed[i] === 3) continue;
        const dx = x[i] - mouse.x, dy = y[i] - mouse.y, d2 = dx * dx + dy * dy;
        if (d2 < R2 && d2 > 1) {
          const d = Math.sqrt(d2), w = 1 - d / R, f = strength * w * w;
          fx[i] += (dx / d) * f; fy[i] += (dy / d) * f;
        }
      }
    }

    function springs(k, breakable) {
      for (let b = 0; b < B; b++) {
        if (bBroken[b]) continue;
        const a = ba[b], c = bb[b];
        const dx = x[c] - x[a], dy = y[c] - y[a];
        const d = Math.sqrt(dx * dx + dy * dy) || 1e-6;
        const L = bL[b], st = d / L;
        bLen[b] = d;
        if (breakable && st > bThr[b]) { bBroken[b] = 1; broken++; heat[a] = 1; heat[c] = 1; continue; }
        const f = k * (d - L), ux = dx / d * f, uy = dy / d * f;
        fx[a] += ux; fy[a] += uy; fx[c] -= ux; fy[c] -= uy;
        if (st > peak) peak = st;
      }
    }

    function integrate(damp) {
      for (let i = 0; i < N; i++) {
        const f = fixed[i];
        if (f & 1) vx[i] = 0; else { vx[i] = (vx[i] + fx[i]) * damp; x[i] += vx[i]; }
        if (f & 2) vy[i] = 0; else { vy[i] = (vy[i] + fy[i]) * damp; y[i] += vy[i]; }
      }
    }

    function drawLattice(vf) {
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);
      for (let b = 0; b < B; b++) {
        if (bBroken[b]) { bBucket[b] = -1; continue; }
        const a = ba[b], c = bb[b];
        const st = Math.hypot(x[c] - x[a], y[c] - y[a]) / bL[b];
        bBucket[b] = bucketOf(vf(b, st));
      }
      for (let k = 0; k < K; k++) {
        ctx.beginPath();
        let any = false;
        for (let b = 0; b < B; b++) {
          if (bBucket[b] !== k) continue;
          ctx.moveTo(x[ba[b]], y[ba[b]]); ctx.lineTo(x[bb[b]], y[bb[b]]); any = true;
        }
        if (!any) continue;
        ctx.strokeStyle = ramp[k]; ctx.lineWidth = 1; ctx.stroke();
      }
    }

    function drawHeat() {
      for (let i = 0; i < N; i++) {
        const h = heat[i];
        if (h < 0.06) continue;
        ctx.fillStyle = 'rgba(255,214,90,' + (h * 0.9).toFixed(2) + ')';
        ctx.beginPath(); ctx.arc(x[i], y[i], 1.2 + h * 3.2, 0, TAU); ctx.fill();
      }
      for (let i = 0; i < N; i++) heat[i] *= 0.955;
    }

    const fmt = n => n.toLocaleString('en-US');

    /* ---------- tissue colony (growth) ---------- */
    let cn = 0, CMAX = 0, Rc = 8, maxCells = 0, gcx = 0, gcy = 0, gcell = 16, gw = 0, gh = 0, np = 0;
    let cX, cY, cR, cPr, cG, gHead, gNext, pA, pB, pO;
    let rg = rng(5);
    function colonyAlloc() {
      const m = Math.min(W, H);
      Rc = clamp(m / 88, 6, 11);
      maxCells = Math.floor(0.92 * Math.pow(0.3 * m, 2) / (Rc * Rc));
      CMAX = maxCells + 16;
      cX = new Float32Array(CMAX); cY = new Float32Array(CMAX); cR = new Float32Array(CMAX);
      cPr = new Float32Array(CMAX); cG = new Float32Array(CMAX);
      pA = new Int32Array(CMAX * 6); pB = new Int32Array(CMAX * 6); pO = new Float32Array(CMAX * 6);
      gcell = Rc * 2.1; gw = Math.ceil(W / gcell) + 3; gh = Math.ceil(H / gcell) + 3;
      gHead = new Int32Array(gw * gh); gNext = new Int32Array(CMAX);
      gcx = W * 0.68; gcy = H * 0.4;
    }
    function addCell(px, py, r) {
      if (cn >= CMAX) return;
      cX[cn] = px; cY[cn] = py; cR[cn] = r; cPr[cn] = 0; cG[cn] = 0.7 + rg() * 0.6; cn++;
    }
    function divide(i) {
      const a = rg() * TAU, d = Rc * 0.45, nr = Rc * 0.74;
      cR[i] = nr;
      addCell(cX[i] + Math.cos(a) * d, cY[i] + Math.sin(a) * d, nr);
      cX[i] -= Math.cos(a) * d; cY[i] -= Math.sin(a) * d;
    }
    function colonyInit() {
      rg = rng(5); cn = 0; np = 0; peak = 0;
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU;
        addCell(gcx + Math.cos(a) * Rc * 1.1, gcy + Math.sin(a) * Rc * 1.1, Rc);
      }
    }
    function colonyStep(p) {
      const target = 6 + Math.floor(smooth(p) * (maxCells - 6));
      for (let i = 0; i < cn; i++) if (cR[i] < Rc) cR[i] = Math.min(Rc, cR[i] + 0.035 * Rc * cG[i]);
      let tries = 0, made = 0;
      while (cn < target && made < 3 && tries < 50) {
        tries++;
        const i = (rg() * cn) | 0;
        if (cR[i] >= Rc * 0.97) { divide(i); made++; }
      }
      for (let i = 0; i < cn; i++) { cX[i] += (gcx - cX[i]) * 0.0005; cY[i] += (gcy - cY[i]) * 0.0005; }
      for (let it = 0; it < 3; it++) {
        gHead.fill(-1);
        for (let i = 0; i < cn; i++) {
          const gx = clamp((cX[i] / gcell + 1) | 0, 0, gw - 1), gy = clamp((cY[i] / gcell + 1) | 0, 0, gh - 1);
          const g = gy * gw + gx; gNext[i] = gHead[g]; gHead[g] = i;
        }
        for (let i = 0; i < cn; i++) cPr[i] = 0;
        np = 0;
        for (let i = 0; i < cn; i++) {
          const gx = clamp((cX[i] / gcell + 1) | 0, 0, gw - 1), gy = clamp((cY[i] / gcell + 1) | 0, 0, gh - 1);
          for (let oy = -1; oy <= 1; oy++) {
            const yy = gy + oy; if (yy < 0 || yy >= gh) continue;
            for (let ox = -1; ox <= 1; ox++) {
              const xx = gx + ox; if (xx < 0 || xx >= gw) continue;
              let j = gHead[yy * gw + xx];
              while (j !== -1) {
                if (j > i) {
                  const dx = cX[j] - cX[i], dy = cY[j] - cY[i];
                  const rr = cR[i] + cR[j], d2 = dx * dx + dy * dy;
                  if (d2 < rr * rr && d2 > 1e-6) {
                    const d = Math.sqrt(d2), ov = rr - d, m = ov * 0.3 / d;
                    cX[i] -= dx * m; cY[i] -= dy * m; cX[j] += dx * m; cY[j] += dy * m;
                    cPr[i] += ov / Rc; cPr[j] += ov / Rc;
                    if (np < pA.length) { pA[np] = i; pB[np] = j; pO[np] = ov / Rc; np++; }
                  }
                }
                j = gNext[j];
              }
            }
          }
        }
      }
      peak = 0;
      for (let i = 0; i < cn; i++) if (cPr[i] > peak) peak = cPr[i];
    }
    function colonyDraw() {
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(70,110,180,0.10)';
      ctx.beginPath();
      for (let i = 0; i < cn; i++) { ctx.moveTo(cX[i] + cR[i], cY[i]); ctx.arc(cX[i], cY[i], cR[i], 0, TAU); }
      ctx.fill();
      for (let k = 0; k < K; k++) {
        ctx.beginPath(); let any = false;
        for (let i = 0; i < cn; i++) {
          if (bucketOf(cPr[i] / 3.2) !== k) continue;
          ctx.moveTo(cX[i] + cR[i] * 0.92, cY[i]); ctx.arc(cX[i], cY[i], cR[i] * 0.92, 0, TAU); any = true;
        }
        if (!any) continue;
        ctx.strokeStyle = ramp[k]; ctx.lineWidth = 1; ctx.globalAlpha = 0.55; ctx.stroke(); ctx.globalAlpha = 1;
      }
      for (let k = 0; k < K; k++) {
        ctx.beginPath(); let any = false;
        for (let n = 0; n < np; n++) {
          if (bucketOf(pO[n] / 0.7) !== k) continue;
          ctx.moveTo(cX[pA[n]], cY[pA[n]]); ctx.lineTo(cX[pB[n]], cY[pB[n]]); any = true;
        }
        if (!any) continue;
        ctx.strokeStyle = ramp[k]; ctx.lineWidth = 1.2; ctx.stroke();
      }
    }

    /* ---------- artery wall: growth, fibre remodeling, residual stress ---------- */
    /* A thick-walled tube thickens as it grows. Growth changes the stress-free shape, so the
       closed ring is residually stressed (inner wall compressed, outer wall stretched). Cutting
       the wall releases that stress and the ring springs open by its opening angle. */
    let aG = 0, aS = 0, aCut = 0;
    const ALPHA = 2.1, BETA0 = 1.05;
    /* fibres hold their angle while the wall thickens, then swing toward the circumferential direction */
    const fibreAngle = () => BETA0 * (1 - 0.88 * smooth(clamp((aG - 0.25) / 0.75, 0, 1)));
    /* residual-stress colours: compression cyan-blue, tension amber, stress-free muted slate */
    const lamColor = (l, a) => {
      const q = clamp((l - 1) / (l < 1 ? 0.12 : 0.06), -1, 1), c0 = [96, 112, 136];
      const c1 = q < 0 ? [64, 170, 255] : [255, 160, 40], m = Math.pow(Math.abs(q), 0.75);
      return 'rgba(' + ((c0[0] + (c1[0] - c0[0]) * m) | 0) + ',' + ((c0[1] + (c1[1] - c0[1]) * m) | 0) + ',' + ((c0[2] + (c1[2] - c0[2]) * m) | 0) + ',' + a + ')';
    };
    function arteryGeom() {
      const th = smooth(aG), Ri = 1, t = 0.34 + 0.84 * th, Ro = Ri + t, Rm = (Ri + Ro) / 2;
      const al = ALPHA * (0.12 + 0.88 * th), psi1 = TAU - al, f1 = TAU / psi1;
      const rho1i2 = Math.pow(Rm * f1, 2) - (Rm * Rm - Ri * Ri) * f1;
      const psi = TAU - al * aS, f = TAU / psi;
      const rhoi2 = Math.pow(Rm * f, 2) - (Rm * Rm - Ri * Ri) * f;
      const rho = R => Math.sqrt(Math.max(1e-6, rhoi2 + (R * R - Ri * Ri) * f));
      const lam = R => (rho(R) * psi) / (Math.sqrt(Math.max(1e-6, rho1i2 + (R * R - Ri * Ri) * f1)) * psi1);
      return { th, Ri, Ro, t, al, psi, rho, lam };
    }
    function arteryDraw() {
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);
      const u = Math.min(H * 0.115, W * 0.1), cx = W * (W < 760 ? 0.5 : 0.55), cy = Math.max(H * (W < 760 ? 0.32 : 0.37), 96 + 2.2 * u);
      const G = arteryGeom(), a0 = Math.PI / 2, A = a0 - G.psi / 2, Bn = a0 + G.psi / 2;
      const NR = 11, beta = fibreAngle();
      /* lumen */
      const rl = G.rho(G.Ri) * u;
      ctx.beginPath(); ctx.arc(cx, cy, rl, A, Bn);
      ctx.strokeStyle = 'rgba(86,132,205,0.10)'; ctx.lineWidth = 1; ctx.stroke();
      /* spokes */
      ctx.beginPath();
      const ns = 72;
      for (let i = 0; i <= ns; i++) {
        const ph = A + (Bn - A) * (i / ns);
        ctx.moveTo(cx + Math.cos(ph) * G.rho(G.Ri) * u, cy + Math.sin(ph) * G.rho(G.Ri) * u);
        ctx.lineTo(cx + Math.cos(ph) * G.rho(G.Ro) * u, cy + Math.sin(ph) * G.rho(G.Ro) * u);
      }
      ctx.strokeStyle = 'rgba(100,140,210,0.14)'; ctx.lineWidth = 1; ctx.stroke();
      /* rings, coloured by circumferential stretch relative to the stress-free (open) shape */
      for (let j = 0; j < NR; j++) {
        const r0 = G.rho(G.Ri + G.t * (j / NR)) * u, r1 = G.rho(G.Ri + G.t * ((j + 1) / NR)) * u;
        ctx.beginPath(); ctx.arc(cx, cy, r1, A, Bn); ctx.arc(cx, cy, r0, Bn, A, true); ctx.closePath();
        ctx.fillStyle = lamColor(G.lam(G.Ri + G.t * ((j + 0.5) / NR)), 0.34); ctx.fill();
      }
      for (let j = 0; j <= NR; j++) {
        const R = G.Ri + G.t * (j / NR), rr = G.rho(R) * u, col = lamColor(G.lam(R), 0.75);
        ctx.beginPath(); ctx.arc(cx, cy, rr, A, Bn);
        ctx.strokeStyle = col; ctx.lineWidth = j === NR && aG < 1 ? 2 : 0.9; ctx.stroke();
      }
      /* collagen fibres: one family that rotates toward the circumferential direction */
      const nf = 26;
      for (let l = 0; l < NR; l += 2) {
        const R = G.Ri + G.t * ((l + 0.5) / NR), rr = G.rho(R) * u, sg = 1;
        const len = Math.min(0.13 * u, 0.85 * (G.t / NR) * u / Math.max(0.22, Math.sin(Math.abs(beta))));
        ctx.beginPath();
        for (let m = 0; m < nf; m++) {
          const ph = A + (Bn - A) * ((m + 0.5 + (l % 4 ? 0.5 : 0)) / nf);
          const dx = Math.cos(ph + Math.PI / 2 + sg * beta) * len, dy = Math.sin(ph + Math.PI / 2 + sg * beta) * len;
          const px = cx + Math.cos(ph) * rr, py = cy + Math.sin(ph) * rr;
          ctx.moveTo(px - dx, py - dy); ctx.lineTo(px + dx, py + dy);
        }
        ctx.strokeStyle = 'rgba(236,224,196,0.92)'; ctx.lineWidth = 1.5; ctx.stroke();
      }
      /* the cut */
      if (aCut > 0 || aS > 0) {
        const pulse = aS > 0 ? 1 : aCut;
        for (const ph of [A, Bn]) {
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ph) * G.rho(G.Ri) * u, cy + Math.sin(ph) * G.rho(G.Ri) * u);
          ctx.lineTo(cx + Math.cos(ph) * G.rho(G.Ro) * u, cy + Math.sin(ph) * G.rho(G.Ro) * u);
          ctx.strokeStyle = 'rgba(255,226,140,' + (0.9 * pulse).toFixed(2) + ')'; ctx.lineWidth = 2.2; ctx.stroke();
        }
      }
    }
    /* ---------- scenes ---------- */
    let flowObs = { x: 0, y: 0 };

    const scenes = {
      /* a notched plate pulled apart */
      crack: {
        irr: true,
        init() {
          latticeReset();
          const yc = H * 0.34, tip = W * 0.52;
          for (let b = 0; b < B; b++) {
            const a = ba[b], c = bb[b];
            bThr[b] = Math.abs((y0[a] + y0[c]) / 2 - yc) < H * 0.09 ? bThr0[b] : 1e9;
            if ((y0[a] - yc) * (y0[c] - yc) < 0 && (x0[a] + x0[c]) / 2 > tip) bBroken[b] = 1;
          }
          for (let i = 0; i < N; i++) { const r = (i / cols) | 0; if (r < 2 || r >= rows - 2) fixed[i] = 2; }
        },
        step(p) {
          const D = H * 0.05 * smooth(p);
          for (let i = 0; i < N; i++) { if (fixed[i]) y[i] = y0[i] + (((i / cols) | 0) < 2 ? -D : D); }
          peak = 0;
          for (let s = 0; s < 3; s++) {
            fx.fill(0); fy.fill(0);
            springs(0.2, true);
            for (let i = 0; i < N; i++) { fx[i] += (x0[i] - x[i]) * 0.0007; fy[i] += (y0[i] - y[i]) * 0.0007; }
            if (s === 0) probe(0.3, 70);
            integrate(0.988);
          }
        },
        draw() { drawLattice((b, st) => (st - 1) / (bThr0[b] - 1)); drawHeat(); },
        hud() { return 'Bonds broken ' + fmt(broken) + ' · Peak stretch ' + peak.toFixed(2); }
      },

      /* viscoelastic flow: the reference state relaxes, so the material flows */
      flow: {
        irr: false,
        init() {
          latticeReset();
          for (let i = 0; i < N; i++) {
            const r = (i / cols) | 0, c = i % cols;
            if (r < 2 || r >= rows - 2 || c < 2 || c >= cols - 2) fixed[i] = 3;
          }
          flowObs.x = W * 0.66; flowObs.y = H * 0.42;
        },
        step() {
          const t = frames;
          const recent = performance.now() - mouse.last < 2600 && mouse.inside;
          const tx = recent ? mouse.x : W * 0.64 + Math.sin(t * 0.0058) * W * 0.17;
          const ty = recent ? mouse.y : H * 0.4 + Math.sin(t * 0.0101 + 1) * H * 0.16;
          flowObs.x += (tx - flowObs.x) * 0.05; flowObs.y += (ty - flowObs.y) * 0.05;
          const R = S * 1.7, R2 = R * R;
          peak = 0;
          for (let s = 0; s < 3; s++) {
            fx.fill(0); fy.fill(0);
            springs(0.16, false);
            for (let i = 0; i < N; i++) {
              if (fixed[i] === 3) continue;
              const dx = x[i] - flowObs.x, dy = y[i] - flowObs.y, d2 = dx * dx + dy * dy;
              if (d2 < R2) { const d = Math.sqrt(d2) || 1; x[i] = flowObs.x + (dx / d) * R; y[i] = flowObs.y + (dy / d) * R; }
            }
            integrate(0.93);
          }
          for (let b = 0; b < B; b++) {
            const nl = bL[b] + (bLen[b] - bL[b]) * 0.0045;
            bL[b] = clamp(nl, bL0[b] * 0.78, bL0[b] * 1.7);
          }
          let fl = 0;
          for (let b = 0; b < B; b += 7) { const q = Math.abs(bL[b] / bL0[b] - 1); if (q > fl) fl = q; }
          peak = fl;
        },
        draw() {
          drawLattice((b, st) => Math.abs(st - 1) / 0.3 * 0.5 + Math.abs(bL[b] / bL0[b] - 1) / 0.45);
          ctx.strokeStyle = 'rgba(234,170,0,0.4)'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(flowObs.x, flowObs.y, S * 1.7, 0, TAU); ctx.stroke();
        },
        hud() { return 'Relaxation time τ 220 steps · Permanent set ' + (peak * 100).toFixed(0) + '%'; }
      },

      /* tissue growth: cells divide and push, pressure builds */
      growth: {
        irr: true,
        init() { aG = 0; aS = 0; aCut = 0; },
        step(p) {
          aG = clamp(p / 0.5, 0, 1);
          aCut = clamp((p - 0.5) / 0.04, 0, 1) * (p < 0.58 ? 1 : 0);
          aS = smooth(clamp((p - 0.58) / 0.26, 0, 1));
        },
        draw() { arteryDraw(); },
        hud() {
          const G = arteryGeom(), b = Math.round(fibreAngle() * 57.3);
          return aS > 0 ? 'Wall cut · Opening angle ' + Math.round(G.al * aS * 57.3) + '\u00b0'
            : 'Growth \u03b8 ' + (1 + 1.4 * G.th).toFixed(2) + ' · Fiber angle ' + b + '\u00b0 · Wall t/R ' + (G.t / G.Ri).toFixed(2);
        }
      },

      /* a gel stretched uniaxially */
      gel: {
        irr: false,
        init() {
          latticeReset();
          for (let i = 0; i < N; i++) { const c = i % cols; if (c < 2 || c >= cols - 2) fixed[i] = 1; }
        },
        step(p) {
          const D = W * 0.052 * smooth(p);
          for (let i = 0; i < N; i++) { if (fixed[i]) x[i] = x0[i] + ((i % cols) < 2 ? -D : D); }
          peak = 0;
          for (let s = 0; s < 3; s++) {
            fx.fill(0); fy.fill(0);
            springs(0.18, false);
            for (let i = 0; i < N; i++) { fx[i] += (x0[i] - x[i]) * 0.0004; fy[i] += (y0[i] - y[i]) * 0.0004; }
            if (s === 0) probe(0.5, 80);
            integrate(0.93);
          }
        },
        draw() { drawLattice((b, st) => (st - 1) / 0.17); },
        hud() { return 'Stretch ' + (1 + 0.104 * smooth(pE)).toFixed(2) + ' · Peak bond stretch ' + peak.toFixed(2); }
      },

      /* the cavitation and puncture chapters show recorded simulations as page images; the canvas is just blanked */
      sim: {
        irr: false,
        init() {},
        step() {},
        draw() { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#04111d'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.restore(); },
        hud() { return self.simText || ''; }
      }
    };
    scenes.cav = scenes.sim;

    /* ---------- control ---------- */
    function setScene(name) {
      scName = name; sc = scenes[name];
      sc.init(); frames = 0; pE = 0;
      draw();
    }
    function draw() { if (sc) sc.draw(); }
    function tick() {
      if (sc.irr && pT < pE - 0.03) { sc.init(); frames = 0; pE = 0; }
      const rate = sc.rate || 0.012;
      pE += clamp(pT - pE, -rate, rate);
      sc.step(pE); frames++;
    }
    function fadeTo(name, instant) {
      if (name === scName && !instant) return;
      if (instant || reduce) { setScene(name); return; }
      switching = true; cv.style.opacity = '0';
      setTimeout(() => { setScene(name); cv.style.opacity = '1'; switching = false; }, 380);
    }
    function settle(p, steps) {
      sc.init(); pT = pE = p; frames = 0;
      for (let i = 0; i < steps; i++) { sc.step(p); frames++; }
      draw(); if (self.hud) self.hud(sc.hud());
    }

    let last = performance.now(), acc = 0, hudT = 0;
    function loop(now) {
      requestAnimationFrame(loop);
      if (!running || !visible || switching || !sc || self.hold) { last = now; return; }
      acc += Math.min(now - last, 50); last = now;
      if (auto) {
        const dur = auto.dur[auto.i] * 60;
        pT = Math.min(1, (auto.p0 || 0) + frames / ((auto.load || auto.dur[auto.i] * 0.8) * 60));
        if (frames > dur && auto.onEnd) { auto.onEnd(); return; }
        if (frames > dur) { auto.i = (auto.i + 1) % auto.order.length; fadeTo(auto.order[auto.i]); if (auto.onChange) auto.onChange(auto.i); return; }
      }
      let n = 0;
      while (acc >= 16.667 && n < 3) { tick(); acc -= 16.667; n++; }
      if (n) draw();
      hudT += n;
      if (hudT > 10) { hudT = 0; if (self.hud) self.hud(sc.hud()); }
    }

    function build() {
      DPR = Math.min(window.devicePixelRatio || 1, 2);
      W = host.clientWidth; H = host.clientHeight;
      cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
      buildLattice(); colonyAlloc();
      if (scName) { sc = scenes[scName]; sc.init(); frames = 0; pE = 0; if (reduce) settle(0.9, 360); else draw(); }
    }

    host.addEventListener('pointermove', e => {
      const r = cv.getBoundingClientRect();
      mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; mouse.inside = true; mouse.last = performance.now();
    });
    host.addEventListener('pointerleave', () => { mouse.inside = false; });
    new IntersectionObserver(es => { visible = es[0].isIntersecting; }, { threshold: 0 }).observe(host);
    document.addEventListener('visibilitychange', () => { running = !document.hidden; });
    let rt;
    window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(build, 200); });

    build();
    requestAnimationFrame(loop);

    self.setScene = n => { setScene(n); };
    self.fadeTo = fadeTo;
    self.setTarget = p => { pT = p; };
    self.setAuto = a => { auto = a; };
    self.settle = settle;
    self.scene = () => scName;
    self.state = () => ({ scene: scName, frames, pE, pT, broken, peak, cn, N, B });
    return self;
  }

  /* ---------- hero: one sequence, the live lattice then recorded simulations ---------- */
  const heroEl = document.getElementById('hero');
  const hero = createField(document.getElementById('field'), heroEl);
  const heroField = document.getElementById('field');
  const words = [...document.querySelectorAll('.word')];
  const hudIndex = document.getElementById('hud-index');
  const hudName = document.getElementById('hud-name');
  const hudData = document.getElementById('hud-data');
  const hudRight = document.querySelector('.hud-r');
  const heroCopy = heroEl.querySelector('.hero-copy');
  const media = document.getElementById('hero-media');
  const note = document.getElementById('hero-note');
  const probe = hudRight.textContent;
  const vid = document.querySelector('#m-vid video');
  const figs = { cav: document.getElementById('m-cav'), sim: document.getElementById('m-sim'), vid: document.getElementById('m-vid') };
  const link = (h, t) => '<a href="' + h + '">' + t + '</a>';
  const STEPS = [
    { name: 'Rupture', kind: 'canvas', scene: 'crack', dur: 4, load: 4, p0: 0.125, word: 0, right: '' },
    { name: 'Cavitation', kind: 'frames', fig: 'cav', dir: 'images/cavitation', n: 40, secs: 9, word: 0,
      label: () => 'Three simulations · stretch increasing',
      title: 'A cavity pops open.',
      text: 'Pull a thin disk of rubber bonded between rigid plates and voids suddenly open inside it. We work out when ' + link('research.html#soft', 'cavitation') + ' sets in, where, and why.',
      right: link('publications.html#poker-chip-gent', 'Kumar &amp; Lopez-Pamies 2021') + ' · ' + link('publications.html#poker-chip-synthetic', 'Kamarei et al. 2024') },
    { name: 'Puncture', kind: 'frames', fig: 'sim', dir: 'images/puncture', n: 49, secs: 10, word: 0, shift: true,
      label: f => 'Indenter depth ' + (0.05 + 9.51 * f).toFixed(1) + ' mm',
      title: 'A needle pushes in.',
      text: 'Push an indenter into a soft gel and a crack runs ahead of it, with damage (gold) concentrated at the tip. One of our finite-element simulations of ' + link('research.html#soft', 'puncture') + '.',
      right: 'Recorded finite-element simulation' },
    { name: 'Fracture', kind: 'video', fig: 'vid', word: 0, clear: true,
      clips: [{ src: 'videos/thermal.mp4', cap: 'Thermal shock cracks' }, { src: 'videos/branching.mp4', cap: 'Dynamic crack branching' }],
      title: 'It cracks.',
      text: 'From a slab cooled too fast to a crack that splits as it runs, we develop the theory of how ' + link('research.html#fracture', 'fracture') + ' begins and spreads, and compute it with meshes that follow the crack.',
      right: link('https://doi.org/10.1016/j.cma.2026.119622', 'Dahal, Gupta &amp; Kumar 2026') },
    { name: 'Growth and remodeling', kind: 'canvas', scene: 'growth', dur: 15, word: 2,
      title: 'It grows and remodels.',
      text: link('research.html#tissue', 'Living tissue') + ' grows by adding mass, and its collagen fibers reorient. Growth changes the stress-free shape, so residual stress builds up. Cut an artery wall and it springs open.',
      right: link('publications.html#arterial-growth', 'Kumar &amp; Yavari 2025') }
  ];
  let si = -1, token = 0, heroVisible = true, cur = null;
  /* progress bar: one segment per scene, clickable, filling as each plays */
  const prog = document.createElement('div');
  prog.className = 'hero-prog';
  prog.setAttribute('role', 'group'); prog.setAttribute('aria-label', 'Choose a simulation');
  const segs = STEPS.map((st, k) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'seg'; b.title = st.name; b.setAttribute('aria-label', st.name);
    b.innerHTML = '<i></i>';
    b.addEventListener('click', () => { if (k !== si) go(k); });
    prog.appendChild(b); return b;
  });
  heroEl.querySelector('.hud').insertBefore(prog, heroEl.querySelector('.hud').firstChild);
  function setProg(i, p) {
    segs.forEach((s, k) => { s.style.setProperty('--f', k < i ? 1 : (k === i ? p : 0)); s.classList.toggle('cur', k === i); });
  }
  new IntersectionObserver(es => { heroVisible = es[0].isIntersecting; if (cur && cur.kind === 'video') { if (heroVisible) vid.play().catch(() => {}); else vid.pause(); } }, { threshold: 0 }).observe(heroEl);

  function layout() {
    const H = heroEl.clientHeight, small = window.innerWidth <= 1200;
    let top, bottom;
    if (small) { top = 84 + (cur && cur.title ? note.offsetHeight + 10 : 0); bottom = heroCopy.offsetHeight + 96 + 14; }
    else if (cur && cur.clear) { top = 84; bottom = 96 + heroCopy.offsetHeight + 34; }
    else { top = 84; bottom = 96 + Math.round(heroCopy.offsetHeight * 0.55) + 16; }
    media.style.setProperty('--media-top', top + 'px');
    media.style.setProperty('--media-h', Math.max(120, H - top - bottom) + 'px');
  }
  function setNote(step) {
    note.classList.remove('on');
    if (!step.title) return;
    note.querySelector('h3').textContent = step.title;
    note.querySelector('p').innerHTML = step.text;
  }
  function frameImgs(step) {
    if (!step.imgs) { step.imgs = []; for (let k = 0; k < step.n; k++) { const im = new Image(); im.src = step.dir + '/f' + String(k).padStart(2, '0') + '.webp'; step.imgs.push(im); } }
    return step.imgs;
  }
  function next() { go((si + 1) % STEPS.length); }

  function go(i) {
    const tok = ++token;
    si = i; const step = STEPS[i]; cur = step;
    Object.values(figs).forEach(f => f.classList.remove('on')); vid.pause();
    if (step.fig) figs[step.fig].classList.toggle('r', !!step.shift);
    note.classList.remove('on');
    hero.setAuto(null);
    heroField.style.opacity = '0';
    hudIndex.textContent = '0' + (i + 1); hudName.textContent = step.name;
    hudRight.innerHTML = step.right; hudData.textContent = '';
    setProg(i, 0); setNote(step); layout();
    setTimeout(() => {
      if (tok !== token) return;
      if (step.title) note.classList.add('on');
      if (step.kind === 'canvas') {
        hero.setScene(step.scene); heroField.style.opacity = '1'; hero.hold = false;
        hero.setAuto({ order: [step.scene], dur: [step.dur], load: step.load, p0: step.p0, i: 0, onEnd: () => { if (tok === token) next(); } });
        let pe = 0, pl0 = performance.now();
        const pl = now => {
          if (tok !== token) return;
          requestAnimationFrame(pl);
          const dt = Math.min(now - pl0, 60); pl0 = now;
          if (heroVisible && !document.hidden) { pe += dt / 1000; setProg(i, Math.min(1, pe / step.dur)); }
        };
        requestAnimationFrame(pl);
      } else if (step.kind === 'frames') {
        hero.hold = true;
        const imgs = frameImgs(step), el = figs[step.fig].querySelector('img');
        el.src = imgs[0].src; figs[step.fig].classList.add('on');
        let el_t = 0, last = performance.now(), k0 = -1;
        const loop = now => {
          if (tok !== token) return;
          requestAnimationFrame(loop);
          const dt = Math.min(now - last, 60); last = now;
          if (!heroVisible || document.hidden) return;
          el_t += dt / 1000;
          const f = Math.min(1, el_t / (step.secs * 0.85)), k = Math.round(f * (step.n - 1));
          hudData.textContent = step.label(f); setProg(i, Math.min(1, el_t / step.secs));
          if (k !== k0) { k0 = k; el.src = imgs[k].src; }
          if (el_t > step.secs) { token++; next(); }
        };
        requestAnimationFrame(loop);
      } else {
        hero.hold = true;
        let c = 0;
        const play = () => {
          if (tok !== token) return;
          vid.src = step.clips[c].src; hudData.textContent = step.clips[c].cap;
          vid.play().then(() => figs.vid.classList.add('on')).catch(() => next());
        };
        vid.ontimeupdate = () => { if (tok === token) setProg(i, (c + vid.currentTime / (vid.duration || 1)) / step.clips.length); };
        vid.onended = () => { if (tok !== token) return; c++; if (c >= step.clips.length) next(); else play(); };
        play();
      }
    }, 450);
  }

  hero.hud = s => { if (cur && cur.kind === 'canvas') hudData.textContent = s; };
  words[0].addEventListener('click', () => { if (si !== 0) go(0); });
  window.addEventListener('resize', () => { if (cur) layout(); });
  if (reduce) {
    hero.setScene('crack'); hero.settle(0.9, 360); hudIndex.textContent = '01'; hudName.textContent = 'Rupture';
    words[0].setAttribute('aria-pressed', 'true');
  } else {
    go(0);
  }
  window.__fields = { hero };
})();
