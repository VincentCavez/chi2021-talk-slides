(() => {
  "use strict";
  const C = window.CONFIG;
  const TYPE = {
    s: { name: "slide", label: "Slide" },
    e: { name: "slide_embedded_video", label: "Slide with embedded video" },
    v: { name: "full_frame_video", label: "Full-frame video" },
    p: { name: "full_frame_speaker", label: "Full-frame speaker" },
  };
  const CODE = Object.fromEntries(Object.entries(TYPE).map(([k, v]) => [v.name, k]));
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  const pad3 = (n) => String(n).padStart(3, "0");

  const state = { papers: [], segments: {}, paperNotes: {}, segNotes: {}, driveIds: {} };

  // ---------- loading ----------
  function parseCSV(text) {
    const rows = []; let row = [], field = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') q = false;
        else field += c;
      } else if (c === '"') q = true;
      else if (c === ",") { row.push(field); field = ""; }
      else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
      else if (c !== "\r") field += c;
    }
    if (field || row.length) { row.push(field); rows.push(row); }
    const [head, ...body] = rows;
    return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
  }

  async function sheetTab(name) {
    const url = `https://docs.google.com/spreadsheets/d/${C.SHEET_ID}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent(name)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    return parseCSV(await res.text());
  }

  const intId = (v) => String(parseInt(v, 10));

  async function load() {
    const [papers, segments] = await Promise.all([
      fetch("data/papers.json").then((r) => r.json()),
      fetch("data/segments.json").then((r) => r.json()),
    ]);
    state.papers = papers;
    state.segments = segments;
    if (C.SHEET_ID) {
      const link = $("#sheet-link");
      link.href = `https://docs.google.com/spreadsheets/d/${C.SHEET_ID}/edit`;
      link.hidden = false;
      const [pn, sn, ids] = await Promise.allSettled([
        sheetTab(C.SHEET_TABS.papers), sheetTab(C.SHEET_TABS.segments), sheetTab(C.SHEET_TABS.driveIds),
      ]);
      if (pn.status === "fulfilled") pn.value.forEach((r) => { if (r.content_id) state.paperNotes[intId(r.content_id)] = r; });
      if (sn.status === "fulfilled") sn.value.forEach((r) => {
        if (r.content_id && (r.verified_type || r.role || r.note)) state.segNotes[`${intId(r.content_id)}_${intId(r.segment)}`] = r;
      });
      if (ids.status === "fulfilled") ids.value.forEach((r) => { if (r.name && r.id) state.driveIds[r.name] = r.id; });
      [pn, sn, ids].filter((x) => x.status === "rejected").forEach((x) => console.warn("Sheet not read:", x.reason));
    }
  }

  // ---------- derived flags (verified values win over automatic ones) ----------
  function segType(pid, seg, auto) {
    const n = state.segNotes[`${pid}_${seg}`];
    return (n && CODE[n.verified_type]) || auto;
  }
  function typesOf(p) {
    const segs = state.segments[p.id] || [];
    return new Set(segs.map(([seg, t]) => segType(p.id, seg, t)));
  }
  function hasDemo(p) {
    const v = (state.paperNotes[p.id] || {}).has_demo_verified;
    if (v === "yes" || v === "no") return { value: v === "yes", verified: true };
    return { value: p.scanned ? typesOf(p).has("v") : null, verified: false };
  }
  const status = (p) => (p.scanned ? "scanned" : p.downloaded ? "downloaded" : "missing");
  const checked = (p) => ((state.paperNotes[p.id] || {}).status === "checked" ? "checked" : "to_check");
  const slideCount = (p) => (state.segments[p.id] || []).filter(([seg, t]) => "se".includes(segType(p.id, seg, t))).length;

  // ---------- list view ----------
  function fillSessions() {
    const sel = $("#filters select[name=session]");
    [...new Set(state.papers.map((p) => p.session))].sort().forEach((s) => sel.add(new Option(s, s)));
  }

  function filters() { return Object.fromEntries(new FormData($("#filters"))); }

  function renderList() {
    const f = filters();
    const q = (f.q || "").toLowerCase();
    const yn = (want, has) => !want || (want === "yes") === has;
    let rows = state.papers.filter((p) => {
      if (q && !(`${p.title} ${p.authors}`.toLowerCase().includes(q))) return false;
      if (f.session && p.session !== f.session) return false;
      if (f.status && status(p) !== f.status) return false;
      if (f.checked && checked(p) !== f.checked) return false;
      const scanned = p.scanned;
      if ((f.demo || f.speaker || f.embedded || f.inset) && !scanned) return false;
      if (!yn(f.demo, hasDemo(p).value)) return false;
      const types = typesOf(p);
      if (!yn(f.speaker, types.has("p"))) return false;
      if (!yn(f.embedded, types.has("e"))) return false;
      if (!yn(f.inset, p.inset)) return false;
      return true;
    });
    const by = {
      session: (a, b) => a.session.localeCompare(b.session) || a.title.localeCompare(b.title),
      title: (a, b) => a.title.localeCompare(b.title),
      slides: (a, b) => slideCount(b) - slideCount(a),
      excluded: (a, b) => (b.excluded ?? -1) - (a.excluded ?? -1),
    }[f.sort || "session"];
    rows.sort(by);
    $("#count").textContent = `${rows.length} of ${state.papers.length} papers`;
    $("#rows").innerHTML = rows.map((p) => {
      const d = hasDemo(p);
      const demo = d.value === null ? "" :
        `<span class="badge ${d.value ? "yes" : ""} ${d.verified ? "verified" : ""}" title="${d.verified ? "verified" : "automatic"}">${d.value ? "yes" : "no"}${d.verified ? " ✓" : ""}</span>`;
      const st = { scanned: "scanned", downloaded: "downloaded", missing: "not downloaded" }[status(p)];
      return `<tr data-id="${p.id}">
        <td><div class="title">${esc(p.title)}</div><div class="authors">${esc(p.authors)}</div></td>
        <td class="session">${esc(p.session)}</td>
        <td class="num">${p.scanned ? slideCount(p) : ""}</td>
        <td>${demo}</td>
        <td class="num">${p.excluded == null ? "" : Math.round(p.excluded * 100) + "%"}</td>
        <td><span class="badge ${status(p) === "missing" ? "missing" : ""}">${st}</span>${checked(p) === "checked" ? ' <span class="badge verified">checked</span>' : ""}</td>
      </tr>`;
    }).join("");
  }

  // ---------- paper view ----------
  function imageURL(id, w = C.IMAGE_WIDTH) { return `https://lh3.googleusercontent.com/d/${id}=w${w}`; }
  function fallbackURL(id, w = C.IMAGE_WIDTH) { return `https://drive.google.com/thumbnail?id=${id}&sz=w${w}`; }
  function videoAt(p, t) { return `${p.video}${p.video.includes("?") ? "&" : "?"}t=${Math.floor(t)}s`; }

  // ---------- embedded YouTube player ----------
  let ytApi = null, player = null, pendingSeek = null;
  function loadYouTubeAPI() {
    if (!ytApi) ytApi = new Promise((resolve) => {
      window.onYouTubeIframeAPIReady = resolve;
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      document.head.append(s);
    });
    return ytApi;
  }
  function youtubeId(url) { const m = (url || "").match(/(?:[?&]v=|youtu\.be\/|embed\/)([\w-]{11})/); return m ? m[1] : null; }
  function destroyPlayer() {
    try { if (player && player.destroy) player.destroy(); } catch (err) { /* iframe already removed */ }
    player = null; pendingSeek = null;
  }
  function mountPlayer(p) {
    destroyPlayer();
    const vid = youtubeId(p.video);
    if (!vid) return;
    loadYouTubeAPI().then(() => {
      const el = document.getElementById(`yt-${p.id}`);
      if (!el) return;   // the reader has left this paper
      player = new YT.Player(el, {
        videoId: vid,
        playerVars: { rel: 0, playsinline: 1 },
        events: { onReady: () => { if (pendingSeek !== null) { seek(pendingSeek); pendingSeek = null; } } },
      });
    });
  }
  function seek(t) {
    const box = $("#player");
    if (box) box.scrollIntoView({ behavior: "smooth", block: "center" });
    if (player && player.seekTo) { player.seekTo(t, true); player.playVideo(); }
    else pendingSeek = t;
  }

  function renderPaper(id) {
    const p = state.papers.find((x) => x.id === id);
    const view = $("#paper-view");
    if (!p) { view.innerHTML = `<a class="back" href="#">← All papers</a><p>Unknown paper ${esc(id)}.</p>`; return; }
    const segs = state.segments[p.id] || [];
    const pn = state.paperNotes[p.id] || {};
    const total = p.duration || (segs.length ? segs[segs.length - 1][3] : 1);
    const tiles = segs.map(([seg, auto, a, b]) => {
      const t = segType(p.id, seg, auto);
      const sn = state.segNotes[`${p.id}_${seg}`] || {};
      let frame;
      if ("se".includes(t)) {
        const did = state.driveIds[`${p.id}_${pad3(seg)}.png`];
        frame = did
          ? `<img loading="lazy" alt="Slide ${seg}" src="${imageURL(did, C.THUMB_WIDTH)}" data-full="${imageURL(did)}" onerror="this.onerror=null;this.src='${fallbackURL(did, C.THUMB_WIDTH)}'">`
          : `<span class="muted">image not on Drive yet</span>`;
      } else {
        frame = `<a class="placeholder t-${t}" style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;text-decoration:none"
          href="${videoAt(p, a)}" target="_blank" rel="noopener">${TYPE[t].label}</a>`;
      }
      const ann = [
        sn.verified_type ? `verified: <b>${esc(sn.verified_type)}</b> (auto: ${TYPE[auto].name})` : "",
        sn.role ? `role: <b>${esc(sn.role)}</b>` : "",
        sn.note ? esc(sn.note) : "",
      ].filter(Boolean).join(" · ");
      return `<div class="tile" data-seg="${seg}">
        <div class="frame">${frame}</div>
        <div class="cap" title="${TYPE[t].label}"><span class="dot t-${t}"></span><span class="n">${seg}</span><span class="label">${TYPE[t].label}</span>
          <a class="t" href="${videoAt(p, a)}" target="_blank" rel="noopener">${mmss(a)}–${mmss(b)}</a></div>
        ${ann ? `<div class="ann">${ann}</div>` : ""}
      </div>`;
    }).join("");
    const bar = segs.map(([seg, auto, a, b]) =>
      `<span class="t-${segType(p.id, seg, auto)}" data-seg="${seg}" data-t="${a}" style="width:${(100 * (b - a)) / total}%" title="${seg} · ${mmss(a)}–${mmss(b)} · play from ${mmss(a)}"></span>`).join("");
    const d = hasDemo(p);
    view.innerHTML = `
      <a class="back" href="#">← All papers</a>
      <div class="paper-head">
        <h1>${esc(p.title)}</h1>
        <div class="authors">${esc(p.authors)}</div>
        <div class="meta">
          <span>${esc(p.session)}</span>
          <a href="${esc(p.doi)}" target="_blank" rel="noopener">DOI</a>
          <a href="${esc(p.video)}" target="_blank" rel="noopener">Talk video</a>
          <span>${p.duration ? mmss(p.duration) : ""}${p.height ? ` · ${p.height}p` : ""}</span>
          <span>content id ${p.id}</span>
          ${d.value === null ? "" : `<span>demo video: ${d.value ? "yes" : "no"} (${d.verified ? "verified" : "automatic"})</span>`}
          ${p.inset ? "<span>speaker inset</span>" : ""}
          <span>${checked(p) === "checked" ? "checked" : "to check"}${pn.annotator ? ` by ${esc(pn.annotator)}` : ""}</span>
        </div>
        ${pn.note ? `<div class="note">${esc(pn.note)}</div>` : ""}
      </div>
      ${segs.length ? `<div class="timeline">${bar}</div>
        <div class="legend">${Object.entries(TYPE).map(([k, v]) => `<span><i class="t-${k}"></i>${v.label}</span>`).join("")}</div>
        <div class="grid">${tiles}</div>`
        : `<p class="muted">${p.downloaded ? "Not scanned yet." : "Video not downloaded yet."}</p>`}
      ${youtubeId(p.video) ? `<div class="player" id="player"><div id="yt-${p.id}"></div></div>` : ""}`;
    window.scrollTo(0, 0);
    mountPlayer(p);
  }

  // ---------- routing ----------
  function route() {
    const m = location.hash.match(/^#\/paper\/(\d+)/);
    $("#list-view").hidden = !!m;
    $("#paper-view").hidden = !m;
    if (m) renderPaper(m[1]);
    else { destroyPlayer(); $("#paper-view").innerHTML = ""; renderList(); }
  }

  function summary() {
    const s = state.papers.filter((p) => p.scanned).length;
    const dl = state.papers.filter((p) => p.downloaded).length;
    $("#summary").textContent = `${state.papers.length} papers · ${dl} downloaded · ${s} scanned`;
  }

  document.addEventListener("click", (e) => {
    const tr = e.target.closest("tr[data-id]");
    if (tr) { location.hash = `#/paper/${tr.dataset.id}`; return; }
    const bit = e.target.closest(".timeline span[data-t]");
    if (bit) { seek(Number(bit.dataset.t)); return; }
    const img = e.target.closest(".tile img");
    if (img) {
      const box = document.createElement("div");
      box.className = "lightbox";
      box.innerHTML = `<img src="${img.dataset.full || img.src}" alt="">`;
      box.addEventListener("click", () => box.remove());
      document.body.append(box);
    }
  });
  // hovering a tile highlights its timeline segment, and the reverse
  function highlight(seg, on) {
    document.querySelectorAll(`#paper-view [data-seg="${seg}"]`).forEach((el) => el.classList.toggle("hl", on));
  }
  document.addEventListener("mouseover", (e) => {
    const el = e.target.closest("#paper-view [data-seg]");
    if (el) highlight(el.dataset.seg, true);
  });
  document.addEventListener("mouseout", (e) => {
    const el = e.target.closest("#paper-view [data-seg]");
    if (el && !el.contains(e.relatedTarget)) highlight(el.dataset.seg, false);
  });
  $("#filters").addEventListener("input", renderList);
  $("#filters").addEventListener("reset", () => setTimeout(renderList));
  window.addEventListener("hashchange", route);

  load().then(() => { fillSessions(); summary(); route(); })
        .catch((err) => { $("#count").textContent = `Could not load the data: ${err.message}`; });
})();
