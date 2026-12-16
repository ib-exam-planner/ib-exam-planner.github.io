// Student view: browse, filter and read notes from data/notes.json.

let notes = [];

const $ = id => document.getElementById(id);

async function loadNotes() {
  try {
    // Cache-buster so newly published notes show up right away.
    const res = await fetch(`data/notes.json?t=${Date.now()}`);
    if (!res.ok) throw new Error(res.status);
    notes = await res.json();
  } catch (e) {
    $("grid").innerHTML = "";
    $("empty").hidden = false;
    $("empty").textContent = "Could not load notes. Please try again later.";
    return;
  }
  notes.sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));

  // Only show subjects that actually have notes in the filter.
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
    const hay = [n.title, n.subject, n.topic, n.type, n.author, n.content].join(" ").toLowerCase();
    if (!q.split(/\s+/).every(w => hay.includes(w))) return false;
  }
  return true;
}

function renderList() {
  const shown = notes.filter(matches);
  $("count").textContent = `${shown.length} of ${notes.length} resources`;
  $("empty").hidden = shown.length > 0;
  $("grid").innerHTML = shown.map(n => {
    const preview = (n.content || "").replace(/<[^>]*>/g, "").replace(/[#>*`|_\-]/g, "").slice(0, 110);
    return `
      <div class="card" data-id="${escapeHtml(n.id)}" tabindex="0">
        <div class="tags">
          <span class="tag">${escapeHtml(n.subject)}</span>
          ${n.level ? `<span class="tag level">${escapeHtml(n.level)}</span>` : ""}
          <span class="tag type">${escapeHtml(n.type)}</span>
        </div>
        <h3>${escapeHtml(n.title)}</h3>
        ${n.topic ? `<div class="hint">${escapeHtml(n.topic)}</div>` : ""}
        <div class="hint">${escapeHtml(preview)}…</div>
        <div class="meta">${escapeHtml(n.author || "")} · ${formatDate(n.updatedAt)}</div>
      </div>`;
  }).join("");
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
  $("noteBody").innerHTML = renderMarkdown(n.content);
  document.title = `${n.title} – IB Study Hub`;
  window.scrollTo(0, 0);
}

function route() {
  const id = decodeURIComponent(location.hash.replace(/^#/, ""));
  if (id) return showNote(id);
  $("noteView").hidden = true;
  $("listView").hidden = false;
  document.title = "IB Study Hub";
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
