// Hand-drawn SVG charts: no library, sized to their container, with hover and keyboard reading.
(function () {
  "use strict";

  const NS = "http://www.w3.org/2000/svg";
  const css = getComputedStyle(document.documentElement);
  const token = (name) => css.getPropertyValue(name).trim();
  const C = {
    s1: token("--series-1"),
    s2: token("--series-2"),
    grid: token("--rule"),
    surface: token("--bg-raised") || "#241F18",
    text: token("--text"),
    muted: token("--muted"),
  };

  function el(name, attrs, parent) {
    const node = document.createElementNS(NS, name);
    for (const k in attrs) node.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(node);
    return node;
  }

  function makeTip(plot) {
    const tip = document.createElement("div");
    tip.className = "tip";
    tip.hidden = true;
    plot.appendChild(tip);
    return tip;
  }

  // Place the tooltip beside a point, flipping to the other side near the right edge.
  function placeTip(tip, plot, x, y) {
    tip.hidden = false;
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    let left = x + 14;
    if (left + w > plot.clientWidth) left = x - w - 14;
    let top = Math.max(0, y - h / 2);
    tip.style.transform = `translate(${Math.max(0, left)}px, ${top}px)`;
  }

  function niceTicks(max, step) {
    const ticks = [];
    for (let v = 0; v <= max + 1e-9; v += step) ticks.push(v);
    return ticks;
  }

  /* ---------- Line chart ---------- */
  function lineChart(plot, cfg) {
    const surface = cfg.surface || C.surface;
    const tip = makeTip(plot);
    let svg, state;

    function draw() {
      const W = plot.clientWidth;
      if (!W) return;
      const H = cfg.height || 300;
      const m = { t: 22, r: 18, b: 34, l: cfg.leftPad || 44 };
      const iw = W - m.l - m.r;
      const ih = H - m.t - m.b;
      const n = cfg.labels.length;
      if (iw < 80) return; // container not laid out yet; ResizeObserver calls again
      const x = (i) => m.l + (n === 1 ? iw / 2 : (i * iw) / (n - 1));
      const y = (v) => m.t + ih - (v / cfg.yMax) * ih;

      if (svg) svg.remove();
      svg = el("svg", { width: W, height: H, "aria-hidden": "true" });
      plot.insertBefore(svg, tip);

      // Highlight band (e.g. holiday months) sits behind everything.
      if (cfg.band) {
        const half = iw / (n - 1) / 2;
        const x0 = x(cfg.band.from) - half;
        const x1 = Math.min(x(cfg.band.to) + half, m.l + iw + 8);
        el("rect", { x: x0, y: m.t, width: x1 - x0, height: ih, fill: "#EFE7D6", "fill-opacity": 0.045 }, svg);
        const t = el("text", { x: x0 + 6, y: m.t - 8, class: "band-label" }, svg);
        t.textContent = cfg.band.label;
      }

      // Gridlines and y ticks
      for (const v of niceTicks(cfg.yMax, cfg.yStep)) {
        el("line", { x1: m.l, x2: m.l + iw, y1: y(v), y2: y(v), stroke: C.grid, "stroke-width": 1 }, svg);
        const t = el("text", { x: m.l - 8, y: y(v) + 4, "text-anchor": "end" }, svg);
        t.textContent = cfg.yFormat(v);
      }

      // X labels; thin them out on narrow screens
      const every = iw / n < 34 ? 2 : 1;
      cfg.labels.forEach((lab, i) => {
        if (i % every && i !== n - 1) return;
        const t = el("text", { x: x(i), y: H - 10, "text-anchor": "middle" }, svg);
        t.textContent = lab;
      });

      // Series
      cfg.series.forEach((s) => {
        const pts = s.values.map((v, i) => [x(i), y(v)]);
        const solidEnd = cfg.partialLast ? pts.length - 1 : pts.length;
        const line = el("path", {
          d: "M" + pts.slice(0, solidEnd).map((p) => p.join(",")).join("L"),
          fill: "none", stroke: s.color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round",
        }, svg);
        if (!plot.classList.contains("drawn")) {
          // Hide the line behind its own dash so it can be traced in when it scrolls into view.
          const len = line.getTotalLength();
          line.style.strokeDasharray = len;
          line.style.strokeDashoffset = len;
          line.classList.add("draw-line");
        }
        if (cfg.partialLast) {
          // The last period is incomplete: draw its segment dashed.
          const a = pts[pts.length - 2], b = pts[pts.length - 1];
          const seg = el("path", { d: `M${a.join(",")}L${b.join(",")}`, fill: "none", stroke: s.color, "stroke-width": 2, "stroke-dasharray": "4 4", "stroke-linecap": "round", class: "draw-dot" }, svg);
          seg.style.transitionDelay = "1.4s";
        }
        pts.forEach((p, i) => {
          const hollow = cfg.partialLast && i === pts.length - 1;
          const dot = el("circle", {
            cx: p[0], cy: p[1], r: 4,
            fill: hollow ? surface : s.color,
            stroke: hollow ? s.color : surface,
            "stroke-width": 2,
            class: "draw-dot",
          }, svg);
          dot.style.transitionDelay = (0.2 + (i / pts.length) * 1.4).toFixed(2) + "s";
        });
        // End value label (selective: only the last point)
        if (cfg.endLabels) {
          const last = pts[pts.length - 1];
          const t = el("text", { x: last[0] + 9, y: last[1] + 4 + (s.endNudge || 0), class: "val" }, svg);
          t.textContent = cfg.valueFormat(s.values[s.values.length - 1]);
        }
      });

      // Crosshair layer
      const cross = el("line", { y1: m.t, y2: m.t + ih, stroke: C.muted, "stroke-width": 1, opacity: 0 }, svg);
      const rings = cfg.series.map((s) => el("circle", { r: 6, fill: s.color, stroke: surface, "stroke-width": 2, opacity: 0 }, svg));

      state = { x, y, m, iw, n, cross, rings };
      if (state.active != null) show(state.active);
    }

    function show(i) {
      if (!state) return;
      state.active = i;
      const { x, y, cross, rings } = state;
      cross.setAttribute("x1", x(i));
      cross.setAttribute("x2", x(i));
      cross.setAttribute("opacity", 0.6);
      cfg.series.forEach((s, k) => {
        rings[k].setAttribute("cx", x(i));
        rings[k].setAttribute("cy", y(s.values[i]));
        rings[k].setAttribute("opacity", 1);
      });
      tip.innerHTML =
        `<strong>${cfg.tipLabels ? cfg.tipLabels[i] : cfg.labels[i]}</strong>` +
        cfg.series.map((s) => `<span class="row"><span class="dot" style="--c:${s.color}"></span>${s.name}: ${cfg.valueFormat(s.values[i])}</span>`).join("");
      const topY = Math.min(...cfg.series.map((s) => y(s.values[i])));
      placeTip(tip, plot, x(i), topY);
    }

    function hide() {
      if (!state) return;
      state.active = null;
      tip.hidden = true;
      state.cross.setAttribute("opacity", 0);
      state.rings.forEach((r) => r.setAttribute("opacity", 0));
    }

    function indexFromEvent(e) {
      const rect = plot.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const { m, iw, n } = state;
      return Math.max(0, Math.min(n - 1, Math.round(((px - m.l) / iw) * (n - 1))));
    }

    plot.addEventListener("pointermove", (e) => state && show(indexFromEvent(e)));
    plot.addEventListener("pointerleave", hide);
    plot.addEventListener("blur", hide);
    plot.addEventListener("keydown", (e) => {
      if (!state) return;
      const cur = state.active == null ? -1 : state.active;
      if (e.key === "ArrowRight") { show(Math.min(state.n - 1, cur + 1)); e.preventDefault(); }
      else if (e.key === "ArrowLeft") { show(Math.max(0, cur < 0 ? 0 : cur - 1)); e.preventDefault(); }
      else if (e.key === "Escape") hide();
    });

    new ResizeObserver(draw).observe(plot);
  }

  /* ---------- Horizontal bar chart ---------- */
  function barChart(plot, cfg) {
    const tip = makeTip(plot);
    let svg, rows = [];

    function roundedEnd(x0, yTop, w, h, r) {
      r = Math.min(r, w, h / 2);
      // Square at the baseline (left), 4px rounded at the data end (right).
      return `M${x0},${yTop}H${x0 + w - r}Q${x0 + w},${yTop} ${x0 + w},${yTop + r}V${yTop + h - r}Q${x0 + w},${yTop + h} ${x0 + w - r},${yTop + h}H${x0}Z`;
    }

    function draw() {
      const W = plot.clientWidth;
      if (!W) return;
      const n = cfg.data.length;
      const band = 52;
      const barH = 22;
      const m = { t: 4, r: 56, b: 30, l: cfg.leftPad || 92 };
      const H = m.t + n * band + m.b;
      const iw = W - m.l - m.r; if (iw < 80) return;
      const x = (v) => m.l + (v / cfg.xMax) * iw;

      if (svg) svg.remove();
      svg = el("svg", { width: W, height: H, "aria-hidden": "true" });
      plot.insertBefore(svg, tip);

      for (const v of niceTicks(cfg.xMax, cfg.xStep)) {
        el("line", { x1: x(v), x2: x(v), y1: m.t, y2: m.t + n * band, stroke: C.grid, "stroke-width": 1 }, svg);
        const t = el("text", { x: x(v), y: H - 8, "text-anchor": "middle" }, svg);
        t.textContent = cfg.format(v);
      }

      rows = cfg.data.map((d, i) => {
        const cy = m.t + i * band + band / 2;
        const lab = el("text", { x: m.l - 12, y: cy + 4, "text-anchor": "end" }, svg);
        lab.textContent = d.label;
        const bar = el("path", { d: roundedEnd(x(0), cy - barH / 2, x(d.value) - x(0), barH, 4), fill: cfg.color, class: "grow-bar" }, svg);
        bar.style.transitionDelay = i * 0.12 + "s";
        const val = el("text", { x: x(d.value) + 8, y: cy + 4, class: "val" }, svg);
        val.textContent = cfg.format(d.value);
        // Hit target: the whole row band, larger than the bar itself
        const hit = el("rect", { x: 0, y: cy - band / 2, width: W, height: band, fill: "transparent" }, svg);
        hit.addEventListener("pointerenter", () => show(i));
        return { cy, end: x(d.value) };
      });
    }

    function show(i) {
      const d = cfg.data[i];
      const r = rows[i];
      tip.innerHTML = `<strong>${d.label} discount</strong><span class="row">Median margin: ${cfg.format(d.value)}</span><span class="row">Orders: ${d.count.toLocaleString("en-US")}</span>`;
      placeTip(tip, plot, Math.min(r.end, plot.clientWidth - 40), r.cy);
      plot.dataset.active = i;
    }
    function hide() { tip.hidden = true; delete plot.dataset.active; }

    plot.addEventListener("pointerleave", hide);
    plot.addEventListener("blur", hide);
    plot.addEventListener("keydown", (e) => {
      const cur = plot.dataset.active == null ? -1 : +plot.dataset.active;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") { show(Math.min(cfg.data.length - 1, cur + 1)); e.preventDefault(); }
      else if (e.key === "ArrowUp" || e.key === "ArrowLeft") { show(Math.max(0, cur - 1)); e.preventDefault(); }
      else if (e.key === "Escape") hide();
    });

    new ResizeObserver(draw).observe(plot);
  }

  const pct = (v) => (Number.isInteger(v) ? v : v.toFixed(1)) + "%";
  const pct1 = (v) => v.toFixed(1) + "%";
  const num = (v) => v.toLocaleString("en-US");

  /* ---------- Data (computed in Python from the cleaned datasets) ---------- */
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  const season = document.querySelector("#chart-season .plot");
  if (season) {
    lineChart(season, {
      labels: months,
      tipLabels: monthNames,
      yMax: 50, yStep: 10,
      yFormat: pct,
      valueFormat: pct1,
      band: { from: 10, to: 11, label: "Nov and Dec" },
      height: 320,
      series: [
        { name: "Discount rate", color: C.s1, values: [11.3, 11.3, 11.2, 11.2, 11.2, 11.2, 24.3, 11.2, 16.3, 11.2, 33.5, 33.3] },
        { name: "Profit margin", color: C.s2, values: [46.7, 46.5, 46.6, 47.0, 46.9, 46.8, 38.0, 46.7, 43.7, 46.7, 29.5, 29.8] },
      ],
    });
  }

  const bands = document.querySelector("#chart-bands .plot");
  if (bands) {
    barChart(bands, {
      xMax: 60, xStep: 20,
      format: pct,
      color: C.s2,
      leftPad: 82,
      data: [
        { label: "0 to 10%", value: 51.1, count: 33125 },
        { label: "10 to 20%", value: 46.9, count: 46398 },
        { label: "20 to 30%", value: 40.6, count: 16752 },
        { label: "Over 30%", value: 26.9, count: 17284 },
      ],
    });
  }

  const netflix = document.querySelector("#chart-netflix .plot");
  if (netflix) {
    lineChart(netflix, {
      labels: ["2015", "2016", "2017", "2018", "2019", "2020", "2021"],
      tipLabels: ["2015", "2016", "2017", "2018", "2019", "2020", "2021 (Jan to Sep)"],
      yMax: 1500, yStep: 500,
      yFormat: num,
      valueFormat: num,
      partialLast: true,
      surface: token("--bg"),
      leftPad: 48,
      height: 280,
      series: [
        { name: "Movies", color: C.s1, values: [56, 253, 838, 1237, 1424, 1284, 993] },
        { name: "TV shows", color: C.s2, values: [26, 176, 349, 412, 592, 595, 505] },
      ],
    });
  }
  /* ---------- Page motion and small interactions ---------- */
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Run a callback once, the first time an element is well inside the viewport.
  function onVisible(node, cb, threshold = 0.3) {
    if (!("IntersectionObserver" in window)) return cb(node);
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) { io.unobserve(e.target); cb(e.target); }
      });
    }, { threshold, rootMargin: "0px 0px -8% 0px" });
    io.observe(node);
  }

  // Charts trace themselves in when seen
  document.querySelectorAll(".plot").forEach((plot) => {
    const play = () => {
      plot.classList.add("drawn");
      plot.querySelectorAll(".draw-line").forEach((l) => (l.style.strokeDashoffset = 0));
    };
    if (reduce) {
      plot.classList.add("drawn");
      return;
    }
    onVisible(plot, () => requestAnimationFrame(play), 0.4);
  });

  // Section content rises in as it scrolls into view; groups stagger
  const groups = [
    ".roles > li", ".facts > div", ".steps > li", ".tool-list > div", ".cert-table tbody tr", ".edu > div", ".contact-links > li",
  ];
  const singles = [
    ".exp h2", ".exp-company", ".case-kicker", ".case h2", ".case-lede", ".case .chart", ".chart-narrow", ".caveat", ".screenshot", ".case-links",
    ".more > h2", ".project", ".toolkit h2", ".certs h2", ".also", ".about h2", ".about-text > p",
    ".contact h2", ".contact-lede", ".contact-mail-row",
  ];
  const revealables = new Set();
  singles.forEach((sel) => document.querySelectorAll(sel).forEach((n) => revealables.add(n)));
  groups.forEach((sel) => document.querySelectorAll(sel).forEach((n, i) => {
    n.style.setProperty("--d", Math.min(i, 6) * 80 + "ms");
    revealables.add(n);
  }));
  revealables.forEach((n) => {
    n.setAttribute("data-reveal", "");
    onVisible(n, () => n.classList.add("is-in"), 0.15);
  });

  // Underline sweep under the headline numbers
  document.querySelectorAll(".mark").forEach((n) => onVisible(n, () => n.classList.add("is-in"), 0.8));

  // Key figures count up from zero
  document.querySelectorAll("[data-count]").forEach((n) => {
    const target = parseFloat(n.dataset.count);
    const dec = parseInt(n.dataset.decimals || "0", 10);
    const fmt = (v) => {
      const s = Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
      return (v < 0 ? "−" : "") + s;
    };
    if (reduce) return;
    n.textContent = fmt(0);
    onVisible(n, () => {
      const t0 = performance.now();
      const dur = 1500;
      const tick = (t) => {
        const k = Math.min(1, (t - t0) / dur);
        const eased = 1 - Math.pow(1 - k, 3);
        n.textContent = fmt(target * eased);
        if (k < 1) requestAnimationFrame(tick);
        else n.textContent = fmt(target);
      };
      requestAnimationFrame(tick);
    }, 0.6);
  });

  // Stage light follows the pointer across the hero
  const stage = document.querySelector(".hero-stage");
  const light = document.querySelector(".spotlight");
  if (stage && light && !reduce && matchMedia("(pointer: fine)").matches) {
    let raf = 0, px = 0, py = 0;
    stage.addEventListener("pointermove", (e) => {
      const r = stage.getBoundingClientRect();
      px = e.clientX - r.left;
      py = e.clientY - r.top;
      if (!raf) raf = requestAnimationFrame(() => {
        light.style.setProperty("--x", px + "px");
        light.style.setProperty("--y", py + "px");
        raf = 0;
      });
    });
  }

  // Reading progress, header edge and back-to-top button
  const head = document.querySelector(".site-head");
  const bar = document.querySelector(".progress span");
  const toTop = document.querySelector(".to-top");
  let ticking = false;
  function onScroll() {
    const max = document.documentElement.scrollHeight - innerHeight;
    const y = scrollY;
    if (bar) bar.style.setProperty("--p", max > 0 ? (y / max).toFixed(4) : 0);
    if (head) head.classList.toggle("scrolled", y > 8);
    if (toTop) toTop.classList.toggle("show", y > innerHeight * 0.9);
    ticking = false;
  }
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();

  // Highlight the menu link of the section on screen
  const links = [...document.querySelectorAll(".site-head nav a")];
  const byId = new Map(links.map((a) => [a.getAttribute("href").slice(1), a]));
  if ("IntersectionObserver" in window) {
    const spy = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        links.forEach((a) => a.classList.remove("active"));
        const a = byId.get(e.target.id);
        if (a) a.classList.add("active");
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    ["top", "experience", "work", "certificates", "about", "contact"].forEach((id) => {
      const s = document.getElementById(id);
      if (s) spy.observe(s);
    });
  }

  // Phone menu
  const menuBtn = document.querySelector(".menu-btn");
  const nav = document.getElementById("site-nav");
  if (menuBtn && nav) {
    const setOpen = (open) => {
      menuBtn.setAttribute("aria-expanded", String(open));
      menuBtn.querySelector(".menu-label").textContent = open ? "Close" : "Menu";
      nav.classList.toggle("open", open);
    };
    menuBtn.addEventListener("click", () => setOpen(menuBtn.getAttribute("aria-expanded") !== "true"));
    nav.addEventListener("click", (e) => { if (e.target.closest("a")) setOpen(false); });
    addEventListener("keydown", (e) => { if (e.key === "Escape") setOpen(false); });
  }

  // Copy email
  document.querySelectorAll("[data-copy]").forEach((btn) => {
    const status = btn.parentElement.querySelector(".copy-status");
    btn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(btn.dataset.copy);
        btn.textContent = "Copied";
        if (status) status.textContent = "Email copied to clipboard";
      } catch {
        btn.textContent = "Select the address to copy";
        if (status) status.textContent = "Copy blocked by the browser. Select the address above instead.";
      }
      setTimeout(() => {
        btn.textContent = "Copy email";
        if (status) status.textContent = "";
      }, 2200);
    });
  });
})();
