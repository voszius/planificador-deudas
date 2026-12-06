/* Nova: universo financiero 3D (canvas), mapa de calor de gastos e interacción de la página */
(() => {
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const TAU = Math.PI * 2;
  const N = (v) => Number(v) || 0;
  const cop = new Intl.NumberFormat('es-CO', {style: 'currency', currency: 'COP', maximumFractionDigits: 0});
  const big = (v) => Math.abs(v) >= 1e6 ? '$' + (v / 1e6).toLocaleString('es-CO', {maximumFractionDigits: 1}) + ' M' : cop.format(v);
  const fdate = (s) => new Date(s + 'T12:00:00').toLocaleDateString('es-CO', {day: 'numeric', month: 'short', year: 'numeric'});
  const el$ = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rgb = (c) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
  const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const WHITE = [255, 255, 255], DARK = [4, 8, 20];
  const KIND = {
    tarjeta: {c: [251, 113, 133], n: 'Tarjeta de crédito'},
    credito: {c: [251, 191, 36], n: 'Crédito'},
    mama: {c: [167, 139, 250], n: 'Familia'},
    papa: {c: [96, 165, 250], n: 'Familia'},
  };
  const STAR = [94, 234, 212], MOON = [125, 211, 252], PAID = [52, 211, 153];
  const kindOf = (p) => /papá/i.test(p) ? 'papa' : /mamá/i.test(p) ? 'mama' : /crédito|préstamo/i.test(p) ? 'credito' : 'tarjeta';
  const short = (p) => String(p).replace(/\s*\(.*?\)\s*/g, ' ').replace(/^Tarjeta\s+/i, '').replace(/^Deuda\s+/i, '').replace(/Crédito libre inversión/i, 'Crédito').trim();

  /* ================= Universo financiero ================= */
  function buildBodies(st, debts, cash) {
    const open = debts.filter((d) => d.v > 0).sort((a, b) => a.v - b.v);
    const paid = debts.filter((d) => d.v <= 0);
    const liq = cash.reduce((s, c) => s + c.v, 0);
    const vmax = Math.max(liq, ...open.map((d) => d.v), 1);
    const size = (v) => Math.max(0.018, 0.13 * Math.sqrt(v / vmax));
    const bodies = [];
    const star = {type: 'star', name: 'Tu dinero', v: liq, r: 0, a0: 0, w: 0, R: Math.max(0.045, size(liq)), col: STAR,
      sub: 'Cuentas, billeteras, efectivo e inversión', rows: [['Total', cop.format(liq)]]};
    bodies.push(star);
    cash.forEach((c, i) => bodies.push({type: 'moon', name: c.name, v: c.v, r: star.R + 0.085 + (i % 3) * 0.045, a0: i * 2.39996, w: 0.55 / (1 + (i % 3) * 0.35), R: clamp(size(c.v) * 0.55, 0.008, 0.03), col: MOON,
      sub: 'Cuenta', rows: [['Saldo', cop.format(c.v)]]}));
    paid.forEach((d, i) => bodies.push({type: 'paid', name: d.name, v: 0, r: 0.4, a0: i * TAU / Math.max(1, paid.length) + 0.7, w: 0.16, R: 0.011, col: PAID,
      sub: 'Deuda pagada ✓', rows: [['Saldo', cop.format(0)]]}));
    const today = new Date(); today.setHours(0, 0, 0, 0);
    let next = null, nd = Infinity;
    open.forEach((d, i) => {
      const r = open.length === 1 ? 0.75 : 0.53 + 0.47 * (i / (open.length - 1));
      const k = KIND[d.kind];
      const rows = [['Saldo', cop.format(d.v)]];
      if (d.min > 0) rows.push(['Pago mínimo', cop.format(d.min)]);
      if (d.fecha) rows.push(['Fecha límite', fdate(d.fecha)]);
      if (N(d.tasa) > 0) rows.push(['Tasa', N(d.tasa).toLocaleString('es-CO') + '% E.A.']);
      const b = {type: 'planet', name: d.name, v: d.v, r, a0: i * 2.39996 + 0.4, w: 0.085 / Math.pow(r, 1.5), R: size(d.v), col: k.c, kind: d.kind, fecha: d.fecha,
        sub: k.n + (d.estado ? ' · ' + d.estado : ''), rows, ring: false};
      bodies.push(b);
      if (d.fecha && d.min > 0) { const dd = (new Date(d.fecha + 'T00:00:00') - today) / 864e5; if (dd >= 0 && dd < nd) { nd = dd; next = b; } }
    });
    const planets = bodies.filter((b) => b.type === 'planet');
    if (planets.length) planets.reduce((m, b) => (b.v > m.v ? b : m)).ring = true;
    st.bodies = bodies; st.next = next; st.star = star; st.paidN = paid.length; st.cashN = cash.length;
    st.focus = null; st.hover = null;
  }

  function buildLegend(st) {
    const L = st.legend; L.replaceChildren();
    const chip = (b, label) => {
      const c = el$('button', 'nv-chip'); c.type = 'button'; c.style.setProperty('--c', rgb(b.col)); c.setAttribute('aria-pressed', 'false');
      c.append(el$('i'), el$('span', null, label || b.name), el$('b', null, big(b.v)));
      c.addEventListener('click', () => { st.focus = st.focus === b ? null : b; syncChips(st); st.kick(); });
      b.chip = c; L.append(c);
    };
    chip(st.star, '☀ Tu dinero');
    for (const b of st.bodies.filter((x) => x.type === 'planet').sort((a, b2) => b2.v - a.v)) chip(b);
    if (st.paidN) { const s = el$('span', 'nv-chip nv-static'); s.style.setProperty('--c', rgb(PAID)); s.append(el$('i'), el$('span', null, st.paidN + (st.paidN === 1 ? ' deuda pagada' : ' deudas pagadas'))); L.append(s); }
    if (st.cashN) { const s = el$('span', 'nv-chip nv-static'); s.style.setProperty('--c', rgb(MOON)); s.append(el$('i'), el$('span', null, st.cashN + (st.cashN === 1 ? ' cuenta con saldo' : ' cuentas con saldo'))); L.append(s); }
  }
  const syncChips = (st) => { for (const b of st.bodies) if (b.chip) b.chip.setAttribute('aria-pressed', String(st.focus === b)); };

  function fillTip(st, b) {
    const t = st.tip; t.replaceChildren();
    const h = el$('div', 'nv-tip-h'); const dot = el$('i'); dot.style.background = rgb(b.col); h.append(dot, el$('b', null, b.name)); t.append(h);
    if (b.sub) t.append(el$('div', 'nv-tip-s', b.sub));
    for (const [k, v] of b.rows) { const r = el$('div', 'nv-tip-r'); r.append(el$('span', null, k), el$('b', null, v)); t.append(r); }
  }

  function render(st, now) {
    const {ctx, W, H, dpr} = st; if (!W || !st.bodies.length) return;
    const dt = Math.min(0.05, (now - (st.last || now)) / 1000); st.last = now;
    const target = st.hover || st.focus;
    if (!RM) st.clock += dt * (target ? 0.12 : 1);
    if (!st.drag) { st.yaw += (RM ? 0 : 0.045 * dt * (target ? 0.15 : 1)) + st.vyaw; st.vyaw *= 0.93; }
    st.intro = RM ? 1 : Math.min(1, st.intro + dt / 1.9);
    const e = 1 - Math.pow(1 - st.intro, 3), t = st.clock;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const cx = W / 2, cy = H * 0.47, S = Math.min(W * (W >= 560 ? 0.40 : 0.47), H * 0.70);
    const cyw = Math.cos(st.yaw), syw = Math.sin(st.yaw), sp = Math.sin(st.tilt), cp = Math.cos(st.tilt), F = 4.6;
    const proj = (x, y, z) => { const x1 = x * cyw - z * syw, z1 = x * syw + z * cyw; const y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp; const k = F / (F + z2); return [cx + x1 * S * k, cy + y2 * S * k, k, z2]; };
    const wide = W >= 560;

    for (const s of st.stars) {
      const p = proj(Math.cos(s.a) * s.r, s.y, Math.sin(s.a) * s.r);
      if (p[0] < 0 || p[0] > W || p[1] < 0 || p[1] > H) continue;
      ctx.globalAlpha = (0.2 + 0.7 * s.s) * (0.65 + 0.35 * Math.sin(t * 1.4 + s.tw)) * e;
      ctx.fillStyle = s.c; const sz = (1 + s.s * 1.6) * p[2]; ctx.fillRect(p[0], p[1], sz, sz);
    }
    ctx.globalAlpha = 1;

    for (const b of st.bodies) {
      b.a = b.a0 + b.w * t;
      b.x = Math.cos(b.a) * b.r * e; b.z = Math.sin(b.a) * b.r * e;
      const p = proj(b.x, 0, b.z); b.sx = p[0]; b.sy = p[1]; b.k = p[2]; b.zz = p[3];
      b.sr = Math.max(2, b.R * S * p[2] * (0.35 + 0.65 * e)) * (target === b ? 1.12 : 1);
    }
    const star = st.star;

    const ring = (r, col, lw, dash) => { ctx.beginPath(); for (let i = 0; i <= 80; i++) { const a = i / 80 * TAU; const p = proj(Math.cos(a) * r * e, 0, Math.sin(a) * r * e); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }
      ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.setLineDash(dash || []); ctx.stroke(); ctx.setLineDash([]); };
    const seen = new Set();
    for (const b of st.bodies) { if (!b.r) continue; const key = b.type + b.r.toFixed(3); if (seen.has(key)) continue; seen.add(key);
      if (b.type === 'planet') ring(b.r, rgba(b.col, target === b ? 0.5 : 0.2), target === b ? 1.6 : 1);
      else if (b.type === 'paid') ring(b.r, rgba(PAID, 0.16), 1, [2, 7]);
      else ring(b.r, rgba(MOON, 0.1), 1, [1, 5]); }

    ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    if (!RM) for (const b of st.bodies) { if (b.type !== 'planet') continue; const span = Math.min(1.5, 0.55 / b.r), n = 10; let prev = [b.sx, b.sy];
      for (let j = 1; j <= n; j++) { const a = b.a - span * j / n; const p = proj(Math.cos(a) * b.r * e, 0, Math.sin(a) * b.r * e); const f = 1 - j / n;
        ctx.strokeStyle = rgba(b.col, 0.42 * f * f); ctx.lineWidth = Math.max(0.6, b.sr * 1.1 * f); ctx.beginPath(); ctx.moveTo(prev[0], prev[1]); ctx.lineTo(p[0], p[1]); ctx.stroke(); prev = p; } }

    const nx = st.next;
    if (nx && e > 0.6) {
      const mx = (star.sx + nx.sx) / 2, my = (star.sy + nx.sy) / 2 - 46 * nx.k;
      const g = ctx.createLinearGradient(star.sx, star.sy, nx.sx, nx.sy); g.addColorStop(0, rgba(STAR, 0.9)); g.addColorStop(1, rgba(nx.col, 0.9));
      ctx.strokeStyle = g; ctx.lineWidth = 1.6; ctx.setLineDash([3, 9]); ctx.lineDashOffset = -t * 46; ctx.beginPath(); ctx.moveTo(star.sx, star.sy); ctx.quadraticCurveTo(mx, my, nx.sx, nx.sy); ctx.stroke(); ctx.setLineDash([]);
      for (let i = 0; i < 3; i++) { const u = ((t * 0.32 + i / 3) % 1), v = 1 - u; const px = v * v * star.sx + 2 * v * u * mx + u * u * nx.sx, py = v * v * star.sy + 2 * v * u * my + u * u * nx.sy;
        const gg = ctx.createRadialGradient(px, py, 0, px, py, 9); gg.addColorStop(0, 'rgba(255,255,255,.95)'); gg.addColorStop(0.3, rgba(mix(STAR, nx.col, u), 0.7)); gg.addColorStop(1, rgba(nx.col, 0));
        ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(px, py, 9, 0, TAU); ctx.fill(); }
    }

    const order = [...st.bodies].sort((a, b) => b.zz - a.zz);
    for (const b of order) {
      const x = b.sx, y = b.sy, R = b.sr;
      if (b.type === 'star') {
        const pul = 1 + (RM ? 0 : Math.sin(now / 480) * 0.05);
        ctx.globalCompositeOperation = 'lighter';
        for (const [m, a] of [[5.5, 0.2], [2.3, 0.5]]) { const g = ctx.createRadialGradient(x, y, 0, x, y, R * m * pul); g.addColorStop(0, rgba(STAR, a)); g.addColorStop(1, rgba(STAR, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R * m * pul, 0, TAU); ctx.fill(); }
        ctx.save(); ctx.translate(x, y); ctx.rotate(now / 9000);
        for (let i = 0; i < 12; i++) { ctx.rotate(TAU / 12); const len = R * (i % 2 ? 3.4 : 2.3) * pul; const g = ctx.createLinearGradient(0, 0, len, 0); g.addColorStop(0, rgba(WHITE, 0.5)); g.addColorStop(1, rgba(STAR, 0));
          ctx.strokeStyle = g; ctx.lineWidth = i % 2 ? 1 : 1.8; ctx.beginPath(); ctx.moveTo(R * 0.7, 0); ctx.lineTo(len, 0); ctx.stroke(); }
        ctx.restore();
        ctx.globalCompositeOperation = 'source-over';
        const g = ctx.createRadialGradient(x - R * 0.2, y - R * 0.25, R * 0.05, x, y, R); g.addColorStop(0, '#fff'); g.addColorStop(0.45, rgb(mix(STAR, WHITE, 0.45))); g.addColorStop(1, rgb(STAR));
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.fill();
        continue;
      }
      if (b.type !== 'planet') { ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = rgba(b.col, 0.22); ctx.beginPath(); ctx.arc(x, y, R * 2.2, 0, TAU); ctx.fill(); ctx.fillStyle = rgb(mix(b.col, WHITE, 0.35)); ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.fill();
        if (target === b) { ctx.strokeStyle = rgba(WHITE, 0.75); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, R + 6, 0, TAU); ctx.stroke(); } continue; }
      let lx = star.sx - x, ly = star.sy - y; const ll = Math.hypot(lx, ly) || 1; lx /= ll; ly /= ll;
      ctx.globalCompositeOperation = 'lighter';
      const g0 = ctx.createRadialGradient(x, y, R * 0.5, x, y, R * 3.1); g0.addColorStop(0, rgba(b.col, target === b ? 0.6 : 0.34)); g0.addColorStop(1, rgba(b.col, 0));
      ctx.fillStyle = g0; ctx.beginPath(); ctx.arc(x, y, R * 3.1, 0, TAU); ctx.fill();
      const drawRing = (front) => { if (!b.ring) return; ctx.globalCompositeOperation = 'lighter';
        for (const [rr, a, lw] of [[b.R * 1.75, 0.5, 2.2], [b.R * 2.15, 0.28, 1.2]]) { let pp = null;
          for (let i = 0; i <= 48; i++) { const an = i / 48 * TAU; const p = proj(b.x + Math.cos(an) * rr, 0, b.z + Math.sin(an) * rr);
            if (pp && ((p[3] + pp[3]) / 2 < b.zz) === front) { ctx.strokeStyle = rgba(mix(b.col, WHITE, 0.35), a); ctx.lineWidth = lw * b.k; ctx.beginPath(); ctx.moveTo(pp[0], pp[1]); ctx.lineTo(p[0], p[1]); ctx.stroke(); } pp = p; } } };
      drawRing(false);
      ctx.globalCompositeOperation = 'source-over';
      const g = ctx.createRadialGradient(x + lx * R * 0.5, y + ly * R * 0.5, R * 0.05, x, y, R * 1.05);
      g.addColorStop(0, rgb(mix(b.col, WHITE, 0.8))); g.addColorStop(0.38, rgb(b.col)); g.addColorStop(1, rgb(mix(b.col, DARK, 0.86)));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.fill();
      ctx.strokeStyle = rgba(mix(b.col, WHITE, 0.5), 0.35); ctx.lineWidth = 1; ctx.stroke();
      drawRing(true); ctx.globalCompositeOperation = 'source-over';
      if (target === b) { ctx.strokeStyle = rgba(WHITE, 0.75); ctx.lineWidth = 1.5; ctx.setLineDash([4, 5]); ctx.lineDashOffset = -now / 40; ctx.beginPath(); ctx.arc(x, y, R + 7, 0, TAU); ctx.stroke(); ctx.setLineDash([]); }
    }

    ctx.globalCompositeOperation = 'source-over'; ctx.textBaseline = 'alphabetic';
    if (e > 0.75) {
      const la = (e - 0.75) * 4; ctx.shadowColor = 'rgba(2,5,14,.95)'; ctx.shadowBlur = 6;
      ctx.textAlign = 'center'; ctx.globalAlpha = la;
      ctx.font = `600 10px ${st.ff}`; ctx.fillStyle = 'rgba(200,215,255,.7)'; ctx.fillText('TU DINERO', star.sx, star.sy + star.sr + 18);
      ctx.font = `700 14px ${st.ff}`; ctx.fillStyle = '#fff'; ctx.fillText(big(star.v), star.sx, star.sy + star.sr + 34);
      if (wide) for (const b of st.bodies) { if (b.type !== 'planet') continue; const side = b.sx >= cx ? 1 : -1; const tx = b.sx + side * (b.sr * (b.ring ? 2.3 : 1) + 9);
        ctx.globalAlpha = la * clamp(0.45 + (1.1 - b.zz) * 0.5, 0.45, 1); ctx.textAlign = side > 0 ? 'left' : 'right';
        ctx.font = `500 11.5px ${st.ff}`; ctx.fillStyle = 'rgba(214,226,255,.82)'; ctx.fillText(b.name, tx, b.sy - 2);
        ctx.font = `700 13px ${st.ff}`; ctx.fillStyle = rgb(mix(b.col, WHITE, 0.45)); ctx.fillText(big(b.v), tx, b.sy + 13);
        if (b === st.next) { ctx.font = `600 9.5px ${st.ff}`; ctx.fillStyle = rgb(mix(STAR, WHITE, 0.3)); ctx.fillText('PRÓXIMO PAGO · ' + new Date(b.fecha + 'T12:00:00').toLocaleDateString('es-CO', {day: 'numeric', month: 'short'}).toUpperCase(), tx, b.sy + 27); } }
      ctx.globalAlpha = 1; ctx.shadowBlur = 0;
    }

    const tip = st.tip;
    if (target) { if (st.tipFor !== target) { fillTip(st, target); st.tipFor = target; } tip.hidden = false;
      const tw = tip.offsetWidth, th = tip.offsetHeight; let top = target.sy - target.sr - th - 14; if (top < 6) top = target.sy + target.sr + 14;
      tip.style.left = clamp(target.sx - tw / 2, 6, W - tw - 6) + 'px'; tip.style.top = clamp(top, 6, H - th - 6) + 'px';
    } else if (!tip.hidden) { tip.hidden = true; st.tipFor = null; }
  }

  dash.draw('nv-orbit', {
    mount(el) {
      el.replaceChildren();
      const stage = el$('div', 'nv-stage'), cv = el$('canvas'), tip = el$('div', 'nv-tip'), hint = el$('div', 'nv-hint', 'Arrastra para girar · toca un planeta'), legend = el$('div', 'nv-legend'), empty = el$('div', 'nv-empty', '—');
      cv.setAttribute('role', 'img'); tip.hidden = true; empty.hidden = true;
      stage.append(cv, tip, hint); el.append(stage, legend, empty);
      const st = {el, stage, cv, ctx: cv.getContext('2d'), tip, legend, empty, hint, bodies: [], stars: [], yaw: 0.5, tilt: 0.46, vyaw: 0, drag: null, hover: null, focus: null, W: 0, H: 0, dpr: 1, clock: 0, intro: 0, raf: 0, vis: true, sig: '', ff: 'sans-serif'};
      const SC = ['#ffffff', '#bfe9ff', '#d9ccff', '#ffd9e2'];
      for (let i = 0; i < 110; i++) st.stars.push({a: Math.random() * TAU, r: 0.25 + Math.random() * 2.1, y: (Math.random() - 0.5) * 1.9, s: Math.random(), tw: Math.random() * TAU, c: SC[i % 4]});
      const loop = (now) => { st.raf = 0; if (now - (st.tick || 0) >= 30 || RM) { st.tick = now; render(st, now); } if (st.vis && !document.hidden && (!RM || st.drag)) st.raf = requestAnimationFrame(loop); };
      st.kick = () => { if (!st.raf) { st.last = performance.now(); st.raf = requestAnimationFrame(loop); } };
      const at = (ev) => { const r = cv.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
      const hit = (x, y) => { let best = null, bd = Infinity; for (const b of st.bodies) { const d = Math.hypot(b.sx - x, b.sy - y); if (d < Math.max(b.sr + 8, 15) && d < bd) { bd = d; best = b; } } return best; };
      stage.addEventListener('pointerdown', (ev) => { const [x, y] = at(ev); st.drag = {x, y, yaw: st.yaw, tilt: st.tilt, moved: false, id: ev.pointerId}; st.vyaw = 0; hint.classList.add('off'); st.kick(); });
      stage.addEventListener('pointermove', (ev) => { const [x, y] = at(ev);
        if (st.drag) { const dx = x - st.drag.x, dy = y - st.drag.y; if (Math.abs(dx) + Math.abs(dy) > 5 && !st.drag.moved) { st.drag.moved = true; try { stage.setPointerCapture(st.drag.id); } catch (_) {} }
          if (st.drag.moved) { const ny = st.drag.yaw - dx * 0.008; st.vyaw = clamp(ny - st.yaw, -0.06, 0.06); st.yaw = ny; st.tilt = clamp(st.drag.tilt + dy * 0.005, 0.14, 1.25); } }
        else if (ev.pointerType !== 'touch') { st.hover = hit(x, y); stage.style.cursor = st.hover ? 'pointer' : ''; }
        st.kick(); });
      const end = (ev) => { if (st.drag && !st.drag.moved && ev.type === 'pointerup') { const [x, y] = at(ev); const b = hit(x, y); st.focus = b && st.focus !== b ? b : null; syncChips(st); } st.drag = null; st.kick(); };
      stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', end);
      stage.addEventListener('pointerleave', () => { st.hover = null; stage.style.cursor = ''; st.kick(); });
      if ('IntersectionObserver' in window) { st.io = new IntersectionObserver((es) => { st.vis = es[es.length - 1].isIntersecting; if (st.vis) st.kick(); }); st.io.observe(stage); }
      document.addEventListener('visibilitychange', () => st.kick());
      return st;
    },
    update(el, st) {
      const d = dash.data(el.dataset.nvDebts), c = dash.data(el.dataset.nvCash);
      const ok = d.status === 'ok' && c.status === 'ok' && d.data.length > 0;
      st.stage.hidden = st.legend.hidden = !ok; st.empty.hidden = ok;
      if (!ok) { st.bodies = []; st.sig = ''; return; }
      const W = st.stage.clientWidth; if (!W) return;
      const H = Math.round(clamp(W * 0.6, 330, 580)), dpr = Math.min(W > 700 ? 1.25 : 1.5, window.devicePixelRatio || 1);
      if (W !== st.W || H !== st.H) { st.W = W; st.H = H; st.dpr = dpr; st.cv.width = Math.round(W * dpr); st.cv.height = Math.round(H * dpr); st.cv.style.height = H + 'px'; }
      st.ff = getComputedStyle(el).fontFamily || 'sans-serif';
      const debts = d.data.map((r) => ({name: short(r.producto), kind: kindOf(r.producto), v: N(r.saldo), min: N(r.pago_minimo), fecha: r.fecha_limite || '', tasa: r.tasa_ea, estado: r.estado || ''}));
      const cash = c.data.map((r) => ({name: r.cuenta, v: N(r.saldo)})).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
      const sig = JSON.stringify([debts, cash]);
      if (sig !== st.sig) { st.sig = sig; buildBodies(st, debts, cash); buildLegend(st);
        const pl = st.bodies.filter((b) => b.type === 'planet').sort((a, b) => b.v - a.v);
        st.cv.setAttribute('aria-label', 'Sistema orbital: tu dinero, ' + cop.format(st.star.v) + ', en el centro; alrededor, ' + (pl.length ? pl.map((b) => b.name + ' ' + cop.format(b.v)).join(', ') : 'ninguna deuda pendiente') + '.'); }
      st.kick();
    },
  });

  /* ================= Mapa de calor de gastos por día ================= */
  const NS = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
  const HEAT = ['rgba(140,180,255,.08)', 'rgba(34,211,238,.26)', 'rgba(34,211,238,.55)', '#22d3ee', '#a78bfa', '#fb7185'];
  let heatPlayed = false;
  dash.draw('nv-heat', (el) => {
    const r = dash.data(el.dataset.nvDays || 'gastos_dia');
    el.replaceChildren();
    if (r.status !== 'ok' || !r.data.length) { if (r.status === 'error') el.append(el$('div', 'nv-fail', 'No se pudo cargar')); else el.textContent = '—'; return; }
    const by = new Map(r.data.map((d) => [String(d.fecha).slice(0, 10), N(d.dia)]));
    const year = Number(String(r.data[r.data.length - 1].fecha).slice(0, 4));
    const vals = [...by.entries()].filter(([k, v]) => k.startsWith(String(year)) && v > 0).map(([, v]) => v).sort((a, b) => a - b);
    const q = (p) => vals[Math.min(vals.length - 1, Math.floor(p * vals.length))] || 0;
    const cuts = [q(0.3), q(0.55), q(0.78), q(0.93)];
    const lvl = (v) => v <= 0 ? 0 : v <= cuts[0] ? 1 : v <= cuts[1] ? 2 : v <= cuts[2] ? 3 : v <= cuts[3] ? 4 : 5;
    const start = Date.UTC(year, 0, 1), endT = Date.UTC(year, 11, 31), DAY = 864e5;
    const dow = (t) => (new Date(t).getUTCDay() + 6) % 7;
    const off = dow(start), cols = Math.ceil((off + (endT - start) / DAY + 1) / 7);
    const W = el.clientWidth || 320, gut = 26, gap = W < 700 ? 2 : 3;
    const cell = Math.max(9, Math.floor((W - gut - 2) / cols) - gap), step = cell + gap, top = 18;
    const SW = gut + cols * step, SH = top + 7 * step;
    const scroll = el$('div', 'nv-heat-scroll'), tip = el$('div', 'nv-tip'); tip.hidden = true;
    const svg = sv('svg', {width: SW, height: SH, viewBox: `0 0 ${SW} ${SH}`, role: 'img', 'aria-label': 'Mapa de calor de ' + year + ': un cuadro por día, más encendido mientras más se gastó ese día.'});
    if (!heatPlayed && !RM) svg.classList.add('nv-anim');
    ['L', '', 'M', '', 'V', '', 'D'].forEach((s, i) => { if (!s) return; const t = sv('text', {x: 0, y: top + i * step + cell * 0.82}); t.textContent = s; svg.append(t); });
    const today = Date.now(); let lastM = -1;
    for (let t = start; t <= endT; t += DAY) {
      const i = Math.round((t - start) / DAY) + off, col = Math.floor(i / 7), row = i % 7, d = new Date(t), key = d.toISOString().slice(0, 10), v = by.get(key) || 0, L = lvl(v);
      if (d.getUTCMonth() !== lastM && d.getUTCDate() <= 7) { lastM = d.getUTCMonth(); const mt = sv('text', {x: gut + (row === 0 ? col : col + 1) * step, y: 10}); mt.textContent = d.toLocaleDateString('es-CO', {month: 'short', timeZone: 'UTC'}).replace('.', ''); svg.append(mt); }
      const rc = sv('rect', {x: gut + col * step, y: top + row * step, width: cell, height: cell, rx: Math.min(3, cell / 4), class: 'd l' + L + (t > today ? ' fut' : ''), fill: HEAT[L]});
      rc.style.setProperty('--i', col);
      rc.addEventListener('pointerenter', () => { tip.replaceChildren(el$('div', 'nv-tip-s', d.toLocaleDateString('es-CO', {weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC'})), el$('b', null, v > 0 ? cop.format(v) : t > today ? 'Aún no llega' : 'Sin compras'));
        tip.hidden = false; const tw = tip.offsetWidth, x = gut + col * step + cell / 2 - scroll.scrollLeft; tip.style.left = clamp(x - tw / 2, 0, el.clientWidth - tw) + 'px'; tip.style.top = (top + row * step - tip.offsetHeight - 8) + 'px'; });
      rc.addEventListener('pointerleave', () => { tip.hidden = true; });
      svg.append(rc);
    }
    scroll.append(svg);
    const leg = el$('div', 'nv-heat-leg'); leg.append(el$('span', null, 'Menos')); HEAT.forEach((c) => { const i = el$('i'); i.style.setProperty('--c', c); leg.append(i); }); leg.append(el$('span', null, 'Más'));
    el.append(scroll, tip, leg);
    if (SW > W) scroll.scrollLeft = Math.max(0, gut + Math.floor((Math.round((Math.min(today, endT) - start) / DAY) + off) / 7) * step - W * 0.7);
    heatPlayed = true;
  });

  /* ================= Inclinación 3D de las cifras y navegación activa ================= */
  const root = document.querySelector('.nv');
  if (root) {
    let lastTile = null;
    const untilt = () => { if (lastTile) { for (const p of ['--ax', '--ay', '--ang']) lastTile.style.removeProperty(p); lastTile = null; } };
    if (matchMedia('(hover: hover)').matches) {
      root.addEventListener('pointermove', (ev) => {
        const c = ev.target.closest && ev.target.closest('.fz-tile'); if (!c || RM) { untilt(); return; }
        const r = c.getBoundingClientRect(), px = (ev.clientX - r.left) / r.width - 0.5, py = (ev.clientY - r.top) / r.height - 0.5;
        if (lastTile !== c) untilt(); lastTile = c;
        c.style.setProperty('--ax', (-py).toFixed(3)); c.style.setProperty('--ay', px.toFixed(3)); c.style.setProperty('--ang', (Math.hypot(px, py) * 18).toFixed(2) + 'deg');
      }, {passive: true});
      root.addEventListener('pointerleave', untilt);
    }
    const links = [...root.querySelectorAll('.fz-nav a[href^="#"]')];
    if (links.length && 'IntersectionObserver' in window) {
      const byId = new Map(); for (const a of links) { const s = document.getElementById(a.getAttribute('href').slice(1)); if (s) byId.set(s, a); }
      const io = new IntersectionObserver((es) => { for (const en of es) if (en.isIntersecting) { for (const a of links) { a.classList.remove('on'); a.removeAttribute('aria-current'); } const a = byId.get(en.target); if (a) { a.classList.add('on'); a.setAttribute('aria-current', 'true'); } } }, {rootMargin: '-25% 0px -65% 0px'});
      for (const s of byId.keys()) io.observe(s);
    }
  }
})();
