// Student view: browse, filter and open uploaded notes (photos and PDFs).

let notes = [];

const $ = id => document.getElementById(id);

async function loadNotes() {
  try {
    // Cache-buster so newly published notes show up right away.
    const res = await fetch(`data/notes.json?t=${Date.now()}`);
    if (!res.ok) throw new Error(res.status);
    notes = await res.json();
  } catch (e) {
    $("empty").hidden = false;
    $("empty").textContent = "Could not load notes. Please try again later.";
    return;
  }
  notes.forEach(n => { n.files = n.files || []; });
  notes.sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));

  // Only offer subjects that actually have notes.
  const used = SUBJECTS.filter(s => notes.some(n => n.subject === s));
  const extra = [...new Set(notes.map(n => n.subject))].filter(s => !SUBJECTS.includes(s));
  fillSelect($("subjectFilter"), [...used, ...extra], "All subjects");
  fillSelect($("levelFilter"), ["SL", "HL"], "SL & HL");
  fillSelect($("typeFilter"), TYPES, "All types");

  route();
}

function matches(n) {
  const q = $("search").value.trim().toLowerCase();
  const subject = $("subjectFilter").value;
  const level = $("levelFilter").value;
  const type = $("typeFilter").value;
  if (subject && n.subject !== subject) return false;
  if (level && !(n.level || "").includes(level)) return false;
  if (type && n.type !== type) return false;
  if (q) {
    const hay = [n.title, n.subject, n.topic, n.type, n.author, ...n.files.map(f => f.name)].join(" ").toLowerCase();
    if (!q.split(/\s+/).every(w => hay.includes(w))) return false;
  }
  return true;
}

function thumb(n) {
  const img = n.files.find(f => f.kind === "image");
  if (img) return `<div class="thumb"><img src="${fileUrl(img.path)}" alt="" loading="lazy"></div>`;
  if (n.files.length) return `<div class="thumb pdf"><span>PDF</span></div>`;
  return `<div class="thumb"></div>`;
}

function renderList() {
  const shown = notes.filter(matches);
  $("count").textContent = notes.length ? `${shown.length} of ${notes.length} resources` : "";
  $("empty").hidden = shown.length > 0;
  $("empty").textContent = notes.length ? "No notes match your filters yet." : "No notes have been published yet. Check back soon!";
  $("grid").innerHTML = shown.map(n => `
      <div class="card" data-id="${escapeHtml(n.id)}" tabindex="0">
        ${thumb(n)}
        <div class="tags">
          <span class="tag">${escapeHtml(n.subject)}</span>
          ${n.level ? `<span class="tag level">${escapeHtml(n.level)}</span>` : ""}
          <span class="tag type">${escapeHtml(n.type)}</span>
        </div>
        <h3>${escapeHtml(n.title)}</h3>
        ${n.topic ? `<div class="hint">${escapeHtml(n.topic)}</div>` : ""}
        <div class="meta">${escapeHtml(fileSummary(n.files))}<br>${escapeHtml(n.author || "")}${n.author ? " · " : ""}${formatDate(n.updatedAt)}</div>
      </div>`).join("");
}

function renderFile(f, i, total) {
  const url = fileUrl(f.path);
  const label = total > 1 ? `${i + 1} / ${total} · ${f.name}` : f.name;
  const head = `
    <div class="file-head">
      <span>${escapeHtml(label)} <span class="hint">(${formatSize(f.size)})</span></span>
      <span class="actions">
        <a class="btn secondary small" href="${url}" target="_blank" rel="noopener">Open</a>
        <a class="btn secondary small" href="${url}" download="${escapeHtml(f.name)}">Download</a>
      </span>
    </div>`;
  const body = f.kind === "pdf"
    ? `<iframe class="pdf-frame" src="${url}" title="${escapeHtml(f.name)}"></iframe>
       <a class="btn pdf-mobile" href="${url}" target="_blank" rel="noopener">Open PDF</a>`
    : `<a href="${url}" target="_blank" rel="noopener"><img class="photo" src="${url}" alt="${escapeHtml(f.name)}" loading="lazy"></a>`;
  return `<figure class="file">${head}${body}</figure>`;
}

function showNote(id) {
  const n = notes.find(x => x.id === id);
  if (!n) { location.hash = ""; return; }
  $("listView").hidden = true;
  $("noteView").hidden = false;
  $("noteTags").innerHTML = `
    <span class="tag">${escapeHtml(n.subject)}</span>
    ${n.level ? `<span class="tag level">${escapeHtml(n.level)}</span>` : ""}
    <span class="tag type">${escapeHtml(n.type)}</span>`;
  $("noteTitle").textContent = n.title;
  $("noteMeta").textContent = [n.topic, n.author && `by ${n.author}`, `updated ${formatDate(n.updatedAt)}`].filter(Boolean).join(" · ");
  $("noteFiles").innerHTML = n.files.map((f, i) => renderFile(f, i, n.files.length)).join("") ||
    '<p class="hint">This note has no files.</p>';
  document.title = `${n.title} – IB Exam Planner`;
  window.scrollTo(0, 0);
}

function route() {
  const id = decodeURIComponent(location.hash.replace(/^#/, ""));
  if (id) return showNote(id);
  $("noteView").hidden = true;
  $("listView").hidden = false;
  document.title = "IB Exam Planner";
  renderList();
}

$("grid").addEventListener("click", e => {
  const card = e.target.closest(".card");
  if (card) location.hash = encodeURIComponent(card.dataset.id);
});
$("grid").addEventListener("keydown", e => {
  const card = e.target.closest(".card");
  if (card && e.key === "Enter") location.hash = encodeURIComponent(card.dataset.id);
});
$("backLink").addEventListener("click", e => { e.preventDefault(); location.hash = ""; });
["search", "subjectFilter", "levelFilter", "typeFilter"].forEach(id =>
  $(id).addEventListener("input", renderList));
window.addEventListener("hashchange", route);

loadNotes();
