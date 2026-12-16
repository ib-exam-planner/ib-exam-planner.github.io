# IB Study Hub

A free study website for IB students, built as a CAS project (Group 3: Brendon Ahn, Thomas Cerqueira,
Korin Chihara, Rinpei Okubo, Junwon Yang; supervisor Ms. Alena Kovarova).

The app has two interfaces:

| Page | Who | What it does |
|---|---|---|
| `index.html` | Students | Browse, search and read notes. Filter by subject, SL/HL and type (Notes, Study guide, Practice questions, Exam tips). |
| `admin.html` | Team members | Sign in, then add, edit and delete notes, with a live Markdown preview. |

There is no server and no database. All notes live in [`data/notes.json`](data/notes.json).
The admin page saves a note by committing that file to this repository through the GitHub API,
and GitHub Pages hosts the site for free. Each change shows up in the repo's commit history,
so you can see who added what and undo mistakes.

## 1. Put the site online (GitHub Pages)

1. In this repository, go to **Settings → Pages**.
2. Under **Build and deployment**, set **Source** to *Deploy from a branch*, choose `main` and `/ (root)`, then **Save**.
3. After a minute the site is live at `https://<your-username>.github.io/<repo-name>/`.
   The admin page is at `…/admin.html`.

> GitHub Pages on a **private** repository needs a paid GitHub plan. To host for free, make the repository public
> (Settings → General → Danger Zone → Change visibility). Tokens are never stored in the repo, so this is safe.

## 2. Give each admin an access token

Each team member who should be able to add notes creates their own token:

1. On GitHub: profile picture → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. **Repository access:** *Only select repositories* → pick this repository.
3. **Permissions → Repository permissions → Contents:** *Read and write*.
4. Generate and copy the token (starts with `github_pat_`).

If a teammate's token is for a repository owned by someone else, the owner must first add them as a
collaborator (Settings → Collaborators).

## 3. Add notes

1. Open `admin.html` on the live site. Owner and repository fill in automatically on GitHub Pages.
2. Paste your token and click **Sign in**.
3. Fill in the title, subject, type and content, then click **Publish note**.
4. The student site updates within about a minute.

Content uses Markdown: `## Heading`, `**bold**`, `- bullet`, `1. numbered`, `> tip box`, tables, and `` `code` ``.

## Security notes

- The admin page is public, but it cannot change anything without a token that has write access to this repo.
- The token is kept only in your browser (`localStorage` if you tick *Remember on this device*). Untick it on shared or school computers, and use **Sign out** when done.
- Note content is sanitized before display, so pasted HTML cannot run scripts on the student site.
- If a token leaks, delete it on GitHub (Developer settings) and create a new one.

## Running locally

Any static file server works, for example:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. Signing in on the admin page still saves to the GitHub repository.

## Files

```
index.html          student interface
admin.html          admin interface
assets/style.css    shared styles
assets/common.js    subjects, levels, types, Markdown rendering
assets/student.js   student page logic
assets/admin.js     admin page logic (GitHub API)
data/notes.json     all notes
```

To change the subject list or note types, edit the arrays at the top of `assets/common.js`.
