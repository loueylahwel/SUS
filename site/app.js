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

  // Fake-share colour bins (also used for the legend and the table dots).
  const BINS = [
    { test: (r) => r === 0, v: "--s0", label: "0%" },
    { test: (r) => r < 0.10, v: "--s1", label: "under 10%" },
    { test: (r) => r < 0.25, v: "--s2", label: "10–25%" },
    { test: (r) => r < 0.50, v: "--s3", label: "25–50%" },
    { test: () => true, v: "--s4", label: "50% or more" },
  ];
  const colorOf = (c) => (!c || !c.total ? cssVar("--nodata") : cssVar(BINS.find((b) => b.test(c.ratio)).v));

  const countries = R.countries;
  const byCode = new Map(countries.map((c) => [c.code, c]));
  const byNumeric = new Map(countries.map((c) => [c.numeric, c]));
  const byName = new Map(countries.map((c) => [c.name.toLowerCase(), c]));
  const withData = countries.filter((c) => c.total);
  let selected = null;

  /* ---------- Headline stats ---------- */
  const topAgenda = R.world.agendas.find((a) => a.agenda !== "Other") || R.world.agendas[0];
  $("stats").innerHTML = `
    <div class="stat"><div class="big hot">${pct(R.world.ratio)}</div><p>of hashtag engagement worldwide came from suspicious accounts</p></div>
    <div class="stat"><div class="big">${esc(topAgenda.agenda)}</div><p>is the most fake-pushed agenda: ${pct(topAgenda.ratio)} of its engagement is suspicious</p></div>
    <div class="stat"><div class="big">${withData.length} <span style="font-size:22px;color:var(--muted)">of ${countries.length}</span></div><p>countries appear in this dataset. The rest show as “no data”.</p></div>`;

  /* ---------- Search ---------- */
  $("country-list").innerHTML = countries.map((c) => `<option value="${esc(c.name)}">`).join("");
  const pick = (text) => {
    const t = text.trim().toLowerCase();
    if (!t) return;
    const c = byName.get(t) || byCode.get(t.toUpperCase()) || countries.find((x) => x.name.toLowerCase().startsWith(t));
    if (c) select(c);
  };
  $("search").addEventListener("change", (e) => pick(e.target.value));
  $("search").addEventListener("keydown", (e) => { if (e.key === "Enter") pick(e.target.value); });
  $("world-btn").addEventListener("click", () => select(null));

  /* ---------- Side panel ---------- */
  function agendaBars(list) {
    const rows = list.filter((a) => a.total).slice(0, 6);
    return `<div class="bars">${rows.map((a) => `
      <div class="bar-row">
        <span>${esc(a.agenda)}</span><span class="val">${pct(a.ratio)} fake</span>
        <div class="track"><div class="fill" style="width:${Math.max(a.ratio * 100, a.ratio ? 2 : 0)}%;background:${colorOf({ total: 1, ratio: a.ratio })}"></div></div>
        <span class="n">${fmt(a.suspicious)} of ${fmt(a.total)} engagements</span>
      </div>`).join("")}</div>`;
  }
  function tagChips(list) {
    if (!list || !list.length) return '<p class="empty">No hashtag had suspicious engagement here.</p>';
    return `<div class="tags">${list.slice(0, 10).map((h) => `<span class="tag" title="${esc(h.agenda)}">#${esc(h.tag)} · <b>${pct(h.ratio)}</b></span>`).join("")}</div>`;
  }

  function renderPanel(c) {
    const p = $("panel");
    if (!c) {
      const w = R.world;
      p.innerHTML = `
        <div><p class="where">Whole world</p><h2>Everywhere in the data</h2></div>
        <div><div class="big" style="color:${colorOf({ total: 1, ratio: w.ratio })}">${pct(w.ratio)}</div>
          <p class="sub">of ${fmt(w.total)} hashtag engagements came from suspicious accounts. ${fmt(w.unknown_location)} of them had no usable location.</p></div>
        <div><h3>Most fake-pushed agendas</h3>${agendaBars(w.agendas)}</div>
        <div><h3>Most fake-pushed hashtags</h3>${tagChips(w.hashtags)}</div>
        <p class="sub">Click a country on the map, or search for one.</p>`;
      return;
    }
    if (!c.total) {
      p.innerHTML = `
        <div><p class="where">${esc(c.code)}</p><h2>${esc(c.name)} <span class="badge none">No data</span></h2></div>
        <p class="empty">No account in this dataset says it is in ${esc(c.name)}. That does <b>not</b> mean ${esc(c.name)} is free of fake engagement: our sample simply doesn’t cover it.</p>
        <p class="sub">Run SUS on data collected in ${esc(c.name)} to fill this in.</p>`;
      return;
    }
    p.innerHTML = `
      <div><p class="where">${esc(c.code)}</p><h2>${esc(c.name)}${c.low_data ? '<span class="badge">Low data</span>' : ""}</h2></div>
      <div><div class="big" style="color:${colorOf(c)}">${pct(c.ratio)}</div>
        <p class="sub">of ${fmt(c.total)} hashtag engagements from accounts in ${esc(c.name)} came from suspicious accounts.${c.low_data ? " Few engagements: treat this as a hint." : ""}</p></div>
      <div><h3>Most fake-pushed agendas</h3>${agendaBars(c.agendas)}</div>
      <div><h3>Most fake-pushed hashtags</h3>${tagChips(c.hashtags)}</div>`;
  }

  /* ---------- Table ---------- */
  let sortKey = "ratio";
  function renderTable() {
    const showEmpty = $("show-empty").checked;
    const rows = countries.filter((c) => showEmpty || c.total).slice();
    rows.sort((a, b) => {
      if (sortKey === "name") return a.name.localeCompare(b.name);
      if (!a.total !== !b.total) return a.total ? -1 : 1;
      return b[sortKey] - a[sortKey] || b.total - a.total;
    });
    document.querySelectorAll("th[data-sort]").forEach((th) => th.classList.toggle("sorted", th.dataset.sort === sortKey));
    document.querySelector("#table tbody").innerHTML = rows.map((c) => {
      const top = c.agendas && c.agendas.find((a) => a.suspicious);
      return `<tr data-code="${c.code}" class="${c.total ? "" : "muted"}">
        <td><i class="dot" style="background:${colorOf(c)}"></i>${esc(c.name)}${c.low_data ? '<span class="badge">Low data</span>' : ""}</td>
        <td class="num">${c.total ? pct(c.ratio) : "—"}</td>
        <td class="num">${c.total ? fmt(c.total) : "—"}</td>
        <td>${top ? esc(top.agenda) : c.total ? "None found" : "No data"}</td></tr>`;
    }).join("");
  }
  document.querySelectorAll("th[data-sort]").forEach((th) => th.addEventListener("click", () => { sortKey = th.dataset.sort; renderTable(); }));
  $("show-empty").addEventListener("change", renderTable);
  document.querySelector("#table tbody").addEventListener("click", (e) => {
    const tr = e.target.closest("tr");
    if (!tr) return;
    select(byCode.get(tr.dataset.code));
    $("map").scrollIntoView({ behavior: "smooth" });
  });

  /* ---------- Legend ---------- */
  $("legend").innerHTML = BINS.map((b) => `<span><i style="background:${cssVar(b.v)}"></i>${b.label}</span>`).join("") +
    `<span><i style="background:${cssVar("--nodata")}"></i>No data</span>`;

  /* ---------- Map ---------- */
  let paths = null;
  function drawMap() {
    if (!window.d3 || !window.topojson) throw new Error("map libraries missing");
    return d3.json("https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json").then((world) => {
      const features = topojson.feature(world, world.objects.countries).features;
      const box = $("world-map");
      const width = 960, height = 505;
      const projection = d3.geoNaturalEarth1().fitExtent([[4, 4], [width - 4, height - 4]], { type: "Sphere" });
      const path = d3.geoPath(projection);
      const svg = d3.select(box).append("svg").attr("viewBox", `0 0 ${width} ${height}`);
      svg.append("path").attr("class", "sphere").attr("d", path({ type: "Sphere" }))
        .on("click", () => select(null));
      const tip = $("tip");
      paths = svg.append("g").selectAll("path").data(features).join("path")
        .attr("class", "country").attr("d", path)
        .attr("fill", (f) => colorOf(byNumeric.get(f.id)))
        .on("mousemove", (event, f) => {
          const c = byNumeric.get(f.id);
          const name = c ? c.name : (f.properties && f.properties.name) || "Unknown";
          tip.innerHTML = `<b>${esc(name)}</b><br>` + (c && c.total ? `${pct(c.ratio)} fake · ${fmt(c.total)} engagements` : "No data");
          tip.hidden = false;
          tip.style.left = Math.min(event.clientX + 14, window.innerWidth - 250) + "px";
          tip.style.top = event.clientY + 14 + "px";
        })
        .on("mouseleave", () => { tip.hidden = true; })
        .on("click", (event, f) => { const c = byNumeric.get(f.id); if (c) select(c); });
      highlight();
    });
  }
  function highlight() {
    if (paths) paths.classed("selected", (f) => selected && f.id === selected.numeric);
  }

  /* ---------- Selection ---------- */
  function select(c) {
    selected = c;
    renderPanel(c);
    highlight();
    $("search").value = c ? c.name : "";
    history.replaceState(null, "", c ? `#country=${c.code}` : location.pathname + location.search);
  }

  /* ---------- Footer ---------- */
  $("foot").innerHTML = `Data: ${esc(R.dataset)}, analysed ${esc(R.generated)}. Country = where an account says it is.
    Built with Kafka, HBase, Prometheus and Grafana · <a href="https://github.com/loueylahwel/SUS">github.com/loueylahwel/SUS</a>`;

  /* ---------- Start ---------- */
  renderTable();
  const fromHash = (location.hash.match(/country=([A-Z]{2})/) || [])[1];
  select(fromHash ? byCode.get(fromHash) || null : null);
  try {
    drawMap().catch(() => { $("world-map").hidden = true; $("map-msg").hidden = false; });
  } catch (e) {
    $("world-map").hidden = true; $("map-msg").hidden = false;
  }
})();
