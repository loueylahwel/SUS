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

  // Fake-share colour bins (map, legend, bars and table).
  const BINS = [
    { test: (r) => r === 0, v: "--s0", label: "0%" },
    { test: (r) => r < 0.10, v: "--s1", label: "<10%" },
    { test: (r) => r < 0.25, v: "--s2", label: "10–25%" },
    { test: (r) => r < 0.50, v: "--s3", label: "25–50%" },
    { test: () => true, v: "--s4", label: "50%+" },
  ];
  const shade = (ratio) => cssVar(BINS.find((b) => b.test(ratio)).v);
  const colorOf = (m) => (!m || !m.total ? cssVar("--nodata") : shade(m.ratio));
  // Text colours on the dark page: the brighter half of the same scale.
  const ink = (m) => (!m || !m.total ? cssVar("--faint") : m.ratio >= 0.5 ? cssVar("--s4") : m.ratio >= 0.25 ? cssVar("--s3")
    : m.ratio > 0 ? cssVar("--ink-low") : cssVar("--muted"));

  const countries = R.countries;
  const byCode = new Map(countries.map((c) => [c.code, c]));
  const byNumeric = new Map(countries.map((c) => [c.numeric, c]));
  const byName = new Map(countries.map((c) => [c.name.toLowerCase(), c]));
  const withData = countries.filter((c) => c.total);

  // The agendas, most faked first, "Other" last.
  const AGENDAS = R.world.agendas.filter((a) => a.agenda !== OTHER).sort((a, b) => b.ratio - a.ratio)
    .concat(R.world.agendas.filter((a) => a.agenda === OTHER));

  /* ---------- Regions: totals summed over their member countries ---------- */
  const REGIONS = {};
  Object.entries(R.regions || {}).forEach(([key, r]) => {
    const members = r.codes.map((code) => byCode.get(code)).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
    const agendas = new Map(), tags = new Map();
    let total = 0, suspicious = 0, known = 0;
    members.forEach((c) => {
      total += c.total; suspicious += c.suspicious; known += c.known || 0;
      (c.agendas || []).forEach((a) => {
        const x = agendas.get(a.agenda) || { agenda: a.agenda, total: 0, suspicious: 0, known: 0 };
        x.total += a.total; x.suspicious += a.suspicious; x.known += a.known || 0; agendas.set(a.agenda, x);
      });
      (c.hashtags || []).forEach((h) => {
        const x = tags.get(h.tag) || { tag: h.tag, agenda: h.agenda, total: 0, suspicious: 0, known: 0 };
        x.total += h.total; x.suspicious += h.suspicious; x.known += h.known || 0; tags.set(h.tag, x);
      });
    });
    const withRatio = (x) => ({ ...x, ratio: x.total ? x.suspicious / x.total : 0, known_ratio: x.total ? x.known / x.total : 0 });
    REGIONS[key] = {
      key, name: r.name, members, codes: new Set(r.codes), total, suspicious, known,
      ratio: total ? suspicious / total : 0, known_ratio: total ? known / total : 0,
      agendas: [...agendas.values()].map(withRatio),
      hashtags: [...tags.values()].map(withRatio).sort((a, b) => b.suspicious - a.suspicious),
    };
  });

  let selected = null; // a country, or null for the whole world / region
  let lens = null;     // null = all topics, otherwise an agenda name
  let region = null;   // null = whole world, otherwise a key of REGIONS
  // What counts as fake: "detected" = flagged by SUS's detector,
  // "known" = posted by accounts the dataset itself labels as bots.
  let measure = "detected";
  const LABELLED = !!R.labelled;

  // Any row (country, region, agenda, hashtag) as {total, suspicious, ratio} under the current measure.
  const view = (x) => (!x || measure !== "known" ? x
    : { ...x, suspicious: x.known || 0, ratio: x.known_ratio || (x.total ? (x.known || 0) / x.total : 0) });
  const who = () => (measure === "known" ? "accounts the datasets label as bots" : "suspicious accounts");
  const whoShort = () => (measure === "known" ? "known-bot" : "suspicious");

  const inRegion = (c) => !region || REGIONS[region].codes.has(c.code);

  /* ---------- Numbers under the current lens ---------- */
  const EMPTY = { total: 0, suspicious: 0, ratio: 0 };
  function metric(c, agenda = lens) {
    if (!c) return EMPTY;
    if (!agenda) return view(c);
    return view((c.agendas || []).find((a) => a.agenda === agenda)) || EMPTY;
  }
  const topAgendaOf = (c) => {
    const list = (c.agendas || []).map(view).filter((a) => a.suspicious);
    return list.find((a) => a.agenda !== OTHER) || list[0] || null;
  };
  // Countries ranked by fake share. Worldwide only well-measured ones count; inside a region, any with data.
  function ranking() {
    const min = region ? 1 : MIN_ENGAGEMENTS;
    return countries.filter((c) => inRegion(c) && metric(c).total >= min)
      .sort((a, b) => metric(b).ratio - metric(a).ratio || metric(b).total - metric(a).total);
  }

  const ICONS = {
    info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/></svg>',
  };

  /* ---------- Hero ---------- */
  const topAgenda = AGENDAS[0];
  const C = 2 * Math.PI * 48;
  $("donut").innerHTML = `
    <p class="cap">Worldwide</p>
    <div class="donut">
      <svg viewBox="0 0 120 120" aria-hidden="true"><defs><linearGradient id="dg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#FFB547"/><stop offset="1" stop-color="#FF4A2E"/></linearGradient></defs><circle class="track" cx="60" cy="60" r="48"/>
        <circle class="arc" cx="60" cy="60" r="48" stroke-dasharray="${C}" stroke-dashoffset="${C}"/></svg>
      <div class="donut-num"><b data-count="${R.world.ratio * 100}" data-suffix="%">${pct(R.world.ratio)}</b><span>fake engagement</span></div>
    </div>
    <p><b>${fmt(R.world.suspicious)}</b> of ${fmt(R.world.total)} hashtag engagements came from accounts SUS flags.</p>
    ${R.labelled ? `<p class="known-line">By the datasets’ own labels: <b>${pct(R.world.known_ratio)}</b> from known bots</p>` : ""}`;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    document.querySelector(".donut .arc").style.strokeDashoffset = C * (1 - R.world.ratio);
  }));
  $("kpis").innerHTML = `
    <div><dt>most fake-pushed agenda · ${pct(topAgenda.ratio)} fake</dt><dd>${esc(topAgenda.agenda)}</dd></div>
    <div><dt>hashtag engagements analysed</dt><dd data-count="${R.world.total}">${fmt(R.world.total)}</dd></div>
    <div><dt>countries with data</dt><dd>${withData.length} <span class="of">/ ${countries.length}</span></dd></div>`;

  // Credit the datasets with links (fox8-23 is CC BY 4.0). The page shows only aggregated counts.
  const SOURCES = {
    "fox8-23": '<a href="https://doi.org/10.5281/zenodo.8035289" target="_blank" rel="noopener">fox8-23</a>',
    "cresci-2017": '<a href="https://doi.org/10.1145/3041021.3055135" target="_blank" rel="noopener">cresci-2017</a>',
  };
  let credit = esc(R.dataset);
  for (const [k, v] of Object.entries(SOURCES)) credit = credit.replace(k, v);
  $("meta").innerHTML = `Data: ${credit}${R.dataset.includes("fox8-23") ? ", fox8-23 under CC BY 4.0" : ""}. Shown as aggregated counts. Updated ${esc(R.generated)}`;

  /* ---------- Scroll reveal ---------- */
  document.documentElement.classList.add("js");
  const reveals = document.querySelectorAll(".reveal");
  if (reduceMotion || !("IntersectionObserver" in window)) {
    reveals.forEach((el) => el.classList.add("in"));
  } else {
    const io = new IntersectionObserver((entries) => entries.forEach((en) => {
      if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
    }), { rootMargin: "0px 0px -8% 0px" });
    reveals.forEach((el, i) => {
      if (el.closest(".hero")) el.style.transitionDelay = `${i * 80}ms`;
      io.observe(el);
    });
  }

  function countUp(el) {
    const end = parseFloat(el.dataset.count), suffix = el.dataset.suffix || "";
    if (reduceMotion) return;
    const t0 = performance.now(), dur = 1200;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt(Math.round(end * e)) + suffix;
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
    renderAll();
  }

  /* ---------- Measure: detected vs known ---------- */
  function setMeasure(m) {
    measure = m === "known" && LABELLED ? "known" : "detected";
    document.querySelectorAll("#measure button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.measure === measure)));
    $("measure-note").textContent = measure === "known"
      ? "Share from accounts the datasets themselves label as bots. These are hand-picked samples, so the share reflects how each dataset was built."
      : "Share from accounts SUS’s own detector flags. It misses most of the cresci-2017 spambots, so it reads low there.";
    renderAll();
    updateHash();
  }
  $("measure-row").hidden = !LABELLED;
  $("measure").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b) setMeasure(b.dataset.measure);
  });

  /* ---------- Region ---------- */
  function setRegion(key) {
    region = key && REGIONS[key] ? key : null;
    if (selected && !inRegion(selected)) selected = null;
    document.querySelectorAll("#region-seg button").forEach((b) => b.setAttribute("aria-selected", String((b.dataset.region || null) === region)));
    renderAll();
    if (selected) zoomTo(selected); else zoomToRegion();
    updateHash();
  }
  $("region-seg").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b) { selected = null; setRegion(b.dataset.region || null); }
  });
  document.querySelectorAll("a[data-region]").forEach((a) => a.addEventListener("click", () => { selected = null; setRegion(a.dataset.region); }));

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

  /* ---------- Side panel ---------- */
  function agendaBars(c) {
    const rows = (c.agendas || []).filter((a) => a.total).map(view)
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
    let list = (c.hashtags || []).map(view).filter((h) => h.suspicious)
      .sort((a, b) => b.suspicious - a.suspicious || b.total - a.total);
    if (lens) list = list.filter((h) => h.agenda === lens);
    if (!list.length) {
      return `<p class="empty">${lens ? `None of the most faked hashtags here are about ${esc(lens)}.` : `No hashtag had ${whoShort()} engagement here.`}</p>`;
    }
    return `<div class="tags">${list.slice(0, 10).map((h) => `<span class="tag" title="${esc(h.agenda)} · ${fmt(h.suspicious)} of ${fmt(h.total)}">#${esc(h.tag)} · <b>${pct(h.ratio)}</b></span>`).join("")}</div>`;
  }
  const scope = () => (lens ? `${esc(lens)} engagements` : "hashtag engagements");
  const lensTag = () => (lens ? `<span class="lens-tag">${esc(lens)}</span>` : "");
  const headline = (m, where) => (m.total
    ? `<div class="big" style="color:${ink(m)}">${pct(m.ratio)}</div>
       <p class="sub">of ${fmt(m.total)} ${scope()} ${where} came from ${who()}.</p>`
    : `<div class="big" style="color:var(--faint)">—</div><p class="sub">No ${lens ? esc(lens) + " " : ""}engagement ${where}.</p>`);

  function worldPanel() {
    const m = metric(R.world);
    const n = countries.filter((x) => metric(x).total).length;
    return `
      <div><p class="where">Whole world</p><h2>Everywhere in the data</h2></div>
      <div>${lensTag()}${headline(m, "worldwide")}
        ${lens ? "" : `<p class="sub">${fmt(R.world.unknown_location)} of them had no usable location.</p>`}</div>
      <div class="facts">
        <div class="fact"><b>${fmt(m.suspicious)}</b><span>${whoShort()} engagements</span></div>
        <div class="fact"><b>${n}</b><span>countries with ${lens ? esc(lens) : "any"} data</span></div>
      </div>
      <div><h3>Most fake-pushed agendas</h3>${agendaBars(R.world)}</div>
      <div><h3>Most fake-pushed hashtags</h3>${tagChips(R.world)}</div>
      <p class="hint">${ICONS.info}Click a country on the map, or an agenda to colour the map by it.</p>`;
  }

  function regionPanel(g) {
    const m = metric(g);
    const gv = view(g);
    const covered = g.members.filter((c) => c.total);
    const names = covered.map((c) => esc(c.name));
    const list = names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names[names.length - 1] : names[0];
    const note = covered.length
      ? `Only <b>${covered.length} of its ${g.members.length} countries</b> appear in the data (${list}), with ${fmt(g.total)} engagements between them${gv.suspicious ? "" : `, none of them from ${who()}`}.
         The data was not collected here, so <b>no data here does not mean no fake activity</b>. A dataset collected in the region would fill this in.`
      : `No account in the data says it is in the region. <b>No data does not mean no fake activity.</b>`;
    const tiles = g.members.map((c) => {
      const cm = metric(c);
      return `<button type="button" class="tile${cm.total ? "" : " nodata"}" data-code="${c.code}">
        <span>${esc(c.name)}</span><b style="color:${cm.total ? ink(cm) : "inherit"}">${cm.total ? pct(cm.ratio) : "No data"}</b></button>`;
    }).join("");
    return `
      <div><p class="where">Region</p><h2>${esc(g.name)}</h2></div>
      <div>${lensTag()}${headline(m, "from accounts in the region")}</div>
      <div class="facts">
        <div class="fact"><b>${covered.length} <small>of ${g.members.length}</small></b><span>countries with data</span></div>
        <div class="fact"><b>${fmt(gv.suspicious)}</b><span>${whoShort()} engagements</span></div>
      </div>
      <p class="note">${note}</p>
      <div><h3>Countries in the region</h3><div class="tiles">${tiles}</div></div>
      <div><h3>Most fake-pushed agendas</h3>${agendaBars(g)}</div>`;
  }

  function countryFacts(c) {
    const m = metric(c), base = metric(region ? REGIONS[region] : R.world);
    if (m.total < MIN_ENGAGEMENTS) return "";
    const rank = ranking(), i = rank.indexOf(c), out = [];
    if (i >= 0) out.push(`<div class="fact"><b>#${i + 1} <small>of ${rank.length}</small></b><span>most faked ${region ? "in the region" : "among countries with enough data"}</span></div>`);
    if (base.ratio) out.push(`<div class="fact"><b>${(m.ratio / base.ratio).toFixed(1)}×</b><span>the ${region ? "region" : "world"} rate (${pct(base.ratio)})</span></div>`);
    return out.length ? `<div class="facts">${out.join("")}</div>` : "";
  }

  function countryPanel(c) {
    const back = region ? `<button type="button" class="back" data-back>← ${esc(REGIONS[region].name)}</button>` : "";
    if (!c.total) {
      return `
        <div>${back}<p class="where">${esc(c.code)}</p><h2>${esc(c.name)} <span class="badge none">No data</span></h2></div>
        <p class="empty">No account in the data says it is in ${esc(c.name)}. That does <b>not</b> mean ${esc(c.name)} is free of fake engagement: our sample simply doesn’t cover it.</p>
        <p class="sub">Run SUS on data collected in ${esc(c.name)} to fill this in.</p>`;
    }
    const m = metric(c);
    const low = m.total > 0 && m.total < MIN_ENGAGEMENTS;
    return `
      <div>${back}<p class="where">${esc(c.code)}</p><h2>${esc(c.name)}${low ? '<span class="badge">Low data</span>' : ""}</h2></div>
      <div>${lensTag()}${headline(m, `from accounts in ${esc(c.name)}`)}
        ${low ? '<p class="sub">Few engagements: treat this as a hint, not a measurement.</p>' : ""}</div>
      ${countryFacts(c)}
      <div><h3>Most fake-pushed agendas</h3>${agendaBars(c)}</div>
      <div><h3>Most fake-pushed hashtags</h3>${tagChips(c)}</div>`;
  }

  function renderPanel() {
    const p = $("panel");
    p.innerHTML = selected ? countryPanel(selected) : region ? regionPanel(REGIONS[region]) : worldPanel();
    if (!reduceMotion) { p.classList.remove("swap"); void p.offsetWidth; p.classList.add("swap"); }
  }
  $("panel").addEventListener("click", (e) => {
    const row = e.target.closest(".bar-row");
    if (row) return setLens(row.dataset.agenda === lens ? null : row.dataset.agenda);
    const tile = e.target.closest(".tile");
    if (tile) return select(byCode.get(tile.dataset.code), { zoom: true });
    if (e.target.closest("[data-back]")) select(null, { zoom: true });
  });

  /* ---------- Most faked countries ---------- */
  function renderLeaders() {
    const top = ranking().slice(0, 8);
    $("leaders-title").textContent = region
      ? `Countries in the ${REGIONS[region].name} with data`
      : lens ? `Most faked countries on ${lens}` : "Most faked countries";
    $("leaders-sub").textContent = region ? (lens ? `${lens} only` : "") : `with at least ${MIN_ENGAGEMENTS} engagements`;
    $("leaders").innerHTML = top.length ? top.map((c, i) => {
      const m = metric(c);
      return `<li data-code="${c.code}" class="${selected === c ? "sel" : ""}"><span class="rk">${i + 1}</span>
        <span class="nm">${esc(c.name)}</span>
        <span class="pc" style="color:${ink(m)}">${pct(m.ratio)} <small>of ${fmt(m.total)}</small></span></li>`;
    }).join("") : `<li class="empty-li">No country here has ${lens ? esc(lens) + " " : ""}data yet.</li>`;
  }
  $("leaders").addEventListener("click", (e) => {
    const li = e.target.closest("li[data-code]");
    if (li) select(byCode.get(li.dataset.code), { zoom: true });
  });

  /* ---------- Table ---------- */
  let sortKey = "ratio", sortAsc = false;
  function renderTable() {
    const showEmpty = $("show-empty").checked;
    const q = $("filter").value.trim().toLowerCase();
    const rows = countries.filter((c) => inRegion(c) && (showEmpty || metric(c).total) && (!q || c.name.toLowerCase().includes(q) || c.code.toLowerCase() === q));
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
    $("table-title").textContent = region ? REGIONS[region].name : "All countries";
    const pool = countries.filter(inRegion);
    const n = pool.filter((c) => metric(c).total).length;
    $("table-sub").textContent = `${region ? `${n} of ${pool.length} countries have ${lens ? lens + " " : ""}data` : `${n} with ${lens ? lens + " " : ""}data`}. Click a row to see it on the map.`;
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

  /* ---------- Legend ---------- */
  function renderLegend() {
    $("legend").innerHTML =
      `<div class="scale">${BINS.map((b) => `<span class="bin"><i style="background:${cssVar(b.v)}"></i><small>${b.label}</small></span>`).join("")}</div>` +
      `<span class="nd"><i></i>No data</span>` +
      `<span class="lens-note">${measure === "known" ? "Known-bot" : "Detected fake"} share${lens ? ` of ${esc(lens)} only` : " of all hashtag engagement"}</span>`;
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
      if (selected) zoomTo(selected, false); else zoomToRegion(false);
      requestAnimationFrame(() => $("world-map").classList.add("ready"));
    });
  }
  function recolor() {
    if (!paths) return;
    paths.style("fill", (f) => colorOf(metric(byNumeric.get(f.id))))
      .classed("dim", (f) => { const c = byNumeric.get(f.id); return !!region && !(c && inRegion(c)); });
  }
  function highlight() {
    if (!paths) return;
    paths.classed("selected", (f) => selected && f.id === selected.numeric);
    paths.filter((f) => selected && f.id === selected.numeric).raise();
  }
  function zoomToBounds([[x0, y0], [x1, y1]], fill, animate) {
    const t = svg.transition().duration(animate && !reduceMotion ? 750 : 0);
    const k = Math.max(1, Math.min(5, fill / Math.max((x1 - x0) / W, (y1 - y0) / H)));
    t.call(zoom.transform, d3.zoomIdentity.translate(W / 2, H / 2).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2));
  }
  // Zoom to the country's largest piece of land, so overseas territories don't flatten the view.
  function zoomTo(c, animate = true) {
    if (!svg) return;
    const f = c && paths.data().find((x) => x.id === c.numeric);
    if (!f) return zoomToRegion(animate);
    let shape = f;
    if (f.geometry.type === "MultiPolygon") {
      shape = f.geometry.coordinates.map((coords) => ({ type: "Polygon", coordinates: coords }))
        .reduce((a, b) => (d3.geoArea(a) >= d3.geoArea(b) ? a : b));
    }
    zoomToBounds(geoPath.bounds(shape), 0.55, animate);
  }
  function zoomToRegion(animate = true) {
    if (!svg) return;
    if (!region) return svg.transition().duration(animate && !reduceMotion ? 750 : 0).call(zoom.transform, d3.zoomIdentity);
    const feats = paths.data().filter((f) => { const c = byNumeric.get(f.id); return c && inRegion(c); });
    zoomToBounds(geoPath.bounds({ type: "FeatureCollection", features: feats }), 0.9, animate);
  }
  $("zoom").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || !svg) return;
    const t = svg.transition().duration(reduceMotion ? 0 : 300);
    if (b.dataset.z === "in") t.call(zoom.scaleBy, 1.6);
    else if (b.dataset.z === "out") t.call(zoom.scaleBy, 1 / 1.6);
    else zoomToRegion();
  });

  /* ---------- Selection ---------- */
  function select(c, opts = {}) {
    if (c && region && !inRegion(c)) { region = null; selected = c; return setRegion(null); }
    selected = c;
    renderPanel();
    highlight();
    if (opts.zoom) { if (c) zoomTo(c); else zoomToRegion(); }
    document.querySelectorAll("#table tbody tr, #leaders li").forEach((el) => el.classList.toggle("sel", !!c && el.dataset.code === c.code));
    $("search").value = c ? c.name : "";
    updateHash();
  }
  function updateHash() {
    const parts = [];
    if (region) parts.push(`region=${region}`);
    if (measure === "known") parts.push("measure=known");
    if (selected) parts.push(`country=${selected.code}`);
    history.replaceState(null, "", parts.length ? "#" + parts.join("&") : location.pathname + location.search);
  }

  function renderAll() {
    renderLens();
    renderLegend();
    recolor();
    renderPanel();
    renderTable();
    renderLeaders();
  }

  /* ---------- Light / dark theme ---------- */
  function syncThemeButton() {
    const light = document.documentElement.dataset.theme === "light";
    $("theme").setAttribute("aria-label", light ? "Switch to dark theme" : "Switch to light theme");
    $("theme").title = light ? "Dark theme" : "Light theme";
    document.querySelector('meta[name="theme-color"]').content = light ? "#FAFAF9" : "#000000";
  }
  $("theme").addEventListener("click", () => {
    const light = document.documentElement.dataset.theme !== "light";
    if (light) document.documentElement.dataset.theme = "light";
    else delete document.documentElement.dataset.theme;
    try { localStorage.setItem("sus-theme", light ? "light" : "dark"); } catch (e) { /* private mode */ }
    syncThemeButton();
    renderAll(); // map, bars and text colours are read from the theme's CSS variables
  });
  syncThemeButton();

  /* ---------- Start ---------- */
  const hashRegion = (location.hash.match(/region=([a-z]+)/) || [])[1];
  const hashCountry = (location.hash.match(/country=([A-Z]{2})/) || [])[1];
  selected = hashCountry ? byCode.get(hashCountry) || null : null;
  if (/measure=known/.test(location.hash) && LABELLED) measure = "known";
  if (LABELLED) setMeasure(measure);
  setRegion(hashRegion || null);
  try {
    drawMap().catch(() => { $("world-map").hidden = true; $("map-msg").hidden = false; });
  } catch (e) {
    $("world-map").hidden = true; $("map-msg").hidden = false;
  }
})();
