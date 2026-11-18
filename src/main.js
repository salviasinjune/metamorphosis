// Floating squares: dragging, scroll-to-zoom, line drawing and motion.
(() => {
  const stage = document.getElementById("stage"), world = document.getElementById("world"), main = document.getElementById("main");
  const lines = [...document.querySelectorAll("#lines line")], cards = [...document.querySelectorAll(".sq")];
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let z = 10, k = 1;

  /* A screen rectangle, in the world's own unscaled coordinates. */
  function rel(r) {
    // Use the scale the world has right now (mid-zoom too), not the zoom it is heading to.
    const w = world.getBoundingClientRect(), s = w.width / world.offsetWidth || 1;
    return { x: (r.left - w.left) / s, y: (r.top - w.top) / s, w: r.width / s, h: r.height / s };
  }
  const center = el => { const r = rel(el.getBoundingClientRect()); return [r.x + r.w / 2, r.y + r.h / 2, r.w]; };

  /* Gold lines from the big card to each small card. */
  /* Each clear square holds a sharp copy of the background, lined up with the real one behind it. */
  const clears = [...document.querySelectorAll(".deco.clear")].map(el => {
    const sh = document.createElement("div"); sh.className = "sharp";
    document.querySelectorAll(".bg > i, .bg > .ghost").forEach(n => sh.appendChild(n.cloneNode(true)));
    sh.querySelectorAll("i").forEach(n => { n.style.filter = "none"; });
    el.appendChild(sh); return { el, sh };
  });
  function align() {
    for (const c of clears) {
      const r = c.el.getBoundingClientRect(), s = r.width / (c.el.offsetWidth || 1) || 1;
      const l = r.left + c.el.clientLeft * s, t = r.top + c.el.clientTop * s;
      c.sh.style.transform = `scale(${1 / s}) translate(${-l}px, ${-t}px)`;
    }
  }
  function draw() {
    align();
    const [mx, my] = center(main);
    cards.forEach((c, i) => {
      const [x, y] = center(c.querySelector(".float"));
      lines[i].setAttribute("x1", mx); lines[i].setAttribute("y1", my);
      lines[i].setAttribute("x2", x); lines[i].setAttribute("y2", y);
    });
  }

  /* Move a card by an offset from its home spot, kept inside the stage. */
  function place(el, x, y) {
    const o = el._o, [cx, cy, size] = center(el), bx = cx - o.x, by = cy - o.y, h = size / 2;
    const W = world.offsetWidth, H = world.offsetHeight;
    o.x = Math.min(Math.max(x, h - bx), W - h - bx);
    o.y = Math.min(Math.max(y, h - by), H - h - by);
    el.style.setProperty("--dx", o.x + "px"); el.style.setProperty("--dy", o.y + "px");
    draw();
  }
  function goHome(el) {
    if (!el._o.x && !el._o.y) return;
    el.classList.add("snap"); el._o.x = 0; el._o.y = 0;
    el.style.setProperty("--dx", "0px"); el.style.setProperty("--dy", "0px");
    setTimeout(() => { el.classList.remove("snap"); if (step) zoomTo(step, true); }, 420);
  }

  /* ── Zoom steps: overview, then top, left, bottom, right ── */
  const ORDER = [null, ".sq-work", ".sq-resume", ".sq-hello", ".sq-web"].map(q => q && document.querySelector(q));
  const NAMES = ["Overview", "Projects", "Résumé", "Contact", "Coursework"];
  const steps = document.getElementById("steps");
  steps.innerHTML = NAMES.map((n, i) => `<button type="button" aria-label="${n}" data-i="${i}"></button>`).join("");
  steps.querySelectorAll("button").forEach(b => b.addEventListener("click", () => go(+b.dataset.i)));
  let step = 0, lockUntil = 0;
  const toContact = () => go(ORDER.indexOf(document.querySelector(".sq-hello")));
  document.getElementById("to-contact").addEventListener("click", toContact);
  document.getElementById("footer-email").addEventListener("click", e => { e.preventDefault(); toContact(); });
  document.getElementById("copy-email").addEventListener("click", e => {
    e.stopPropagation();
    const b = e.currentTarget, t = document.getElementById("email-text").textContent;
    const done = () => { b.textContent = "Copied"; setTimeout(() => { b.textContent = "Copy"; }, 1600); };
    try { navigator.clipboard.writeText(t).then(done, () => { getSelection().selectAllChildren(document.getElementById("email-text")); }); }
    catch (err) { getSelection().selectAllChildren(document.getElementById("email-text")); }
  });
  cards.forEach(c => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "close"; b.textContent = "×"; b.setAttribute("aria-label", "Close zoomed view");
    b.addEventListener("click", e => { e.stopPropagation(); go(0); });
    c.querySelector(".face").appendChild(b);
  });

  let morphT = 0;
  function zoomTo(i, quiet) {
    const el = ORDER[i];
    cards.forEach(c => { if (!c.classList.contains("focus") && !c.classList.contains("morph")) c._base = c.offsetWidth; });
    cards.forEach(c => c.classList.toggle("focus", c === el));
    world.classList.toggle("zoomed", !!el);
    steps.querySelectorAll("button").forEach((b, j) => b.setAttribute("aria-current", j === i));
    if (!quiet) { cards.forEach(c => c.classList.add("morph")); clearTimeout(morphT); morphT = setTimeout(() => cards.forEach(c => c.classList.remove("morph")), 1000); }
    if (!el) { k = 1; world.style.transform = ""; world.style.setProperty("--k", 1); return; }
    // Camera: fly toward the card, like the zoom version.
    const [cx, cy] = center(el), W = world.offsetWidth, H = world.offsetHeight, size = el._base || 150, narrow = innerWidth <= 760;
    k = Math.min(2.6, (H * .62) / size, (W * .66) / size);
    world.style.setProperty("--k", k);
    world.style.transform = `translate(${W / 2 - cx * k}px, ${H / 2 - cy * k}px) scale(${k})`;
    // Card: grow in place to a large panel. Its size is divided by the zoom so it ends up filling most of the stage.
    const w = narrow ? W : Math.min(W * .8, 1000), h = H * (narrow ? .94 : .86);
    el.style.setProperty("--fw", w / k + "px"); el.style.setProperty("--fh", h / k + "px");
    el.style.zIndex = ++z;
    if (!quiet) el.focus({ preventScroll: true });
  }
  function go(i) {
    i = Math.max(0, Math.min(ORDER.length - 1, i));
    if (i === step) return;
    step = i; lockUntil = performance.now() + (calm ? 150 : 850);
    zoomTo(step);
  }

  let acc = 0;
  addEventListener("wheel", e => {
    // Let the open card's own text scroll first, then move to the next card.
    const m = e.target.closest && e.target.closest(".sq.focus .more");
    if (m && m.scrollHeight > m.clientHeight + 1) {
      const down = e.deltaY > 0;
      if ((down && m.scrollTop + m.clientHeight < m.scrollHeight - 1) || (!down && m.scrollTop > 0)) { acc = 0; return; }
    }
    e.preventDefault();
    if (performance.now() < lockUntil) { acc = 0; return; }
    acc += e.deltaY;
    if (Math.abs(acc) > 50) { go(step + Math.sign(acc)); acc = 0; }
  }, { passive: false });
  let ty = null;
  addEventListener("touchstart", e => { ty = e.target.closest(".sq, .steps") ? null : e.touches[0].clientY; }, { passive: true });
  addEventListener("touchend", e => {
    if (ty === null) return;
    const d = ty - e.changedTouches[0].clientY; ty = null;
    if (Math.abs(d) > 40) go(step + Math.sign(d));
  });
  addEventListener("keydown", e => {
    if (e.target.closest && e.target.closest(".sq")) return;
    if (["ArrowDown", "PageDown", " "].includes(e.key)) { e.preventDefault(); go(step + 1); }
    else if (["ArrowUp", "PageUp"].includes(e.key)) { e.preventDefault(); go(step - 1); }
    else if (e.key === "Escape" || e.key === "Home") go(0);
  });

  /* ── Dragging ── */
  cards.forEach(el => {
    el._o = { x: 0, y: 0 };
    let st = null;
    el.addEventListener("pointerdown", e => {
      if (e.button > 0 || e.target.closest(".close") || el.classList.contains("focus")) return;
      el.classList.remove("snap");
      st = { px: e.clientX, py: e.clientY, ox: el._o.x, oy: el._o.y, moved: false };
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener("pointermove", e => {
      if (!st) return;
      const dx = (e.clientX - st.px) / k, dy = (e.clientY - st.py) / k;
      if (!st.moved) { if (Math.hypot(dx, dy) * k < 4) return; st.moved = true; el.classList.add("dragging"); el.style.zIndex = ++z; }
      place(el, st.ox + dx, st.oy + dy);
    });
    const end = () => {
      if (!st) return;
      const moved = st.moved; st = null; el.classList.remove("dragging");
      if (!moved) { const i = ORDER.indexOf(el); if (i !== step) go(i); return; }   // a click zooms to the card
      if (Math.hypot(el._o.x, el._o.y) < center(el)[2] * .22) goHome(el);
      else if (step) zoomTo(step, true);
    };
    el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
    el.addEventListener("dblclick", () => goHome(el));
    el.addEventListener("keydown", e => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], n = (e.shiftKey ? 5 : 1) * 16;
      if (d) { e.preventDefault(); el.style.zIndex = ++z; place(el, el._o.x + d[0] * n, el._o.y + d[1] * n); }
      else if (e.key === "Escape") { if (el._o.x || el._o.y) goHome(el); else go(0); }
    });
  });

  const refresh = () => {
    cards.forEach(el => { if (!el.classList.contains("focus")) place(el, el._o.x, el._o.y); });
    if (step) zoomTo(step, true);
    draw();
  };
  new ResizeObserver(refresh).observe(stage);
  document.fonts && document.fonts.ready.then(draw);
  zoomTo(0); draw();

  /* Text cards drift inside a small box around their spot. The plain and clear squares roam the whole
     stage, bouncing off its edges and off the main card, so nothing but the text cards ever covers it. */
  const field = document.getElementById("field");
  const items = [...document.querySelectorAll(".float")].map(el => {
    const a = Math.random() * Math.PI * 2, sp = 7 + Math.random() * 5;
    return { el, R: 9, x: (Math.random() - .5) * 8, y: (Math.random() - .5) * 8, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp };
  });
  const roamers = [...document.querySelectorAll(".deco")].map(el => {
    const a = Math.random() * Math.PI * 2, sp = 16 + Math.random() * 20;
    return { el, clear: el.classList.contains("clear"), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
             rot: +(el.dataset.r || 0), spin: (Math.random() - .5) * 24 };
  });
  const PAD = 10;
  function bounds() {
    const f = rel(field.getBoundingClientRect()), m = rel(main.getBoundingClientRect());
    return { w: f.w, h: f.h, m: { l: m.x - f.x - PAD, t: m.y - f.y - PAD, r: m.x - f.x + m.w + PAD, b: m.y - f.y + m.h + PAD } };
  }
  function settle(it, B) {          // keep a square inside the stage and outside the main card
    const h = it.size / 2;
    if (it.px < h) { it.px = h; it.vx = Math.abs(it.vx); } else if (it.px > B.w - h) { it.px = B.w - h; it.vx = -Math.abs(it.vx); }
    if (it.py < h) { it.py = h; it.vy = Math.abs(it.vy); } else if (it.py > B.h - h) { it.py = B.h - h; it.vy = -Math.abs(it.vy); }
    const m = B.m, l = it.px - h, r = it.px + h, t = it.py - h, b = it.py + h;
    if (r > m.l && l < m.r && b > m.t && t < m.b) {
      const push = [[r - m.l, "l"], [m.r - l, "r"], [b - m.t, "t"], [m.b - t, "b"]].sort((p, q) => p[0] - q[0])[0];
      if (push[1] === "l") { it.px -= push[0]; it.vx = -Math.abs(it.vx); }
      else if (push[1] === "r") { it.px += push[0]; it.vx = Math.abs(it.vx); }
      else if (push[1] === "t") { it.py -= push[0]; it.vy = -Math.abs(it.vy); }
      else { it.py += push[0]; it.vy = Math.abs(it.vy); }
    }
  }
  function placeRoamers(reset) {
    const f = rel(field.getBoundingClientRect()), B = bounds();
    for (const it of roamers) {
      const keep = it.px != null && !reset ? [it.px / it.w0, it.py / it.h0] : null;
      it.el.style.transform = "none";
      const r = rel(it.el.getBoundingClientRect());
      it.size = it.el.offsetWidth; it.bx = r.x - f.x + r.w / 2; it.by = r.y - f.y + r.h / 2;
      if (keep) { it.px = keep[0] * B.w; it.py = keep[1] * B.h; } else { it.px = it.bx; it.py = it.by; }
      it.w0 = B.w; it.h0 = B.h;
      settle(it, B); paint(it);
    }
  }
  const paint = it => { it.el.style.transform = `translate(${(it.px - it.bx).toFixed(2)}px, ${(it.py - it.by).toFixed(2)}px) rotate(${it.clear ? 0 : it.rot.toFixed(2)}deg)`; };
  placeRoamers(true); draw();
  new ResizeObserver(() => { placeRoamers(false); draw(); }).observe(stage);

  if (!calm) {
    let last = performance.now();
    (function tick(t) {
      const dt = Math.min(.05, (t - last) / 1000); last = t;
      for (const it of items) {
        if (it.el.parentElement.classList.contains("dragging")) continue;
        const damp = (it.el.parentElement.classList.contains("focus") ? .15 : 1) / Math.max(1, k);
        it.x += it.vx * dt; it.y += it.vy * dt;
        if (it.x > it.R) { it.x = it.R; it.vx = -Math.abs(it.vx); } else if (it.x < -it.R) { it.x = -it.R; it.vx = Math.abs(it.vx); }
        if (it.y > it.R) { it.y = it.R; it.vy = -Math.abs(it.vy); } else if (it.y < -it.R) { it.y = -it.R; it.vy = Math.abs(it.vy); }
        const rot = (it.x / it.R) * .8 * damp;
        it.el.style.transform = `translate(${(it.x * damp).toFixed(2)}px, ${(it.y * damp).toFixed(2)}px) rotate(${rot.toFixed(2)}deg)`;
      }
      const B = bounds();
      for (const it of roamers) {
        it.px += it.vx * dt; it.py += it.vy * dt; it.rot += it.spin * dt;
        settle(it, B); paint(it);
      }
      draw();
      requestAnimationFrame(tick);
    })(last);
  }
})();
