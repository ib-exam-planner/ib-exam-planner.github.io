// Admin view: upload photos / PDFs as notes, edit and delete them.
// Every change is ONE commit to the GitHub repository (files + data/notes.json
// together), made with the GitHub Git Data API.

const $ = id => document.getElementById(id);
const NOTES_PATH = "data/notes.json";
const UPLOAD_DIR = "uploads";
const STORE_KEY = "ibStudyHubAdmin";
const MAX_BYTES = 25 * 1024 * 1024;   // per file, after shrinking
const MAX_IMAGE_SIDE = 2400;          // px; larger photos are scaled down
const SHRINK_OVER_BYTES = 1.5 * 1024 * 1024;

let cfg = null;        // { owner, repo, branch, token }
let notes = [];
let editingId = null;
// Files shown in the form. Existing ones: { existing: true, path, name, kind, size }
// New ones: { file: Blob, name, kind, size, previewUrl }
let formFiles = [];

// ---------- base64 ----------
function textToBase64(str) {
  return bytesToBase64(new TextEncoder().encode(str));
}
function bytesToBase64(bytes) {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}
function base64ToText(b64) {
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
const post = (path, body) => gh(`${repoPath()}${path}`, { method: "POST", body: JSON.stringify(body) });

async function readNotesAt(ref) {
  const file = await gh(`${repoPath()}/contents/${NOTES_PATH}?ref=${encodeURIComponent(ref)}`);
  // Files over 1 MB come without inline content; fetch the blob instead.
  const b64 = file.content || (await gh(`${repoPath()}/git/blobs/${file.sha}`)).content;
  return JSON.parse(base64ToText(b64));
}

// Make one commit that adds `uploads` (array of {path, blob}), removes
// `removePaths`, and rewrites notes.json with change(latestNotes).
// Retries if someone else committed at the same moment.
async function commit(message, change, uploads = [], removePaths = [], onProgress = () => {}) {
  // Upload file contents first; blobs can be reused on retry.
  const blobShas = [];
  for (let i = 0; i < uploads.length; i++) {
    onProgress(`Uploading file ${i + 1} of ${uploads.length}…`);
    const bytes = new Uint8Array(await uploads[i].blob.arrayBuffer());
    const { sha } = await post("/git/blobs", { content: bytesToBase64(bytes), encoding: "base64" });
    blobShas.push(sha);
  }
  onProgress("Saving…");

  for (let attempt = 0; attempt < 4; attempt++) {
    const ref = await gh(`${repoPath()}/git/ref/heads/${encodeURIComponent(cfg.branch)}`);
    const parentSha = ref.object.sha;
    const parent = await gh(`${repoPath()}/git/commits/${parentSha}`);
    const updated = change(await readNotesAt(parentSha));

    const tree = [
      { path: NOTES_PATH, mode: "100644", type: "blob", content: JSON.stringify(updated, null, 2) + "\n" },
      ...uploads.map((u, i) => ({ path: u.path, mode: "100644", type: "blob", sha: blobShas[i] })),
      ...removePaths.map(p => ({ path: p, mode: "100644", type: "blob", sha: null }))
    ];
    const newTree = await post("/git/trees", { base_tree: parent.tree.sha, tree });
    const newCommit = await post("/git/commits", { message, tree: newTree.sha, parents: [parentSha] });
    try {
      await gh(`${repoPath()}/git/refs/heads/${encodeURIComponent(cfg.branch)}`, {
        method: "PATCH",
        body: JSON.stringify({ sha: newCommit.sha, force: false })
      });
      notes = updated;
      return;
    } catch (e) {
      if (e.status !== 422 && e.status !== 409) throw e;   // not fast-forward: retry on the new head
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
    notes = await readNotesAt(cfg.branch);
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

// ---------- File handling ----------
function kindOf(file) {
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return "pdf";
  if (file.type.startsWith("image/") || /\.(jpe?g|png|gif|webp|heic|heif)$/i.test(file.name)) return "image";
  return null;
}

function safeName(name) {
  const dot = name.lastIndexOf(".");
  const base = (dot > 0 ? name.slice(0, dot) : name).normalize("NFKD")
    .replace(/[^\w\s-]/g, "").trim().replace(/[\s_-]+/g, "-").slice(0, 40) || "file";
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "") : "";
  return ext ? `${base}.${ext}` : base;
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("unreadable image")); };
    img.src = url;
  });
}

// Shrink big photos (and convert formats browsers can't show, like HEIC) to JPEG.
async function prepareImage(file) {
  const needsConvert = !/^image\/(jpeg|png|gif|webp)$/.test(file.type);
  let img;
  try { img = await loadImage(file); } catch (_) {
    if (needsConvert) throw new Error(`${file.name}: this image format can't be shown in browsers. Please upload a JPG or PNG.`);
    return { blob: file, name: file.name };
  }
  const tooBig = Math.max(img.naturalWidth, img.naturalHeight) > MAX_IMAGE_SIDE || file.size > SHRINK_OVER_BYTES;
  if (!tooBig && !needsConvert) return { blob: file, name: file.name };
  if (file.type === "image/gif") return { blob: file, name: file.name };   // keep animations

  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise(r => canvas.toBlob(r, "image/jpeg", 0.85));
  if (!blob || (!needsConvert && blob.size >= file.size)) return { blob: file, name: file.name };
  return { blob, name: file.name.replace(/\.[^.]+$/, "") + ".jpg" };
}

async function addFiles(fileList) {
  setStatus("saveStatus", "");
  for (const file of fileList) {
    const kind = kindOf(file);
    if (!kind) { setStatus("saveStatus", `${file.name}: only photos and PDFs can be uploaded.`, "err"); continue; }
    try {
      setStatus("saveStatus", `Preparing ${file.name}…`);
      const { blob, name } = kind === "image" ? await prepareImage(file) : { blob: file, name: file.name };
      if (blob.size > MAX_BYTES) throw new Error(`${file.name} is ${formatSize(blob.size)}; the limit is 25 MB.`);
      formFiles.push({ file: blob, name, kind, size: blob.size, previewUrl: kind === "image" ? URL.createObjectURL(blob) : null });
      setStatus("saveStatus", "");
    } catch (e) {
      setStatus("saveStatus", e.message, "err");
    }
  }
  renderFileList();
}

function renderFileList() {
  $("fileList").innerHTML = formFiles.map((f, i) => {
    const src = f.existing ? (f.kind === "image" ? fileUrl(f.path) : null) : f.previewUrl;
    const preview = f.kind === "image" && src
      ? `<img src="${escapeHtml(src)}" alt="">`
      : `<div class="pdf-icon">PDF</div>`;
    return `
      <div class="file-item">
        ${preview}
        <div class="file-info">
          <div class="file-name">${escapeHtml(f.name)}</div>
          <div class="hint">${formatSize(f.size)}${f.existing ? " · already uploaded" : " · new"}</div>
        </div>
        <span class="order">
          <button class="secondary small" data-up="${i}" ${i === 0 ? "disabled" : ""} title="Move up">↑</button>
          <button class="secondary small" data-down="${i}" ${i === formFiles.length - 1 ? "disabled" : ""} title="Move down">↓</button>
          <button class="danger small" data-remove="${i}">Remove</button>
        </span>
      </div>`;
  }).join("");
}

// ---------- Form ----------
function slugify(s) {
  return s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_-]+/g, "-").slice(0, 40) || "note";
}

function readForm() {
  return {
    title: $("fTitle").value.trim(),
    topic: $("fTopic").value.trim(),
    subject: $("fSubject").value,
    level: $("fLevel").value,
    type: $("fType").value,
    author: $("fAuthor").value.trim()
  };
}

function clearFormFiles() {
  formFiles.forEach(f => f.previewUrl && URL.revokeObjectURL(f.previewUrl));
  formFiles = [];
  renderFileList();
}

function resetForm() {
  editingId = null;
  ["fTitle", "fTopic"].forEach(id => { $(id).value = ""; });
  $("fSubject").value = ""; $("fLevel").value = ""; $("fType").value = "";
  clearFormFiles();
  $("formTitle").textContent = "Upload a new note";
  $("saveBtn").textContent = "Publish note";
  $("cancelBtn").hidden = true;
}

function startEdit(id) {
  const n = notes.find(x => x.id === id);
  if (!n) return;
  clearFormFiles();
  editingId = id;
  $("fTitle").value = n.title || "";
  $("fTopic").value = n.topic || "";
  $("fSubject").value = n.subject || "";
  $("fLevel").value = n.level || "";
  $("fType").value = n.type || "";
  $("fAuthor").value = n.author || "";
  formFiles = (n.files || []).map(f => ({ ...f, existing: true }));
  renderFileList();
  $("formTitle").textContent = `Editing: ${n.title}`;
  $("saveBtn").textContent = "Save changes";
  $("cancelBtn").hidden = false;
  setStatus("saveStatus", "");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function save() {
  const f = readForm();
  if (!f.title || !f.subject || !f.type) {
    setStatus("saveStatus", "Title, subject and type are required.", "err");
    return;
  }
  if (!formFiles.length) {
    setStatus("saveStatus", "Add at least one photo or PDF.", "err");
    return;
  }
  localStorage.setItem("ibStudyHubAuthor", f.author);
  $("saveBtn").disabled = true;
  const now = new Date().toISOString();
  const id = editingId || `${slugify(f.title)}-${Math.random().toString(36).slice(2, 7)}`;
  const stamp = Date.now().toString(36);

  // Work out which files are uploaded, kept and removed.
  const uploads = [];
  const usedNames = new Set();
  const files = formFiles.map((ff, i) => {
    if (ff.existing) return { path: ff.path, name: ff.name, kind: ff.kind, size: ff.size };
    let name = `${String(i + 1).padStart(2, "0")}-${stamp}-${safeName(ff.name)}`;
    while (usedNames.has(name)) name = `x${name}`;
    usedNames.add(name);
    const path = `${UPLOAD_DIR}/${id}/${name}`;
    uploads.push({ path, blob: ff.file });
    return { path, name: ff.name, kind: ff.kind, size: ff.size };
  });
  const old = editingId ? (notes.find(n => n.id === editingId)?.files || []) : [];
  const removePaths = old.map(x => x.path).filter(p => !files.some(x => x.path === p));
  const progress = msg => setStatus("saveStatus", msg);

  try {
    if (editingId) {
      await commit(`Update note: ${f.title}`, list => {
        const i = list.findIndex(n => n.id === id);
        if (i === -1) throw new Error("This note was deleted by someone else.");
        list[i] = { ...list[i], ...f, files, updatedAt: now };
        return list;
      }, uploads, removePaths, progress);
      setStatus("saveStatus", "Changes published ✓", "ok");
    } else {
      await commit(`Add note: ${f.title}`,
        list => [...list, { id, ...f, files, createdAt: now, updatedAt: now }],
        uploads, [], progress);
      setStatus("saveStatus", "Note published ✓ It will appear on the site in 1–2 minutes.", "ok");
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
  if (!n || !confirm(`Delete "${n.title}" and its files? This removes it from the student site.`)) return;
  setStatus("saveStatus", "Deleting…");
  try {
    await commit(`Delete note: ${n.title}`, list => list.filter(x => x.id !== id),
      [], (n.files || []).map(f => f.path));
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
      <td>${escapeHtml(fileSummary(n.files || []))}</td>
      <td>${formatDate(n.updatedAt)}</td>
      <td class="btns">
        <button class="secondary" data-edit="${escapeHtml(n.id)}">Edit</button>
        <button class="danger" data-del="${escapeHtml(n.id)}">Delete</button>
      </td>
    </tr>`).join("") || `<tr><td colspan="5" class="hint">No notes yet. Upload the first one above.</td></tr>`;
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
$("adminSearch").addEventListener("input", renderRows);

$("fileInput").addEventListener("change", e => { addFiles([...e.target.files]); e.target.value = ""; });
const dz = $("dropzone");
["dragenter", "dragover"].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add("over"); }));
["dragleave", "drop"].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove("over"); }));
dz.addEventListener("drop", e => addFiles([...e.dataTransfer.files]));

$("fileList").addEventListener("click", e => {
  const d = e.target.dataset;
  const swap = (a, b) => { [formFiles[a], formFiles[b]] = [formFiles[b], formFiles[a]]; };
  if (d.remove !== undefined) {
    const [gone] = formFiles.splice(+d.remove, 1);
    if (gone?.previewUrl) URL.revokeObjectURL(gone.previewUrl);
  } else if (d.up !== undefined) swap(+d.up, +d.up - 1);
  else if (d.down !== undefined) swap(+d.down, +d.down + 1);
  else return;
  renderFileList();
});
$("noteRows").addEventListener("click", e => {
  const t = e.target;
  if (t.dataset.edit) startEdit(t.dataset.edit);
  if (t.dataset.del) remove(t.dataset.del);
});
if (saved?.token) connect();
