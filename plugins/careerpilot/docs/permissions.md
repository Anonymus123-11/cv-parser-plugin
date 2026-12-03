# Permissions

CareerPilot reads a CV and a job description, then writes tailored documents. It has real effects; this file states them exactly.

## What the tool reads

- `cvText` / `jdText` passed inline, or `cvPath` / `jdPath` **inside the session workspace**. Files are read once, capped at 2 MB, and CV content is capped at 200 000 characters (JD at 40 000).
- Nothing else. No network, no environment secrets, no other paths. Text and path for the same input are mutually exclusive and rejected.

## What the tool writes

- Only under `outputDir` (default `./careerpilot-out`). Every target path is resolved and checked with `assertInside` before writing; a path escaping that directory aborts the whole operation. A cancelled operation (`exec.signal`) stops before any write.
- `prepare_application` / `tailor_cv` / `write_application_letter` called **from the core directly** are pure: they return documents in memory and touch no disk. Only the tool layer persists.

## What the tool executes

- A PDF converter, only when `format` includes `pdf`: Chromium headless (`msedge.exe`/`chrome.exe`) printing HTML to PDF, or LibreOffice `soffice`. Both are optional; if neither exists the tool writes Markdown + DOCX and returns a `warnings[]` entry instead of failing silently.
- Microsoft Word COM is **off by default** (`CAREERPILOT_WORD=1` enables it). It was disabled after Word opened modal error dialogs and left orphan background processes on a sandboxed machine.
- Converters run with a time budget (default 60 s, `CAREERPILOT_PDF_TIMEOUT_MS`, hard cap 300 s) and their stdout/stderr are discarded. `CAREERPILOT_NO_PDF=1` disables the PDF step entirely.

## Data handling

- CV, JD and generated documents are personal data. They are never logged, never sent anywhere, and never written outside `outputDir`. `careerpilot-out/` and `data/runtime/` are git-ignored.
- The plugin does not call an LLM. Wording is produced deterministically from lines that already exist in the CV; anything the CV lacks is reported in `missingSkills[]` / `gaps[]` instead of being invented.
- If a CV's line is inserted verbatim into a letter in the other language, a `warnings[]` entry says so.

## Approval and cancellation

- The host supplies the cancellation signal; the tool checks it before reading, before composing and before each write.
- No improvement or bypass of the host's approval policy is implemented. Installation of the bundle into a DSH profile and publication to a Git remote each require separate, explicit authorization.
