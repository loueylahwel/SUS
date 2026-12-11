/* SUS public dashboard. Data: window.SUS_RESULTS (data/results.js, written by `python -m sus.export`). */
(function () {
  "use strict";
  const R = window.SUS_RESULTS;
  if (!R) {
    document.getElementById("panel").innerHTML = '<p class="empty">No results found. Run <code>python -m sus.export data/fox8_events.csv</code> first.</p>';
    return;
  }

  const $ = (id) => document.getElementById(id);
  const fmt = (n) => n.toLocaleString("en-US");
  const pct = (x) => {
    const v = x * 100;
    return (v > 0 && v < 1 ? v.toFixed(1) : Math.round(v)) + "%";
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const cssVar = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const OTHER = "Other";
  const MIN_ENGAGEMENTS = 50; // below this a number is a hint, not a measurement

  // Fake-share colour bins (also used for the legend, the bars and the table).
  const BINS = [
    { test: (r) => r === 0, v: "--s0", label: "0%" },
    { test: (r) => r < 0.10, v: "--s1", label: "under 10%" },
    { test: (r) => r < 0.25, v: "--s2", label: "10–25%" },
    { test: (r) => r < 0.50, v: "--s3", label: "25–50%" },
    { test: () => true, v: "--s4", label: "50% or more" },
  ];
  const shade = (ratio) => cssVar(BINS.find((b) => b.test(ratio)).v);
  const colorOf = (m) => (!m || !m.total ? cssVar("--nodata") : shade(m.ratio));
  // Darker versions of the same scale, readable as text on white.
  const ink = (m) => (!m || !m.total ? "#9AA3B5" : m.ratio >= 0.5 ? cssVar("--s4") : m.ratio >= 0.25 ? cssVar("--s3")
    : m.ratio >= 0.10 ? "#C0561E" : m.ratio > 0 ? "#A8741A" : cssVar("--muted"));

  const countries = R.countries;
  const byCode = new Map(countries.map((c) => [c.code, c]));
  const byNumeric = new Map(countries.map((c) => [c.numeric, c]));
  const byName = new Map(countries.map((c) => [c.name.toLowerCase(), c]));
  const withData = countries.filter((c) => c.total);

  // The agendas, most faked first, "Other" last.
  const AGENDAS = R.world.agendas.filter((a) => a.agenda !== OTHER).sort((a, b) => b.ratio - a.ratio)
    .concat(R.world.agendas.filter((a) => a.agenda === OTHER));

  let selected = null;
  let lens = null; // null = all topics, otherwise an agenda name

  /* ---------- Numbers under the current lens ---------- */
  const EMPTY = { total: 0, suspicious: 0, ratio: 0 };
  function metric(c, agenda = lens) {
    if (!c) return EMPTY;
    if (!agenda) return c;
    return (c.agendas || []).find((a) => a.agenda === agenda) || EMPTY;
  }
  const topAgendaOf = (c) => {
    const list = (c.agendas || []).filter((a) => a.suspicious);
    return list.find((a) => a.agenda !== OTHER) || list[0] || null;
  };
  function ranking() {
    return countries.filter((c) => metric(c).total >= MIN_ENGAGEMENTS).sort((a, b) => metric(b).ratio - metric(a).ratio);
  }

  /* ---------- Headline stats ---------- */
  const topAgenda = AGENDAS[0];
  const ICONS = {
    alert: '<svg viewBox="0 0 24 24"><path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4M12 17.5v.01"/></svg>',
    target: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></svg>',
    globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
    info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/></svg>',
  };
  $("stats").innerHTML = `
    <div class="stat"><div class="ico hot">${ICONS.alert}</div>
      <div class="big hot" data-count="${R.world.ratio * 100}" data-suffix="%">${pct(R.world.ratio)}</div>
      <p>of hashtag engagement worldwide came from suspicious accounts</p></div>
    <div class="stat"><div class="ico">${ICONS.target}</div>
      <div class="big">${esc(topAgenda.agenda)}</div>
      <p>is the most fake-pushed agenda: ${pct(topAgenda.ratio)} of its engagement is suspicious. <a href="#map" id="see-top">See it on the map</a></p></div>
    <div class="stat"><div class="ico">${ICONS.globe}</div>
      <div class="big"><span data-count="${withData.length}">${withData.length}</span> <small>of ${countries.length}</small></div>
      <p>countries appear in this dataset. The rest show as “no data”.</p></div>`;
  $("see-top").addEventListener("click", () => setLens(topAgenda.agenda));

  function countUp(el) {
    const end = parseFloat(el.dataset.count), suffix = el.dataset.suffix || "";
    if (reduceMotion) return;
    const t0 = performance.now(), dur = 1100;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(end * e) + suffix;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  document.querySelectorAll("[data-count]").forEach(countUp);

  /* ---------- Agenda lens ---------- */
  function renderLens() {
    const chips = [{ agenda: null, label: "All topics" }].concat(AGENDAS.map((a) => ({ agenda: a.agenda, label: a.agenda })));
    $("lens").innerHTML = chips.map((c) =>
      `<button class="chip" type="button" role="tab" data-agenda="${c.agenda ? esc(c.agenda) : ""}" aria-selected="${c.agenda === lens}">${esc(c.label)}</button>`).join("");
  }
  $("lens").addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (b) setLens(b.dataset.agenda || null);
  });
  function setLens(agenda) {
    lens = agenda;
    renderLens();
    renderLegend();
    recolor();
    renderPanel(selected);
    renderTable();
    renderLeaders();
  }

  /* ---------- Search ---------- */
  $("country-list").innerHTML = countries.map((c) => `<option value="${esc(c.name)}">`).join("");
  const pick = (text) => {
    const t = text.trim().toLowerCase();
    if (!t) return;
    const c = byName.get(t) || byCode.get(t.toUpperCase()) || countries.find((x) => x.name.toLowerCase().startsWith(t));
    if (c) select(c, { zoom: true });
  };
  $("search").addEventListener("change", (e) => pick(e.target.value));
  $("search").addEventListener("keydown", (e) => { if (e.key === "Enter") pick(e.target.value); });
  $("world-btn").addEventListener("click", () => select(null, { zoom: true }));

  /* ---------- Side panel ---------- */
  function agendaBars(c) {
    const rows = (c.agendas || []).filter((a) => a.total)
      .sort((a, b) => (a.agenda === OTHER) - (b.agenda === OTHER) || b.suspicious - a.suspicious || b.total - a.total)
      .slice(0, 7);
    if (!rows.length) return '<p class="empty">No hashtag engagement here.</p>';
    return `<div class="bars">${rows.map((a) => `
      <div class="bar-row${a.agenda === lens ? " on" : ""}" data-agenda="${esc(a.agenda)}" title="Colour the map by ${esc(a.agenda)}">
        <span>${esc(a.agenda)}</span><span class="val">${pct(a.ratio)} fake</span>
        <div class="track"><div class="fill" style="width:${Math.max(a.ratio * 100, a.ratio ? 2 : 0)}%;background:${shade(a.ratio)}"></div></div>
        <span class="n">${fmt(a.suspicious)} of ${fmt(a.total)} engagements</span>
      </div>`).join("")}</div>`;
  }
  function tagChips(c) {
    let list = c.hashtags || [];
    if (lens) list = list.filter((h) => h.agenda === lens);
    if (!list.length) {
      return `<p class="empty">${lens ? `None of the most faked hashtags here are about ${esc(lens)}.` : "No hashtag had suspicious engagement here."}</p>`;
    }
    return `<div class="tags">${list.slice(0, 10).map((h) => `<span class="tag" title="${esc(h.agenda)} · ${fmt(h.suspicious)} of ${fmt(h.total)}">#${esc(h.tag)} · <b>${pct(h.ratio)}</b></span>`).join("")}</div>`;
  }
  const scope = () => (lens ? `${esc(lens)} engagements` : "hashtag engagements");

  function facts(c) {
    const m = metric(c), w = metric(R.world);
    const out = [];
    if (c === R.world) {
      out.push(`<div class="fact"><b>${fmt(m.suspicious)}</b><span>suspicious engagements</span></div>`);
      const n = countries.filter((x) => metric(x).total).length;
      out.push(`<div class="fact"><b>${n}</b><span>countries with ${lens ? esc(lens) : "any"} data</span></div>`);
    } else if (m.total >= MIN_ENGAGEMENTS) {
      const rank = ranking();
      const i = rank.indexOf(c);
      if (i >= 0) out.push(`<div class="fact"><b>#${i + 1} <small style="font-size:14px;color:var(--muted)">of ${rank.length}</small></b><span>most faked, among countries with enough data</span></div>`);
      if (w.ratio) out.push(`<div class="fact"><b>${(m.ratio / w.ratio).toFixed(1)}×</b><span>the world rate (${pct(w.ratio)})</span></div>`);
    }
    return out.length ? `<div class="facts">${out.join("")}</div>` : "";
  }

  function renderPanel(c) {
    const p = $("panel");
    const lensTag = lens ? `<span class="lens-tag">${esc(lens)}</span>` : "";
    let html;
    if (!c) {
      const m = metric(R.world);
      html = `
        <div><p class="where">Whole world</p><h2>Everywhere in the data</h2></div>
        <div>${lensTag}<div class="big" style="color:${ink(m)}">${pct(m.ratio)}</div>
          <p class="sub">of ${fmt(m.total)} ${scope()} came from suspicious accounts.${lens ? "" : ` ${fmt(R.world.unknown_location)} of them had no usable location.`}</p></div>
        ${facts(R.world)}
        <div><h3>Most fake-pushed agendas</h3>${agendaBars(R.world)}</div>
        <div><h3>Most fake-pushed hashtags</h3>${tagChips(R.world)}</div>
        <p class="hint">${ICONS.info}Click a country on the map, or an agenda to colour the map by it.</p>`;
    } else if (!c.total) {
      html = `
        <div><p class="where">${esc(c.code)}</p><h2>${esc(c.name)} <span class="badge none">No data</span></h2></div>
        <p class="empty">No account in this dataset says it is in ${esc(c.name)}. That does <b>not</b> mean ${esc(c.name)} is free of fake engagement: our sample simply doesn’t cover it.</p>
        <p class="sub">Run SUS on data collected in ${esc(c.name)} to fill this in.</p>`;
    } else {
      const m = metric(c);
      const low = m.total > 0 && m.total < MIN_ENGAGEMENTS;
      const headline = m.total
        ? `<div class="big" style="color:${ink(m)}">${pct(m.ratio)}</div>
           <p class="sub">of ${fmt(m.total)} ${scope()} from accounts in ${esc(c.name)} came from suspicious accounts.${low ? " Few engagements: treat this as a hint." : ""}</p>`
        : `<div class="big" style="color:#9AA3B5">—</div><p class="sub">No ${esc(lens)} engagement from accounts in ${esc(c.name)}.</p>`;
      html = `
        <div><p class="where">${esc(c.code)}</p><h2>${esc(c.name)}${low ? '<span class="badge">Low data</span>' : ""}</h2></div>
        <div>${lensTag}${headline}</div>
        ${facts(c)}
        <div><h3>Most fake-pushed agendas</h3>${agendaBars(c)}</div>
        <div><h3>Most fake-pushed hashtags</h3>${tagChips(c)}</div>`;
    }
    p.innerHTML = html;
    if (!reduceMotion) { p.classList.remove("swap"); void p.offsetWidth; p.classList.add("swap"); }
  }
  $("panel").addEventListener("click", (e) => {
    const row = e.target.closest(".bar-row");
    if (row) setLens(row.dataset.agenda === lens ? null : row.dataset.agenda);
  });

  /* ---------- Table ---------- */
  let sortKey = "ratio", sortAsc = false;
  function renderTable() {
    const showEmpty = $("show-empty").checked;
    const q = $("filter").value.trim().toLowerCase();
    const rows = countries.filter((c) => (showEmpty || metric(c).total) && (!q || c.name.toLowerCase().includes(q) || c.code.toLowerCase() === q));
    rows.sort((a, b) => {
      let d;
      if (sortKey === "name") d = a.name.localeCompare(b.name);
      else {
        const ma = metric(a), mb = metric(b);
        if (!ma.total !== !mb.total) return ma.total ? -1 : 1; // no-data rows always last
        const la = ma.total < MIN_ENGAGEMENTS, lb = mb.total < MIN_ENGAGEMENTS;
        if (sortKey === "ratio" && la !== lb) return la ? 1 : -1; // low-data rows after the measured ones
        d = mb[sortKey] - ma[sortKey] || mb.total - ma.total;
      }
      return sortAsc ? -d : d;
    });
    document.querySelectorAll("th[data-sort]").forEach((th) => {
      th.classList.toggle("sorted", th.dataset.sort === sortKey);
      th.classList.toggle("asc", th.dataset.sort === sortKey && sortAsc);
    });
    document.querySelector("th.share-col").textContent = lens ? `Fake share · ${lens}` : "Fake share";
    const n = countries.filter((c) => metric(c).total).length;
    $("table-sub").textContent = lens
      ? `${n} countries with ${lens} engagement. Click a row to see it on the map.`
      : `${n} countries with data. Click a row to see it on the map.`;
    const body = document.querySelector("#table tbody");
    if (!rows.length) { body.innerHTML = '<tr class="no-rows"><td colspan="4">No country matches.</td></tr>'; return; }
    body.innerHTML = rows.map((c) => {
      const m = metric(c), top = topAgendaOf(c);
      const low = m.total > 0 && m.total < MIN_ENGAGEMENTS;
      const share = m.total
        ? `<div class="share"><div class="track"><div class="fill" style="width:${Math.max(m.ratio * 100, m.ratio ? 1.5 : 0)}%;background:${shade(m.ratio)}"></div></div><span class="v">${pct(m.ratio)}</span></div>`
        : "—";
      return `<tr data-code="${c.code}" class="${m.total ? "" : "muted"}${selected === c ? " sel" : ""}">
        <td><i class="dot" style="background:${colorOf(m)}"></i>${esc(c.name)}${low ? '<span class="badge">Low data</span>' : ""}</td>
        <td>${share}</td>
        <td class="num">${m.total ? fmt(m.total) : "—"}</td>
        <td>${top ? esc(top.agenda) : c.total ? "None found" : "No data"}</td></tr>`;
    }).join("");
  }
  document.querySelectorAll("th[data-sort]").forEach((th) => th.addEventListener("click", () => {
    if (sortKey === th.dataset.sort) sortAsc = !sortAsc;
    else { sortKey = th.dataset.sort; sortAsc = sortKey === "name"; }
    renderTable();
  }));
  $("show-empty").addEventListener("change", renderTable);
  $("filter").addEventListener("input", renderTable);
  document.querySelector("#table tbody").addEventListener("click", (e) => {
    const tr = e.target.closest("tr[data-code]");
    if (!tr) return;
    select(byCode.get(tr.dataset.code), { zoom: true });
    $("map").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
  });

  /* ---------- Most faked countries ---------- */
  function renderLeaders() {
    const top = ranking().slice(0, 8);
    $("leaders-title").textContent = lens ? `Most faked countries on ${lens}` : "Most faked countries";
    $("leaders").innerHTML = top.length ? top.map((c, i) => {
      const m = metric(c);
      return `<li data-code="${c.code}" class="${selected === c ? "sel" : ""}"><span class="rk">${i + 1}</span>
        <span class="nm">${esc(c.name)}</span>
        <span class="pc" style="color:${ink(m)}">${pct(m.ratio)} <small>of ${fmt(m.total)}</small></span></li>`;
    }).join("") : `<li style="cursor:default">No country has enough ${lens ? esc(lens) + " " : ""}data yet.</li>`;
  }
  $("leaders").addEventListener("click", (e) => {
    const li = e.target.closest("li[data-code]");
    if (li) select(byCode.get(li.dataset.code), { zoom: true });
  });

  /* ---------- Legend ---------- */
  function renderLegend() {
    $("legend").innerHTML = BINS.map((b) => `<span><i style="background:${cssVar(b.v)}"></i>${b.label}</span>`).join("") +
      `<span><i style="background:${cssVar("--nodata")}"></i>No data</span>` +
      `<span class="lens-note">${lens ? `Fake share of ${esc(lens)} only` : "Fake share of all hashtag engagement"}</span>`;
  }

  /* ---------- Map ---------- */
  let paths = null, svg = null, zoom = null, geoPath = null;
  const W = 960, H = 505;

  function drawMap() {
    if (!window.d3 || !window.topojson) throw new Error("map libraries missing");
    return d3.json("https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json").then((world) => {
      const features = topojson.feature(world, world.objects.countries).features;
      const projection = d3.geoNaturalEarth1().fitExtent([[4, 4], [W - 4, H - 4]], { type: "Sphere" });
      geoPath = d3.geoPath(projection);
      svg = d3.select("#world-map").append("svg").attr("viewBox", `0 0 ${W} ${H}`);
      const g = svg.append("g");
      g.append("path").attr("class", "sphere").attr("d", geoPath({ type: "Sphere" }))
        .on("click", () => select(null));
      const tip = $("tip");
      paths = g.append("g").selectAll("path").data(features).join("path")
        .attr("class", "country").attr("d", geoPath)
        .on("mousemove", (event, f) => {
          const c = byNumeric.get(f.id);
          const name = c ? c.name : (f.properties && f.properties.name) || "Unknown";
          const m = metric(c), top = c && c.total ? topAgendaOf(c) : null;
          tip.innerHTML = `<b>${esc(name)}</b><br>` +
            (m.total ? `${pct(m.ratio)} fake${lens ? ` on ${esc(lens)}` : ""} · ${fmt(m.total)} engagements` : lens && c && c.total ? `No ${esc(lens)} engagement` : "No data") +
            (top && !lens ? `<br><span class="t2">Most pushed: ${esc(top.agenda)}</span>` : "");
          tip.hidden = false;
          tip.style.left = Math.min(event.clientX + 14, window.innerWidth - 270) + "px";
          tip.style.top = event.clientY + 14 + "px";
        })
        .on("mouseleave", () => { tip.hidden = true; })
        .on("click", (event, f) => { const c = byNumeric.get(f.id); if (c) select(c); });

      zoom = d3.zoom().scaleExtent([1, 8]).translateExtent([[0, 0], [W, H]])
        .on("zoom", (e) => g.attr("transform", e.transform));
      svg.call(zoom).on("wheel.zoom", null); // keep the mouse wheel for scrolling the page
      $("zoom").hidden = false;
      recolor();
      highlight();
      if (selected) zoomTo(selected, false);
      requestAnimationFrame(() => $("world-map").classList.add("ready"));
    });
  }
  function recolor() {
    if (paths) paths.style("fill", (f) => colorOf(metric(byNumeric.get(f.id))));
  }
  function highlight() {
    if (!paths) return;
    paths.classed("selected", (f) => selected && f.id === selected.numeric);
    paths.filter((f) => selected && f.id === selected.numeric).raise();
  }
  // Zoom to the country's largest piece of land, so overseas territories don't flatten the view.
  function zoomTo(c, animate = true) {
    if (!svg) return;
    const t = svg.transition().duration(animate && !reduceMotion ? 750 : 0);
    const f = c && paths.data().find((x) => x.id === c.numeric);
    if (!f) return t.call(zoom.transform, d3.zoomIdentity);
    let shape = f;
    if (f.geometry.type === "MultiPolygon") {
      shape = f.geometry.coordinates.map((coords) => ({ type: "Polygon", coordinates: coords }))
        .reduce((a, b) => (d3.geoArea(a) >= d3.geoArea(b) ? a : b));
    }
    const [[x0, y0], [x1, y1]] = geoPath.bounds(shape);
    const k = Math.max(1, Math.min(5, 0.55 / Math.max((x1 - x0) / W, (y1 - y0) / H)));
    t.call(zoom.transform, d3.zoomIdentity.translate(W / 2, H / 2).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2));
  }
  $("zoom").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || !svg) return;
    const t = svg.transition().duration(reduceMotion ? 0 : 300);
    if (b.dataset.z === "in") t.call(zoom.scaleBy, 1.6);
    else if (b.dataset.z === "out") t.call(zoom.scaleBy, 1 / 1.6);
    else t.call(zoom.transform, d3.zoomIdentity);
  });

  /* ---------- Selection ---------- */
  function select(c, opts = {}) {
    selected = c;
    renderPanel(c);
    highlight();
    if (opts.zoom) zoomTo(c);
    document.querySelectorAll("#table tbody tr, #leaders li").forEach((el) => el.classList.toggle("sel", !!c && el.dataset.code === c.code));
    $("world-btn").classList.toggle("on", !c);
    $("search").value = c ? c.name : "";
    history.replaceState(null, "", c ? `#country=${c.code}` : location.pathname + location.search);
  }

  /* ---------- Start ---------- */
  renderLens();
  renderLegend();
  renderTable();
  renderLeaders();
  const fromHash = (location.hash.match(/country=([A-Z]{2})/) || [])[1];
  select(fromHash ? byCode.get(fromHash) || null : null);
  try {
    drawMap().catch(() => { $("world-map").hidden = true; $("map-msg").hidden = false; });
  } catch (e) {
    $("world-map").hidden = true; $("map-msg").hidden = false;
  }
})();
