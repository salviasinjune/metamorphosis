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
  // A card's centre. For a project square that is still gliding, this is the spot it is heading to,
  // so the layout and physics work from where it will be, not from where it is drawn mid-glide.
  const center = el => {
    const r = rel(el.getBoundingClientRect()), g = el._g;
    return [r.x + r.w / 2 - (g ? g.lx : 0), r.y + r.h / 2 - (g ? g.ly : 0), r.w];
  };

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
  const EDGE = 12, MAIN_GAP = 10;
  /* Text cards can't sit on the main card. Given where a card wants to be (its centre, in world
     coordinates), move it just outside the main card. It goes back out the side it came from
     (so dragging into the main card makes the card stop at its edge and slide along it) and,
     if a page edge blocks that side, out the next best side. */
  function offMain(nx, ny, half, px, py) {
    const m = rel(main.getBoundingClientRect()), W = world.offsetWidth, H = world.offsetHeight;
    const L = m.x - MAIN_GAP - half, R = m.x + m.w + MAIN_GAP + half, T = m.y - MAIN_GAP - half, B = m.y + m.h + MAIN_GAP + half;
    if (!(nx > L && nx < R && ny > T && ny < B)) return [nx, ny];
    const lo = half + EDGE, fitsX = x => x >= lo && x <= W - lo, fitsY = y => y >= lo && y <= H - lo;
    const sides = [["l", nx - L, L, ny], ["r", R - nx, R, ny], ["t", ny - T, nx, T], ["b", B - ny, nx, B]];
    const cameFrom = px == null ? [] : sides.filter(([k]) => (k === "l" && px <= L) || (k === "r" && px >= R) || (k === "t" && py <= T) || (k === "b" && py >= B));
    const order = [...cameFrom.sort((a, b) => a[1] - b[1]), ...sides.sort((a, b) => a[1] - b[1])];
    for (const [, , x, y] of order) if (fitsX(x) && fitsY(y)) return [x, y];
    return [nx, ny];
  }
  /* A project square's spot is its base position (--x, --y, from the cluster layout) plus any
     offset from the visitor dragging it. Whenever the base moves, pull the offset back in so the
     square can't end up partly off the page. Works from the target spot, not the mid-glide one. */
  function fitSat(c, bx, by, passOver) {
    const fw = field.offsetWidth, fh = field.offsetHeight, half = c.offsetWidth / 2 + EDGE;
    bx = Math.min(Math.max(bx, half), fw - half); by = Math.min(Math.max(by, half), fh - half);
    c.style.setProperty("--x", bx / fw); c.style.setProperty("--y", by / fh);
    const o = c._o || (c._o = { x: 0, y: 0 });
    o.x = Math.min(Math.max(o.x, half - bx), fw - half - bx);
    o.y = Math.min(Math.max(o.y, half - by), fh - half - by);
    // While following a dragged Projects card the squares may pass over the main card (like a
    // dragged card can); they find a free spot once it is dropped.
    if (!passOver) {
      const f = rel(field.getBoundingClientRect()), [nx, ny] = offMain(f.x + bx + o.x, f.y + by + o.y, c.offsetWidth / 2);
      o.x = nx - f.x - bx; o.y = ny - f.y - by;
    }
    c.style.setProperty("--dx", o.x + "px"); c.style.setProperty("--dy", o.y + "px");
    glideSats(0);   // start the glide in this same frame, so it never flashes at its new spot
  }
  function place(el, x, y) {
    // Keep the whole card on screen, with room for its gentle floating drift (EDGE).
    const o = el._o, [cx, cy, size] = center(el), bx = cx - o.x, by = cy - o.y, h = size / 2 + EDGE;
    const W = world.offsetWidth, H = world.offsetHeight;
    o.x = Math.min(Math.max(x, h - bx), W - h - bx);
    o.y = Math.min(Math.max(y, h - by), H - h - by);
    el.style.setProperty("--dx", o.x + "px"); el.style.setProperty("--dy", o.y + "px");
    if (el === workCard) { if (el._follow) followSats(); else layoutSats(); }
    if (el._g) glideSats(0);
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
      if (Number.isFinite(x) && Number.isFinite(y)) fitSat(c, x + ddx, y + ddy, true);
    });
  }
  /* ── Each visitor's own arrangement, kept in their browser ──
     Where a visitor drags the squares is saved on their own device only, so every visitor
     can have a different layout. It is stored as a share of the page size, so it still fits
     if the window changes size. "Reset layout" in the footer puts everything back. */
  const LAYOUT_KEY = "portfolio-layout-v2";   // v2: new default spots, so older saved layouts are dropped
  const cardId = c => c.classList.contains("sat")
    ? "project:" + projects[projCards.indexOf(c)].name
    : ["sq-work", "sq-resume", "sq-hello", "sq-web"].find(k => c.classList.contains(k));
  // Only a layout the visitor made is saved: the page nudging squares into place by itself
  // (on a small screen, say) doesn't count, so a first visit doesn't show "Reset layout".
  let touched = false;
  function saveLayout() {
    if (!touched) return;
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
    touched = true;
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
      if (!c.classList.contains("sat")) c.classList.add("snap");
      c._o.x = 0; c._o.y = 0;
      c.style.setProperty("--dx", "0px"); c.style.setProperty("--dy", "0px");
    });
    layoutSats(); glideSats(0); touched = false;
    setTimeout(() => { cards.forEach(c => c.classList.remove("snap")); buildOrder(); draw(); }, 420);
    resetBtn.hidden = true;
  });

  function goHome(el) {
    if (!el._o.x && !el._o.y) return;
    if (!el.classList.contains("sat")) el.classList.add("snap");
    el._o.x = 0; el._o.y = 0;
    el.style.setProperty("--dx", "0px"); el.style.setProperty("--dy", "0px");
    if (el === workCard) layoutSats();
    if (el.classList.contains("sat")) { el._o = { x: 0, y: 0 }; glideSats(0); }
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
  /* For each project square, at the spot it is heading to: is it on the page, off the main card,
     clear of the other cards and of the squares checked before it, and near the Projects card? */
  function satSpots() {
    const fw = field.offsetWidth, fh = field.offsetHeight;
    return projCards.map(c => ({
      x: parseFloat(c.style.getPropertyValue("--x")) * fw + (c._o ? c._o.x : 0),
      y: parseFloat(c.style.getPropertyValue("--y")) * fh + (c._o ? c._o.y : 0),
      h: c.offsetWidth / 2,
    }));
  }
  function satFit(f, m, others) {
    const fw = field.offsetWidth, fh = field.offsetHeight, wr = rel(workCard.getBoundingClientRect());
    const wx = wr.x - f.x + wr.w / 2, wy = wr.y - f.y + wr.h / 2, spots = satSpots();
    const hits = (p, r, gap) => p.x + p.h + gap > r.x - f.x && p.x - p.h - gap < r.x - f.x + r.w && p.y + p.h + gap > r.y - f.y && p.y - p.h - gap < r.y - f.y + r.h;
    const ok = [];
    spots.forEach((p, i) => {
      ok[i] = Number.isFinite(p.x) && Number.isFinite(p.y) &&
        p.x - p.h >= EDGE && p.x + p.h <= fw - EDGE && p.y - p.h >= EDGE && p.y + p.h <= fh - EDGE &&
        !hits(p, m, MAIN_GAP) && !hits(p, wr, 2) && !others.some(o => hits(p, o, 2)) &&
        Math.hypot(p.x - wx, p.y - wy) < wr.w * 2.6 &&
        spots.every((q, j) => j >= i || !ok[j] || Math.abs(p.x - q.x) >= p.h + q.h || Math.abs(p.y - q.y) >= p.h + q.h);
    });
    return { ok, spots };
  }
  function layoutSats() {
    if (!n) return;
    const f = rel(field.getBoundingClientRect()), m = rel(main.getBoundingClientRect());
    const others = homeCards.filter(c => c !== workCard).map(c => rel(c.getBoundingClientRect()));
    // Leave squares that are still fine where they are. Only the ones that no longer fit move, each
    // to the nearest free spot, so they slide a short way instead of the whole cluster reshuffling.
    const fit = satFit(f, m, others), keepCount = fit.ok.filter(Boolean).length;
    if (keepCount === n) return;
    const sNow = parseFloat(projCards[0].style.getPropertyValue("--s"));
    let s0 = n <= 3 ? 10.5 : n <= 5 ? 9.5 : n <= 8 ? 8 : 7;
    const partial = keepCount > 0 && Number.isFinite(sNow);
    if (partial) s0 = sNow;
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
          if (x < half + EDGE || x > f.w - half - EDGE || y < half + EDGE || y > f.h - half - EDGE) continue;
          if (hit(x, y, m) || hit(x, y, wr) || others.some(o => hit(x, y, o))) continue;
          cands.push([x, y, ring]);
        }
      }
      if (partial && attempt === 0) {
        const taken = fit.spots.filter((p, i) => fit.ok[i]).map(p => [p.x, p.y]);
        const moves = [];
        let solved = true;
        projCards.forEach((c, i) => {
          if (fit.ok[i]) return;
          const p = fit.spots[i], from = Number.isFinite(p.x) ? [p.x, p.y] : [cx, cy];
          let best = null, bestD = Infinity;
          for (const q of cands) {
            if (taken.some(t => Math.abs(t[0] - q[0]) < size + g && Math.abs(t[1] - q[1]) < size + g)) continue;
            const d = Math.hypot(q[0] - from[0], q[1] - from[1]);
            if (d < bestD) { bestD = d; best = q; }
          }
          if (!best) { solved = false; return; }
          taken.push([best[0], best[1]]); moves.push([c, best]);
        });
        if (solved) {
          moves.forEach(([c, q]) => { c._o = { x: 0, y: 0 }; fitSat(c, q[0], q[1]); });
          return;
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
      projCards.forEach((c, i) => { c._o = { x: 0, y: 0 }; fitSat(c, picked[i][0], picked[i][1]); });
      return;
    }
    // No room for a neat cluster (a crowded phone screen, say): keep the squares at their size and
    // send each one that doesn't fit to the nearest free spot anywhere on the page, closest first.
    if (Number.isFinite(sNow)) projCards.forEach(c => c.style.setProperty("--s", sNow.toFixed(2)));
    const wr = rel(workCard.getBoundingClientRect()), fit2 = satFit(f, m, others);
    const blocks = [m, wr, ...others].map(r => ({ x: r.x - f.x, y: r.y - f.y, w: r.w, h: r.h }));
    const placed = fit2.spots.filter((p, i) => fit2.ok[i]);
    const free = (x, y, h) => x - h >= EDGE && x + h <= f.w - EDGE && y - h >= EDGE && y + h <= f.h - EDGE &&
      blocks.every(r => x + h + 6 <= r.x || x - h - 6 >= r.x + r.w || y + h + 6 <= r.y || y - h - 6 >= r.y + r.h) &&
      placed.every(q => Math.abs(q.x - x) >= q.h + h + 6 || Math.abs(q.y - y) >= q.h + h + 6);
    projCards.forEach((c, i) => {
      if (fit2.ok[i]) return;
      const p = fit2.spots[i], h = c.offsetWidth / 2;
      const from = Number.isFinite(p.x) ? [p.x, p.y] : [wr.x - f.x + wr.w / 2, wr.y - f.y + wr.h / 2];
      for (let r = 0; r < Math.max(f.w, f.h); r += 6) {
        for (let a = 0; a < 360; a += r ? 8 : 360) {
          const x = from[0] + r * Math.cos(a * Math.PI / 180), y = from[1] + r * Math.sin(a * Math.PI / 180);
          if (free(x, y, h)) { placed.push({ x, y, h }); c._o = { x: 0, y: 0 }; fitSat(c, x, y); return; }
        }
      }
    });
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

  /* ── Physics (kept subtle) ──
     Throw: a card let go while moving keeps gliding, slows down as if on ice, and bounces softly
     off the page edges and the main card. Bump: when cards overlap, a soft spring eases them
     apart along the line between their centres, so a pushed card slides away and curves around
     instead of being shoved in a straight line. It runs every frame while anything is moving. */
  const FRICTION = 5.5;              // per second: higher stops sooner
  const MIN_THROW = 260, MAX_THROW = 1500;   // px per second
  const GAP = 8;                     // space kept between bumping cards
  const SPRING = 55, EASE = 9;       // how firmly, and how quickly, overlapping cards separate
  const bodies = new Map();          // card -> velocity, for cards that are gliding
  let physRaf = 0, physLast = 0, dragCount = 0, physCalm = 0, lastDropped = null, rounds = 0, jam = 0;
  const targets = new Map();         // card -> spot it is gliding to, when the springs couldn't sort things out
  const textCards = cards;
  const movable = c => !c.classList.contains("focus");
  const vel = c => bodies.get(c) || (bodies.set(c, { x: 0, y: 0 }), bodies.get(c));

  function separate(dt) {
    let any = false;
    const live = textCards.filter(movable).map(c => { const [x, y] = center(c); return { c, x, y, h: c.offsetWidth / 2, held: c.classList.contains("dragging") }; });
    const ease = 1 - Math.exp(-EASE * dt);
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
      const A = live[i], B = live[j];
      // A project square never pushes a text card around; it is the one that moves aside.
      const aSat = A.c.classList.contains("sat"), bSat = B.c.classList.contains("sat");
      const aAnchor = A.held || (!aSat && bSat);
      const bAnchor = B.held || (!bSat && aSat);
      // Project squares sort themselves out among each other once things settle (layoutSats), so
      // the springs only nudge them out of a text card's way and never hold up settling.
      if ((aAnchor && bAnchor) || (aSat && bSat)) continue;
      const ox = A.h + B.h + GAP - Math.abs(B.x - A.x), oy = A.h + B.h + GAP - Math.abs(B.y - A.y);
      if (ox <= 0 || oy <= 0) continue;
      if (!aSat && !bSat) any = true;
      let dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy);
      if (d < .01) { dx = 1; dy = 0; d = 1; }
      dx /= d; dy /= d;
      const depth = Math.min(ox, oy);
      // A card already on the main card, or one that would be pushed onto it, is "against the wall":
      // the other card takes the push instead. A held card doesn't move; otherwise both share it.
      const wall = (P, sgn) => {
        const [tx, ty] = offMain(P.x + sgn * dx * depth, P.y + sgn * dy * depth, P.h);
        return Math.abs(tx - (P.x + sgn * dx * depth)) > .5 || Math.abs(ty - (P.y + sgn * dy * depth)) > .5;
      };
      const aWall = !aAnchor && wall(A, -1), bWall = !bAnchor && wall(B, 1);
      let share = aAnchor ? [0, 1] : bAnchor ? [1, 0] : [.5, .5];
      if (aWall && !bWall && !bAnchor) share = [0, 1];
      if (bWall && !aWall && !aAnchor) share = [1, 0];
      [[A, -1, share[0]], [B, 1, share[1]]].forEach(([P, sgn, part]) => {
        if (!part) return;
        const c = P.c;
        if (c === workCard && !c._follow && !calm) startFollow();
        const step = depth * part * (calm ? 1 : ease);
        // If the push would put it on the main card, it slides along the main card's edge instead.
        const [tx, ty] = offMain(P.x + sgn * dx * step, P.y + sgn * dy * step, P.h, P.x, P.y);
        place(c, c._o.x + (tx - P.x), c._o.y + (ty - P.y));
        if (!calm) { const v = vel(c); v.x += sgn * dx * depth * part * SPRING * dt; v.y += sgn * dy * depth * part * SPRING * dt; }
      });
    }
    return any;
  }
  /* Cards may pass over the main card while being dragged or gliding, but can't come to rest on it:
     any card on it that isn't being held eases off to the nearest open side. */
  function offMainCards(dt) {
    let any = false;
    const ease = calm ? 1 : 1 - Math.exp(-7 * dt);
    for (const c of textCards) {
      if (!movable(c) || c.classList.contains("dragging")) continue;
      const [cx, cy] = center(c), half = c.offsetWidth / 2, [tx, ty] = offMain(cx, cy, half);
      if (Math.abs(tx - cx) < .5 && Math.abs(ty - cy) < .5) continue;
      any = true;
      const v = bodies.get(c);
      if (v) { v.x *= .8; v.y *= .8; }   // settle into the new spot rather than bouncing past it
      if (c === workCard && !c._follow && !calm) startFollow();
      place(c, c._o.x + (tx - cx) * ease, c._o.y + (ty - cy) * ease);
    }
    return any;
  }
  /* If the springs leave cards on the main card or still overlapping (it can get crowded, on a
     phone especially), pick a free spot for each card in the way: the nearest spot that is on the
     page, off the main card and clear of the others. The card that was just dropped keeps its place
     if it can. The cards then glide to those spots. */
  function resolveLeftovers() {
    const W = world.offsetWidth, H = world.offsetHeight;
    const live = textCards.filter(movable).map(c => { const [x, y] = center(c); return { c, x, y, h: c.offsetWidth / 2 }; });
    live.sort((a, b) => (b.c === lastDropped) - (a.c === lastDropped));
    const placed = [];
    const clear = (x, y, h) => {
      if (x - h < EDGE || x + h > W - EDGE || y - h < EDGE || y + h > H - EDGE) return false;
      const [mx, my] = offMain(x, y, h);
      if (Math.abs(mx - x) > .5 || Math.abs(my - y) > .5) return false;
      return placed.every(q => Math.abs(q.x - x) >= q.h + h + GAP || Math.abs(q.y - y) >= q.h + h + GAP);
    };
    for (const P of live) {
      if (clear(P.x, P.y, P.h)) { placed.push(P); continue; }
      let best = null;
      const stepPx = Math.max(8, P.h / 3);
      for (let r = stepPx; r < Math.max(W, H) && !best; r += stepPx) {
        for (let a = 0; a < 360; a += 10) {
          const x = P.x + r * Math.cos(a * Math.PI / 180), y = P.y + r * Math.sin(a * Math.PI / 180);
          if (clear(x, y, P.h)) { best = { x, y }; break; }
        }
      }
      if (!best) { placed.push(P); continue; }
      placed.push({ ...P, x: best.x, y: best.y });
      targets.set(P.c, best);
      if (P.c === workCard && !workCard._follow && !calm) startFollow();
    }
  }
  function kickPhysics() {
    if (!physRaf) { physLast = performance.now(); physRaf = requestAnimationFrame(physStep); }
  }
  function physStep(t) {
    const dt = Math.min(.04, (t - physLast) / 1000 || .016); physLast = t;
    for (const [el, v] of bodies) {
      if (el.classList.contains("dragging") || !movable(el)) { bodies.delete(el); continue; }
      const wantX = el._o.x + v.x * dt, wantY = el._o.y + v.y * dt;
      place(el, wantX, wantY);
      if (Math.abs(el._o.x - wantX) > .5) v.x = -v.x * .35;    // soft bounce off a page edge
      if (Math.abs(el._o.y - wantY) > .5) v.y = -v.y * .35;
      const f = Math.exp(-FRICTION * dt); v.x *= f; v.y *= f;
    }
    let overlapping = false;
    if (targets.size) {
      // Glide each card to the free spot picked for it.
      const e = calm ? 1 : 1 - Math.exp(-8 * dt);
      for (const [c, tg] of targets) {
        if (c.classList.contains("dragging") || !movable(c)) { targets.delete(c); continue; }
        const [x, y] = center(c);
        place(c, c._o.x + (tg.x - x) * e, c._o.y + (tg.y - y) * e);
        if (Math.hypot(tg.x - x, tg.y - y) < .6) targets.delete(c);
      }
      overlapping = true;
    } else {
      overlapping = separate(dt) | offMainCards(dt);
      // Still tangled a moment after letting go (cards can keep nudging each other in a tight
      // spot)? Stop the springs and send the cards in the way to free spots instead.
      jam = overlapping && !dragCount ? jam + dt : 0;
      if (jam > .6 && rounds < 4) { rounds++; jam = 0; bodies.clear(); resolveLeftovers(); }
    }
    for (const [el, v] of bodies) {
      if (Math.hypot(v.x, v.y) < 10) bodies.delete(el);
    }
    draw();
    // Keep going until nothing is moving and nothing overlaps (give up after a few seconds if a
    // squeeze can't be solved, for example when cards are wedged between the main card and an edge).
    if (bodies.size || dragCount) { physCalm = 0; rounds = 0; } else physCalm += dt;
    if (bodies.size || dragCount || targets.size || (overlapping && physCalm < 4)) physRaf = requestAnimationFrame(physStep);
    else {
      physRaf = 0;
      // Project squares that ended up somewhere they don't fit (off on their own, or on a card)
      // glide to the nearest free spot by the Projects card.
      if (!workCard.classList.contains("dragging")) { workCard._follow = null; layoutSats(); draw(); }
      buildOrder(); saveLayout(); if (step) zoomTo(step, true);
    }
  }

  /* ── Dragging ── */
  cards.forEach(el => {
    el._o = { x: 0, y: 0 };
    let st = null;
    el.addEventListener("pointerdown", e => {
      if (e.button > 0 || e.target.closest(".close, a") || el.classList.contains("focus")) return;
      el.classList.remove("snap");
      bodies.delete(el);
      if (el._g && (el._g.lx || el._g.ly)) {     // grabbed mid-glide: it stays where it is shown
        el._o.x += el._g.lx; el._o.y += el._g.ly;
        el.style.setProperty("--dx", el._o.x + "px"); el.style.setProperty("--dy", el._o.y + "px");
        el._g.dx += el._g.lx; el._g.dy += el._g.ly;
        el._g.lx = el._g.ly = el._g.vx = el._g.vy = 0;
        el.style.setProperty("--lx", "0px"); el.style.setProperty("--ly", "0px");
      }
      st = { px: e.clientX, py: e.clientY, ox: el._o.x, oy: el._o.y, moved: false, trail: [[performance.now(), e.clientX, e.clientY]] };
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener("pointermove", e => {
      if (!st) return;
      const dx = (e.clientX - st.px) / k, dy = (e.clientY - st.py) / k;
      if (!st.moved) {
        if (Math.hypot(dx, dy) * k < 4) return;
        st.moved = true; touched = true; el.classList.add("dragging"); el.style.zIndex = ++z; dragCount++;
        if (el === workCard && !el._follow) startFollow();
      }
      place(el, st.ox + dx, st.oy + dy);
      kickPhysics();
      const now = performance.now();
      st.trail.push([now, e.clientX, e.clientY]);
      while (st.trail.length > 2 && now - st.trail[0][0] > 90) st.trail.shift();
    });
    const end = e => {
      if (!st) return;
      const moved = st.moved, trail = st.trail; st = null;
      if (moved) dragCount = Math.max(0, dragCount - 1);
      el.classList.remove("dragging");
      if (!moved) {   // a click zooms to the card
        if (e.target.closest("a")) return;
        clearTimeout(el._click);
        const zoom = () => { const i = indexOf(el); if (i !== step) go(i); };
        // A card that has been moved can be double-clicked to send it home; wait a moment to see
        // whether a second click is coming, so that double-click doesn't also zoom in.
        if (el._o.x || el._o.y) el._click = setTimeout(zoom, 260); else zoom();
        return;
      }
      // How fast was it moving when let go? (the last ~90 ms of the drag)
      const a = trail[0], b = trail[trail.length - 1], span = (b[0] - a[0]) / 1000;
      let vx = span > .01 ? (b[1] - a[1]) / span / k : 0, vy = span > .01 ? (b[2] - a[2]) / span / k : 0;
      const speed = Math.hypot(vx, vy);
      if (speed > MAX_THROW) { vx *= MAX_THROW / speed; vy *= MAX_THROW / speed; }
      if (!calm && performance.now() - b[0] < 60 && speed > MIN_THROW) { bodies.set(el, { x: vx, y: vy }); kickPhysics(); return; }
      lastDropped = el;
      if (Math.hypot(el._o.x, el._o.y) < center(el)[2] * .22) { if (el === workCard && el._follow) { el._follow = null; layoutSats(); } goHome(el); return; }
      kickPhysics();   // settles bumps, moves it off the main card if dropped there, then saves
    };
    el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
    el.addEventListener("dblclick", () => { clearTimeout(el._click); goHome(el); });
    el.addEventListener("keydown", e => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], n = (e.shiftKey ? 5 : 1) * 16;
      if (d) { e.preventDefault(); touched = true; el.style.zIndex = ++z; place(el, el._o.x + d[0] * n, el._o.y + d[1] * n); buildOrder(); saveLayout(); }
      else if (e.key === "Escape") { if (el._o.x || el._o.y) goHome(el); else go(0); }
      else if (e.key === "Enter" && e.target === el) { const i = indexOf(el); if (i > 0 && i !== step) go(i); }
    });
  });

  const refresh = () => {
    homeCards.forEach(el => { if (!el.classList.contains("focus")) place(el, el._o.x, el._o.y); });
    if (!step) layoutSats();
    buildOrder();
    if (step) zoomTo(step, true);
    draw(); kickPhysics();
  };
  new ResizeObserver(refresh).observe(stage);
  // The main card grows a little once its fonts load; re-check that nothing sits on it then.
  new ResizeObserver(() => {
    homeCards.forEach(el => { if (!el.classList.contains("focus")) place(el, el._o.x, el._o.y); });
    layoutSats(); draw(); kickPhysics();
  }).observe(main);
  document.fonts && document.fonts.ready.then(draw);
  layoutSats(); restoreLayout(); buildOrder();
  projCards.forEach(c => { c._g = null; });   // on load, squares start where they belong (no glide)
  zoomTo(0); draw();

  /* Text cards drift inside a small box around their spot. The plain and clear squares roam the whole
     stage, bouncing off its edges and off the main card, so nothing but the text cards ever covers it. */
  const items = [...document.querySelectorAll(".float")].map(el => {
    const a = Math.random() * Math.PI * 2, sp = 7 + Math.random() * 5;
    return { el, R: 9, x: (Math.random() - .5) * 8, y: (Math.random() - .5) * 8, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp };
  });
  const roamers = [...document.querySelectorAll(".deco")].map(el => {
    const a = Math.random() * Math.PI * 2, sp = 16 + Math.random() * 20;
    return { el, clear: el.classList.contains("clear"), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, sp,
             rot: +(el.dataset.r || 0), spin: (Math.random() - .5) * 24 };
  });

  const PAD = 10;
  function bounds() {
    const f = rel(field.getBoundingClientRect()), m = rel(main.getBoundingClientRect());
    const box = (r, p) => ({ l: r.x - f.x - p, t: r.y - f.y - p, r: r.x - f.x + r.w + p, b: r.y - f.y + r.h + p });
    // Decoration only: the roaming squares ignore the text cards (they drift underneath them) and
    // only bounce off the page edges and the main card.
    return { w: f.w, h: f.h, m: box(m, PAD), obs: [box(m, PAD)] };
  }
  function settle(it, B) {          // keep a square inside the stage and outside the main card
    const h = it.size / 2;
    if (it.px < h) { it.px = h; it.vx = Math.abs(it.vx); } else if (it.px > B.w - h) { it.px = B.w - h; it.vx = -Math.abs(it.vx); }
    if (it.py < h) { it.py = h; it.vy = Math.abs(it.vy); } else if (it.py > B.h - h) { it.py = B.h - h; it.vy = -Math.abs(it.vy); }
    for (const m of (B.obs || [B.m])) {
      const l = it.px - h, r = it.px + h, t = it.py - h, b = it.py + h;
      if (!(r > m.l && l < m.r && b > m.t && t < m.b)) continue;
      const push = [[r - m.l, "l"], [m.r - l, "r"], [b - m.t, "t"], [m.b - t, "b"]].sort((p, q) => p[0] - q[0])[0];
      if (push[1] === "l") { it.px -= push[0]; it.vx = -Math.abs(it.vx); }
      else if (push[1] === "r") { it.px += push[0]; it.vx = Math.abs(it.vx); }
      else if (push[1] === "t") { it.py -= push[0]; it.vy = -Math.abs(it.vy); }
      else { it.py += push[0]; it.vy = Math.abs(it.vy); }
    }
    // A square can be wedged between two obstacles; the main card always wins, so it never covers it.
    const m = B.m, l = it.px - h, r = it.px + h, t = it.py - h, b = it.py + h;
    if (r > m.l && l < m.r && b > m.t && t < m.b) {
      const push = [[r - m.l, "l"], [m.r - l, "r"], [b - m.t, "t"], [m.b - t, "b"]].sort((p, q) => p[0] - q[0])[0];
      if (push[1] === "l") it.px -= push[0]; else if (push[1] === "r") it.px += push[0];
      else if (push[1] === "t") it.py -= push[0]; else it.py += push[0];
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

  /* Project squares glide to wherever they are sent (following the Projects card, moving to a free
     spot, going home) on a soft spring instead of jumping. Their real spot changes at once; what is
     drawn trails behind it by a "lag" that the spring eases back to zero. Because the spring keeps
     its speed when the spot keeps moving, following a dragged card stays smooth instead of
     restarting a fresh animation on every mouse move. Each square has a slightly different
     springiness, so the cluster flows after the card rather than moving as one block. */
  function glideSats(dt) {
    if (calm) return;                            // reduced motion: squares just move
    const fw = field.offsetWidth, fh = field.offsetHeight;
    projCards.forEach((c, i) => {
      const st = c.style;
      const xf = parseFloat(st.getPropertyValue("--x")), yf = parseFloat(st.getPropertyValue("--y"));
      const dx = parseFloat(st.getPropertyValue("--dx")) || 0, dy = parseFloat(st.getPropertyValue("--dy")) || 0;
      if (!Number.isFinite(xf) || !Number.isFinite(yf)) return;
      const g = c._g || (c._g = { lx: 0, ly: 0, vx: 0, vy: 0, xf, yf, dx, dy });
      const held = c.classList.contains("dragging");
      // Its spot moved: it stays where it is drawn and glides over. Old and new spots are both
      // measured at the page's current size, so a change in page size alone moves nothing.
      if (!held) { g.lx -= (xf - g.xf) * fw + dx - g.dx; g.ly -= (yf - g.yf) * fh + dy - g.dy; }
      g.xf = xf; g.yf = yf; g.dx = dx; g.dy = dy;
      if (held) g.lx = g.ly = g.vx = g.vy = 0;  // a square being dragged sits right under the pointer
      if (!g.lx && !g.ly && !g.vx && !g.vy) {
        if (g.shown) { st.setProperty("--lx", "0px"); st.setProperty("--ly", "0px"); g.shown = false; }
        return;
      }
      g.shown = true;
      const w = 7.2 - (i % 4) * .7;             // springiness (critically damped: no wobble)
      g.vx += (-w * w * g.lx - 2 * w * g.vx) * dt; g.vy += (-w * w * g.ly - 2 * w * g.vy) * dt;
      g.lx += g.vx * dt; g.ly += g.vy * dt;
      if (Math.hypot(g.lx, g.ly) < .3 && Math.hypot(g.vx, g.vy) < 3) g.lx = g.ly = g.vx = g.vy = 0;
      st.setProperty("--lx", g.lx.toFixed(2) + "px"); st.setProperty("--ly", g.ly.toFixed(2) + "px");
    });
  }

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
      glideSats(dt);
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
