// Admin view: add / edit / delete notes by committing data/notes.json
// to the GitHub repository through the GitHub REST API.

const $ = id => document.getElementById(id);
const NOTES_PATH = "data/notes.json";
const STORE_KEY = "ibStudyHubAdmin";

let cfg = null;       // { owner, repo, branch, token }
let notes = [];
let editingId = null;

// ---------- UTF-8 safe base64 ----------
function toBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin);
}
function fromBase64(b64) {
  const bin = atob(b64.replace(/\s/g, ""));
  return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
}

// ---------- GitHub API ----------
async function gh(path, options = {}) {
  const res = await fetch(`https://api.github.com${path}`, {
    ...options,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${cfg.token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(options.headers || {})
    }
  });
  if (!res.ok) {
    let msg = `${res.status}`;
    try { msg += ` ${(await res.json()).message}`; } catch (_) {}
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return res.status === 204 ? null : res.json();
}

const repoPath = () => `/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`;

async function fetchNotesFile() {
  const file = await gh(`${repoPath()}/contents/${NOTES_PATH}?ref=${encodeURIComponent(cfg.branch)}`);
  let text = file.content;
  if (!text) {
    // Files over 1 MB come without inline content; fetch the blob instead.
    text = (await gh(`${repoPath()}/git/blobs/${file.sha}`)).content;
  }
  return { sha: file.sha, notes: JSON.parse(fromBase64(text)) };
}

// Fetch the latest file, apply a change, commit it. Retries if someone else
// published at the same moment (sha conflict).
async function commitChange(message, change) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { sha, notes: latest } = await fetchNotesFile();
    const updated = change(latest);
    try {
      await gh(`${repoPath()}/contents/${NOTES_PATH}`, {
        method: "PUT",
        body: JSON.stringify({
          message,
          branch: cfg.branch,
          sha,
          content: toBase64(JSON.stringify(updated, null, 2) + "\n")
        })
      });
      notes = updated;
      return;
    } catch (e) {
      if (e.status !== 409 && e.status !== 422) throw e;
    }
  }
  throw new Error("Someone else is saving at the same time. Please try again.");
}

// ---------- Sign in ----------
function guessRepoFromUrl() {
  // On GitHub Pages the URL is https://<owner>.github.io/<repo>/admin.html
  const m = location.hostname.match(/^([^.]+)\.github\.io$/i);
  if (!m) return {};
  const repo = location.pathname.split("/").filter(Boolean)[0];
  return { owner: m[1], repo: repo && !repo.endsWith(".html") ? repo : `${m[1]}.github.io` };
}

async function connect() {
  cfg = {
    owner: $("owner").value.trim(),
    repo: $("repo").value.trim(),
    branch: $("branch").value.trim() || "main",
    token: $("token").value.trim()
  };
  if (!cfg.owner || !cfg.repo || !cfg.token) {
    setStatus("connectStatus", "Please fill in owner, repository and token.", "err");
    return;
  }
  $("connectBtn").disabled = true;
  setStatus("connectStatus", "Checking access…");
  try {
    const repoInfo = await gh(repoPath());
    if (repoInfo.permissions && !repoInfo.permissions.push) {
      throw new Error("This token can read the repo but cannot write to it.");
    }
    ({ notes } = await fetchNotesFile());
    if ($("remember").checked) localStorage.setItem(STORE_KEY, JSON.stringify(cfg));
    else localStorage.removeItem(STORE_KEY);
    $("connectPanel").hidden = true;
    $("adminArea").hidden = false;
    $("whoami").textContent = `${cfg.owner}/${cfg.repo} · ${cfg.branch}`;
    renderRows();
  } catch (e) {
    const hint = e.status === 401 ? " (token is invalid or expired)"
      : e.status === 404 ? " (repo, branch or data/notes.json not found, or the token has no access to this repo)" : "";
    setStatus("connectStatus", `Sign-in failed: ${e.message}${hint}`, "err");
  } finally {
    $("connectBtn").disabled = false;
  }
}

function signOut() {
  localStorage.removeItem(STORE_KEY);
  location.reload();
}

// ---------- Form ----------
function slugify(s) {
  return s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_-]+/g, "-").slice(0, 50) || "note";
}

function readForm() {
  return {
    title: $("fTitle").value.trim(),
    topic: $("fTopic").value.trim(),
    subject: $("fSubject").value,
    level: $("fLevel").value,
    type: $("fType").value,
    author: $("fAuthor").value.trim(),
    content: $("fContent").value
  };
}

function resetForm() {
  editingId = null;
  ["fTitle", "fTopic", "fContent"].forEach(id => { $(id).value = ""; });
  $("fSubject").value = ""; $("fLevel").value = ""; $("fType").value = "";
  $("formTitle").textContent = "Add a new note";
  $("saveBtn").textContent = "Publish note";
  $("cancelBtn").hidden = true;
  updatePreview();
}

function startEdit(id) {
  const n = notes.find(x => x.id === id);
  if (!n) return;
  editingId = id;
  $("fTitle").value = n.title || "";
  $("fTopic").value = n.topic || "";
  $("fSubject").value = n.subject || "";
  $("fLevel").value = n.level || "";
  $("fType").value = n.type || "";
  $("fAuthor").value = n.author || "";
  $("fContent").value = n.content || "";
  $("formTitle").textContent = `Editing: ${n.title}`;
  $("saveBtn").textContent = "Save changes";
  $("cancelBtn").hidden = false;
  updatePreview();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function save() {
  const f = readForm();
  if (!f.title || !f.subject || !f.type || !f.content.trim()) {
    setStatus("saveStatus", "Title, subject, type and content are required.", "err");
    return;
  }
  localStorage.setItem("ibStudyHubAuthor", f.author);
  $("saveBtn").disabled = true;
  setStatus("saveStatus", "Publishing…");
  const now = new Date().toISOString();
  try {
    if (editingId) {
      const id = editingId;
      await commitChange(`Update note: ${f.title}`, list => {
        const i = list.findIndex(n => n.id === id);
        if (i === -1) throw new Error("This note was deleted by someone else.");
        list[i] = { ...list[i], ...f, updatedAt: now };
        return list;
      });
      setStatus("saveStatus", "Changes published ✓", "ok");
    } else {
      const id = `${slugify(f.title)}-${Math.random().toString(36).slice(2, 7)}`;
      await commitChange(`Add note: ${f.title}`, list => [...list, { id, ...f, createdAt: now, updatedAt: now }]);
      setStatus("saveStatus", "Note published ✓", "ok");
    }
    resetForm();
    renderRows();
  } catch (e) {
    setStatus("saveStatus", `Could not publish: ${e.message}`, "err");
  } finally {
    $("saveBtn").disabled = false;
  }
}

async function remove(id) {
  const n = notes.find(x => x.id === id);
  if (!n || !confirm(`Delete "${n.title}"? This removes it from the student site.`)) return;
  setStatus("saveStatus", "Deleting…");
  try {
    await commitChange(`Delete note: ${n.title}`, list => list.filter(x => x.id !== id));
    if (editingId === id) resetForm();
    renderRows();
    setStatus("saveStatus", "Note deleted ✓", "ok");
  } catch (e) {
    setStatus("saveStatus", `Could not delete: ${e.message}`, "err");
  }
}

// ---------- Rendering ----------
function renderRows() {
  const q = $("adminSearch").value.trim().toLowerCase();
  const list = [...notes]
    .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""))
    .filter(n => !q || [n.title, n.subject, n.type, n.topic, n.author].join(" ").toLowerCase().includes(q));
  $("noteCount").textContent = notes.length;
  $("noteRows").innerHTML = list.map(n => `
    <tr>
      <td><a href="./#${encodeURIComponent(n.id)}" target="_blank">${escapeHtml(n.title)}</a></td>
      <td>${escapeHtml(n.subject)}${n.level ? ` (${escapeHtml(n.level)})` : ""}</td>
      <td>${escapeHtml(n.type)}</td>
      <td>${formatDate(n.updatedAt)}</td>
      <td class="btns">
        <button class="secondary" data-edit="${escapeHtml(n.id)}">Edit</button>
        <button class="danger" data-del="${escapeHtml(n.id)}">Delete</button>
      </td>
    </tr>`).join("") || `<tr><td colspan="5" class="hint">No notes yet.</td></tr>`;
}

function updatePreview() {
  $("preview").innerHTML = renderMarkdown($("fContent").value) || '<p class="hint">Preview appears here.</p>';
}

function setStatus(id, text, kind = "") {
  $(id).textContent = text;
  $(id).className = `status ${kind}`;
}

// ---------- Init ----------
fillSelect($("fSubject"), SUBJECTS, "Choose subject…");
fillSelect($("fLevel"), LEVELS, "—");
fillSelect($("fType"), TYPES, "Choose type…");
$("fAuthor").value = localStorage.getItem("ibStudyHubAuthor") || "";

const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
const guess = guessRepoFromUrl();
$("owner").value = saved?.owner || guess.owner || "";
$("repo").value = saved?.repo || guess.repo || "";
$("branch").value = saved?.branch || "main";
$("token").value = saved?.token || "";

$("connectBtn").addEventListener("click", connect);
$("token").addEventListener("keydown", e => { if (e.key === "Enter") connect(); });
$("signOutBtn").addEventListener("click", signOut);
$("saveBtn").addEventListener("click", save);
$("cancelBtn").addEventListener("click", resetForm);
$("fContent").addEventListener("input", updatePreview);
$("adminSearch").addEventListener("input", renderRows);
$("noteRows").addEventListener("click", e => {
  const t = e.target;
  if (t.dataset.edit) startEdit(t.dataset.edit);
  if (t.dataset.del) remove(t.dataset.del);
});
updatePreview();
if (saved?.token) connect();
