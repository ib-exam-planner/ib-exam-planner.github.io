// Shared helpers for the student and admin pages.

const SUBJECTS = [
  "English A", "Spanish B", "French B", "Japanese A", "Korean A",
  "History", "Economics", "Business Management", "Psychology", "Geography",
  "Biology", "Chemistry", "Physics", "Computer Science", "ESS",
  "Math AA", "Math AI", "Visual Arts", "Theory of Knowledge", "Extended Essay", "Other"
];
const LEVELS = ["SL", "HL", "SL/HL"];
const TYPES = ["Notes", "Study guide", "Practice questions", "Exam tips", "Other"];

// Render markdown safely (marked + DOMPurify are loaded from a CDN in the HTML).
function renderMarkdown(md) {
  const html = window.marked ? marked.parse(md || "") : escapeHtml(md || "");
  return window.DOMPurify ? DOMPurify.sanitize(html) : html;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function formatDate(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function fillSelect(select, values, placeholder) {
  select.innerHTML = (placeholder ? `<option value="">${escapeHtml(placeholder)}</option>` : "") +
    values.map(v => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join("");
}
