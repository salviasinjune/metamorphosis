// Floating squares: dragging, scroll-to-zoom, line drawing and motion.
import { projects } from "./projects.js";

(() => {
  const stage = document.getElementById("stage"), world = document.getElementById("world"), main = document.getElementById("main");
  const field = document.getElementById("field"), linesSvg = document.getElementById("lines");
  const esc = t => String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  /* ── Project squares, built from src/projects.js ── */
  const projCards = projects.map((p, i) => {
    const el = document.createElement("div");
    el.className = `sq sat pv${(i + 1) % 4}`;
    el.tabIndex = 0;
    el.setAttribute("role", "group"); el.setAttribute("aria-roledescription", "draggable card");
    el.setAttribute("aria-label", `${p.name}. Drag to move, or use the arrow keys.`);
    el.style.setProperty("--i", i);
    const meta = [p.kind, p.year].filter(Boolean).join(" · ");
    const link = p.link ? `<p><a href="${esc(p.link)}" target="_blank" rel="noopener noreferrer">${esc(p.linkLabel || "Visit site")} ↗</a></p>` : "";
    el.innerHTML = `<div class="float"><div class="face">
        <p class="label"><span>Project</span><span>${String(i + 1).padStart(2, "0")}</span></p>
        <p class="title">${esc(p.name)}</p>
        <div class="more"><p>${esc(p.description)}</p>${link}</div>
        <div class="rule"></div>
        <p class="small"><span>${esc(meta)}</span><b aria-hidden="true">↗</b></p>
      </div></div>`;
    if (Math.max(...p.name.split(/\s+/).map(w => w.length)) > 8) el.classList.add("longword");
    field.insertBefore(el, field.querySelector(".deco"));
    return el;
  });
  const n = projects.length;
  document.getElementById("proj-count").textContent = `${n} project${n === 1 ? "" : "s"}`;

  const cards = [...document.querySelectorAll(".sq")];
  const homeCards = cards.filter(c => c.classList.contains("home"));
  const workCard = document.querySelector(".sq-work");
  // Gold lines: main card to each home card, and the Projects card to each of its project squares.
  const pairs = [...homeCards.map(c => [main, c]), ...projCards.map(c => [workCard, c])];
  linesSvg.innerHTML = pairs.map(() => "<line></line>").join("");
  const lines = [...linesSvg.querySelectorAll("line")];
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
    pairs.forEach(([a, b], i) => {
      const [x1, y1] = center(a === main ? main : a.querySelector(".float")), [x2, y2] = center(b.querySelector(".float"));
      lines[i].setAttribute("x1", x1); lines[i].setAttribute("y1", y1);
      lines[i].setAttribute("x2", x2); lines[i].setAttribute("y2", y2);
    });
  }

  /* Move a card by an offset from its home spot, kept inside the stage. */
  const EDGE = 12;
  /* A project square's spot is its base position (--x, --y, from the cluster layout) plus any
     offset from the visitor dragging it. Whenever the base moves, pull the offset back in so the
     square can't end up partly off the page. Works from the target spot, not the mid-glide one. */
  function fitSat(c, bx, by) {
    const fw = field.offsetWidth, fh = field.offsetHeight, half = c.offsetWidth / 2 + EDGE;
    bx = Math.min(Math.max(bx, half), fw - half); by = Math.min(Math.max(by, half), fh - half);
    c.style.setProperty("--x", bx / fw); c.style.setProperty("--y", by / fh);
    const o = c._o || (c._o = { x: 0, y: 0 });
    o.x = Math.min(Math.max(o.x, half - bx), fw - half - bx);
    o.y = Math.min(Math.max(o.y, half - by), fh - half - by);
    c.style.setProperty("--dx", o.x + "px"); c.style.setProperty("--dy", o.y + "px");
  }
  function place(el, x, y) {
    // Keep the whole card on screen, with room for its gentle floating drift (EDGE).
    const o = el._o, [cx, cy, size] = center(el), bx = cx - o.x, by = cy - o.y, h = size / 2 + EDGE;
    const W = world.offsetWidth, H = world.offsetHeight;
    o.x = Math.min(Math.max(x, h - bx), W - h - bx);
    o.y = Math.min(Math.max(y, h - by), H - h - by);
    el.style.setProperty("--dx", o.x + "px"); el.style.setProperty("--dy", o.y + "px");
    if (el === workCard) { if (el._follow) followSats(); else layoutSats(); }
    draw();
  }
  /* While the Projects card is being dragged, its project squares keep their arrangement and
     drift along behind it (the CSS gives them a soft, trailing glide). They only rearrange into
     new free spots once the card is dropped, and they glide there too instead of jumping. */
  function startFollow() {
    const fw = field.offsetWidth, fh = field.offsetHeight;
    workCard._follow = {
      o: { x: workCard._o.x, y: workCard._o.y },
      at: projCards.map(c => [parseFloat(c.style.getPropertyValue("--x")) * fw, parseFloat(c.style.getPropertyValue("--y")) * fh]),
    };
  }
  function followSats() {
    const fw = field.offsetWidth, fh = field.offsetHeight, f = workCard._follow;
    const ddx = workCard._o.x - f.o.x, ddy = workCard._o.y - f.o.y;
    projCards.forEach((c, i) => {
      const [x, y] = f.at[i];
      if (Number.isFinite(x) && Number.isFinite(y)) fitSat(c, x + ddx, y + ddy);
    });
  }
  /* ── Each visitor's own arrangement, kept in their browser ──
     Where a visitor drags the squares is saved on their own device only, so every visitor
     can have a different layout. It is stored as a share of the page size, so it still fits
     if the window changes size. "Reset layout" in the footer puts everything back. */
  const LAYOUT_KEY = "portfolio-layout-v1";
  const cardId = c => c.classList.contains("sat")
    ? "project:" + projects[projCards.indexOf(c)].name
    : ["sq-work", "sq-resume", "sq-hello", "sq-web"].find(k => c.classList.contains(k));
  function saveLayout() {
    const W = world.offsetWidth || 1, H = world.offsetHeight || 1, saved = {};
    cards.forEach(c => { if (c._o && (c._o.x || c._o.y)) saved[cardId(c)] = [+(c._o.x / W).toFixed(4), +(c._o.y / H).toFixed(4)]; });
    try {
      if (Object.keys(saved).length) localStorage.setItem(LAYOUT_KEY, JSON.stringify(saved));
      else localStorage.removeItem(LAYOUT_KEY);
    } catch (err) { /* storage blocked: the layout just won't be remembered */ }
    resetBtn.hidden = !Object.keys(saved).length;
  }
  function restoreLayout() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(LAYOUT_KEY) || "null"); } catch (err) { saved = null; }
    if (!saved || typeof saved !== "object") return;
    const W = world.offsetWidth, H = world.offsetHeight;
    const apply = c => {
      const v = saved[cardId(c)];
      if (Array.isArray(v) && v.length === 2 && v.every(Number.isFinite)) place(c, v[0] * W, v[1] * H);
    };
    homeCards.forEach(apply);   // the Projects card first, so its project squares cluster around its new spot
    layoutSats();
    projCards.forEach(apply);
    resetBtn.hidden = !Object.keys(saved).length;
  }
  const resetBtn = document.getElementById("reset-layout");
  resetBtn.addEventListener("click", () => {
    try { localStorage.removeItem(LAYOUT_KEY); } catch (err) { /* nothing to clear */ }
    go(0);
    cards.forEach(c => {
      if (!c._o.x && !c._o.y) return;
      c.classList.add("snap"); c._o.x = 0; c._o.y = 0;
      c.style.setProperty("--dx", "0px"); c.style.setProperty("--dy", "0px");
    });
    layoutSats();
    setTimeout(() => { cards.forEach(c => c.classList.remove("snap")); buildOrder(); draw(); }, 420);
    resetBtn.hidden = true;
  });

  function goHome(el) {
    if (!el._o.x && !el._o.y) return;
    el.classList.add("snap"); el._o.x = 0; el._o.y = 0;
    el.style.setProperty("--dx", "0px"); el.style.setProperty("--dy", "0px");
    if (el === workCard) layoutSats();
    if (el.classList.contains("sat")) el._o = { x: 0, y: 0 };
    setTimeout(() => { el.classList.remove("snap"); buildOrder(); saveLayout(); if (step) zoomTo(step, true); }, 420);
  }

  /* ── Zoom steps: overview, then the cards in reading order of where they sit now ── */
  // Overview, the Projects cluster, each project, then Résumé, Contact and Coursework.
  const CLUSTER = { cluster: true };
  let ORDER = [null], NAMES = ["Overview"];
  const NAME_OF = { "sq-resume": "Résumé", "sq-hello": "Contact", "sq-web": "Coursework" };
  /* Scroll order follows where the cards are: the left side of the main card from top to bottom,
     then the right side from top to bottom. Drag a card to the top left and it becomes the first stop.
     The Projects card brings its project squares along right after it. */
  function buildOrder() {
    const cur = ORDER[step];
    // Left of the divider first (top to bottom), then right of it (top to bottom).
    const readingOrder = (list, divider) => list
      .map(c => { const [x, y] = center(c); return { c, side: x < divider ? 0 : 1, y }; })
      .sort((a, b) => a.side - b.side || a.y - b.y)
      .map(o => o.c);
    const sorted = readingOrder(homeCards, center(main)[0]);
    // The project squares follow the same page-wide rule (left side of the main card first),
    // so dragging one changes its turn too.
    const projOrder = readingOrder(projCards, center(main)[0]);
    ORDER = [null]; NAMES = ["Overview"];
    for (const c of sorted) {
      if (c === workCard) { ORDER.push(CLUSTER, ...projOrder); NAMES.push("Projects", ...projOrder.map(c => projects[projCards.indexOf(c)].name)); }
      else { ORDER.push(c); NAMES.push(NAME_OF[[...c.classList].find(k => NAME_OF[k])] || "Card"); }
    }
    step = cur ? Math.max(0, ORDER.indexOf(cur)) : 0;
    setSteps();
  }
  const indexOf = el => ORDER.indexOf(el === workCard ? CLUSTER : el);
  const steps = document.getElementById("steps");
  function setSteps() {
    steps.innerHTML = NAMES.map((n, i) => `<button type="button" aria-label="${esc(n)}" title="${esc(n)}" data-i="${i}"></button>`).join("");
    steps.querySelectorAll("button").forEach(b => b.addEventListener("click", () => go(+b.dataset.i)));
    steps.querySelectorAll("button").forEach((b, j) => b.setAttribute("aria-current", j === step));
  }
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
    world.classList.toggle("cluster", el === CLUSTER);
    steps.querySelectorAll("button").forEach((b, j) => b.setAttribute("aria-current", j === i));
    if (!quiet) { cards.forEach(c => c.classList.add("morph")); clearTimeout(morphT); morphT = setTimeout(() => cards.forEach(c => c.classList.remove("morph")), 1000); }
    if (!el) { k = 1; world.style.transform = ""; world.style.setProperty("--k", 1); return; }
    if (el === CLUSTER) {
      // Camera: glide in until the Projects card and its project squares fill the view.
      // Use each card's resting size, so a card that is still shrinking back doesn't skew the framing.
      // Project squares dragged far away from the Projects card are left out of the framing,
      // so the camera always moves in on the group instead of staying zoomed out.
      const box = c => { const [x, y] = center(c), w = c._base || c.offsetWidth; return { x: x - w / 2, y: y - w / 2, w, h: w, cx: x, cy: y }; };
      const wb = box(workCard), reach = wb.w * 2.6;
      const rs = [wb, ...projCards.map(box).filter(r => Math.hypot(r.cx - wb.cx, r.cy - wb.cy) <= reach)];
      const l = Math.min(...rs.map(r => r.x)), t = Math.min(...rs.map(r => r.y));
      const r = Math.max(...rs.map(r => r.x + r.w)), b = Math.max(...rs.map(r => r.y + r.h));
      const W = world.offsetWidth, H = world.offsetHeight;
      k = Math.min(2.4, (W * .78) / (r - l), (H * .78) / (b - t));
      let fx = (l + r) / 2, fy = (t + b) / 2;
      if (k < 1.5) { k = 1.5; fx = wb.cx; fy = wb.cy; }
      world.style.setProperty("--k", k);
      world.style.transform = `translate(${W / 2 - fx * k}px, ${H / 2 - fy * k}px) scale(${k})`;
      return;
    }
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

  /* Place the project squares in a cluster around the Projects card: try spots on rings around it,
     keep them on screen and clear of the main card, the other cards and each other, nearest ring first. */
  function layoutSats() {
    if (!n) return;
    const f = rel(field.getBoundingClientRect()), m = rel(main.getBoundingClientRect());
    const others = homeCards.filter(c => c !== workCard).map(c => rel(c.getBoundingClientRect()));
    let s0 = n <= 3 ? 10.5 : n <= 5 ? 9.5 : n <= 8 ? 8 : 7;
    for (let attempt = 0; attempt < 8; attempt++, s0 *= .9) {
      projCards.forEach(c => c.style.setProperty("--s", s0.toFixed(2)));
      const em = parseFloat(getComputedStyle(projCards[0]).fontSize) || 14;
      const size = s0 * em, g = Math.max(10, size * .14), half = size / 2;
      const wr = rel(workCard.getBoundingClientRect()), cx = wr.x - f.x + wr.w / 2, cy = wr.y - f.y + wr.h / 2;
      const hit = (x, y, r) => x + half + g > r.x - f.x && x - half - g < r.x - f.x + r.w && y + half + g > r.y - f.y && y - half - g < r.y - f.y + r.h;
      const cands = [];
      for (let ring = 0; ring < 4; ring++) {
        const R = wr.w / 2 * 1.08 + half + g + ring * (size + g);
        for (let a = 0; a < 360; a += 8) {
          const x = cx + R * Math.cos(a * Math.PI / 180), y = cy + R * Math.sin(a * Math.PI / 180);
          if (x < half + 4 || x > f.w - half - 4 || y < half + 4 || y > f.h - half - 4) continue;
          if (hit(x, y, m) || hit(x, y, wr) || others.some(o => hit(x, y, o))) continue;
          cands.push([x, y, ring]);
        }
      }
      const picked = [];
      while (picked.length < n) {
        let best = null, bestScore = -Infinity;
        for (const c of cands) {
          if (picked.some(p => Math.abs(p[0] - c[0]) < size + g && Math.abs(p[1] - c[1]) < size + g)) continue;
          const spread = picked.length ? Math.min(...picked.map(p => Math.hypot(p[0] - c[0], p[1] - c[1]))) : 0;
          const score = Math.min(spread, (size + g) * 1.6) - c[2] * (size + g) * 1.2;
          if (score > bestScore) { bestScore = score; best = c; }
        }
        if (!best) break;
        picked.push(best);
      }
      if (picked.length < n) continue;
      // First project in the list takes the earliest spot in the scroll order: left side first, then right.
      const mxf = m.x - f.x + m.w / 2;
      picked.sort((p, q) => (p[0] >= mxf) - (q[0] >= mxf) || p[1] - q[1]);
      projCards.forEach((c, i) => fitSat(c, picked[i][0], picked[i][1]));
      return;
    }
  }

  /* One scroll gesture moves one stop. A fast flick, a spun mouse wheel or a trackpad's
     coasting all arrive as a burst of wheel events; once a burst has moved a stop, the rest
     of it is ignored until the scrolling pauses briefly, so it can't overshoot. */
  const PAUSE = 200;            // ms of quiet that ends a gesture
  let acc = 0, lastWheel = 0, gestureDone = false;
  addEventListener("wheel", e => {
    const now = performance.now();
    if (now - lastWheel > PAUSE) { gestureDone = false; acc = 0; }
    lastWheel = now;
    // Let the open card's own text scroll first, then move to the next card.
    const m = e.target.closest && e.target.closest(".sq.focus .more");
    if (m && m.scrollHeight > m.clientHeight + 1) {
      const down = e.deltaY > 0;
      if ((down && m.scrollTop + m.clientHeight < m.scrollHeight - 1) || (!down && m.scrollTop > 0)) { acc = 0; gestureDone = true; return; }
    }
    e.preventDefault();
    if (gestureDone || now < lockUntil) { acc = 0; return; }
    acc += e.deltaY;
    if (Math.abs(acc) > 40) { go(step + Math.sign(acc)); acc = 0; gestureDone = true; }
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
      if (e.button > 0 || e.target.closest(".close, a") || el.classList.contains("focus")) return;
      el.classList.remove("snap");
      st = { px: e.clientX, py: e.clientY, ox: el._o.x, oy: el._o.y, moved: false };
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener("pointermove", e => {
      if (!st) return;
      const dx = (e.clientX - st.px) / k, dy = (e.clientY - st.py) / k;
      if (!st.moved) {
        if (Math.hypot(dx, dy) * k < 4) return;
        st.moved = true; el.classList.add("dragging"); el.style.zIndex = ++z;
        if (el === workCard) startFollow();
      }
      place(el, st.ox + dx, st.oy + dy);
    });
    const end = e => {
      if (!st) return;
      const moved = st.moved; st = null; el.classList.remove("dragging");
      if (el === workCard && el._follow) { el._follow = null; layoutSats(); draw(); }
      if (!moved) { if (e.target.closest("a")) return; const i = indexOf(el); if (i !== step) go(i); return; }   // a click zooms to the card
      if (Math.hypot(el._o.x, el._o.y) < center(el)[2] * .22) goHome(el);
      else { buildOrder(); saveLayout(); if (step) zoomTo(step, true); }
    };
    el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
    el.addEventListener("dblclick", () => goHome(el));
    el.addEventListener("keydown", e => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], n = (e.shiftKey ? 5 : 1) * 16;
      if (d) { e.preventDefault(); el.style.zIndex = ++z; place(el, el._o.x + d[0] * n, el._o.y + d[1] * n); buildOrder(); saveLayout(); }
      else if (e.key === "Escape") { if (el._o.x || el._o.y) goHome(el); else go(0); }
      else if (e.key === "Enter" && e.target === el) { const i = indexOf(el); if (i > 0 && i !== step) go(i); }
    });
  });

  const refresh = () => {
    homeCards.forEach(el => { if (!el.classList.contains("focus")) place(el, el._o.x, el._o.y); });
    if (!step) layoutSats();
    buildOrder();
    if (step) zoomTo(step, true);
    draw();
  };
  new ResizeObserver(refresh).observe(stage);
  document.fonts && document.fonts.ready.then(draw);
  layoutSats(); restoreLayout(); buildOrder();
  zoomTo(0); draw();

  /* Text cards drift inside a small box around their spot. The plain and clear squares roam the whole
     stage, bouncing off its edges and off the main card, so nothing but the text cards ever covers it. */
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
