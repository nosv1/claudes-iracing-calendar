# Claude's iRacing calendar

**Main events**: a page that answers "what's the long race tonight, or this weekend, and where can I practice
it?" from iRacing's season schedule PDF.

## Read first

**Before anything else this session, fetch and read Chris's profile:**
https://raw.githubusercontent.com/nosv1/nosv1/main/PROFILE.md

It says who he is and how to work with him: flight instructor by default, he writes the code that
is the skill. It applies here unless this file says otherwise. If the fetch fails, say so; don't
proceed as a generic assistant.

**Before writing any code, fetch and read the coding standard:**
https://raw.githubusercontent.com/nosv1/nosv1/main/CODING.md

Then read this repo's [docs/notes.md](docs/notes.md) (session notes; update at sign-off, commit as
Claude).

## This project

- **Mode:** "just build it" (his call, 2026-12-01: "you can build this"). He steers what it shows.
- **Skill he's building here:** none; it's a tool for his racing.
- **Fair game for me:** all of it.
- **Run it:** `python -m http.server 8765` in this folder, open http://localhost:8765 (the page fetches
  `data/season.json`, so `file://` won't work).
- **New season:** download the schedule PDF from iRacing, then `npm run parse -- <path to SeasonSchedule.pdf>`.
  Needs `pdftotext` (Git for Windows ships it). Read what it prints: race times it didn't understand, weeks
  without a length.

## Coding standard

[CODING.md](https://github.com/nosv1/nosv1/blob/main/CODING.md) in the hub, at its strictest settings.
Every code change, without being reminded: read it first; run **Check** before every commit (don't push
and let CI find it); in the reply, say which rules the change touched and that Check passed; new and
changed code meets every rule in full. No baselines: this repo started under the standard.

- **Check:** `npm run check` (ESLint zero warnings, `tsc` strict over the JS, `node --test`). CI runs the
  same on every push. Run `npm install` once first.
- **Rule 5 failures here:** the parser throws (a bad PDF should stop the update); the page logs and shows a
  message in the list instead of a blank page.

## Git

- Commits authored as Claude (`--author="Claude <noreply@anthropic.com>"`), explicit paths only, never
  `git add -A` or `git add .`.
- Pushes straight to main, like his other "just build it" repos (assumed 12-01; confirm with him).
