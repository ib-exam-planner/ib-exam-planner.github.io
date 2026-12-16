// Shared helpers for the student and admin pages.

const SUBJECTS = [
  "English A", "Spanish B", "French B", "Japanese A", "Korean A",
  "History", "Economics", "Business Management", "Psychology", "Geography",
  "Biology", "Chemistry", "Physics", "Computer Science", "ESS",
  "Math AA", "Math AI", "Visual Arts", "Theory of Knowledge", "Extended Essay", "Other"
];
const LEVELS = ["SL", "HL", "SL/HL"];
const TYPES = ["Notes", "Study guide", "Practice questions", "Exam tips", "Other"];

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function formatDate(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function formatSize(bytes) {
  if (!bytes && bytes !== 0) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// URL of an uploaded file, relative to the site root. Each path segment is encoded.
function fileUrl(path) {
  return path.split("/").map(encodeURIComponent).join("/");
}

function fileSummary(files) {
  const imgs = files.filter(f => f.kind === "image").length;
  const pdfs = files.filter(f => f.kind === "pdf").length;
  return [imgs && `${imgs} photo${imgs > 1 ? "s" : ""}`, pdfs && `${pdfs} PDF${pdfs > 1 ? "s" : ""}`]
    .filter(Boolean).join(" · ");
}

function fillSelect(select, values, placeholder) {
  select.innerHTML = (placeholder ? `<option value="">${escapeHtml(placeholder)}</option>` : "") +
    values.map(v => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join("");
}
