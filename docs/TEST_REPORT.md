# Test report

Windows x64, Python 3.12.12 and Node 24.22.1. The final production build succeeded with 14 precached resources. The initial application JS is about 649 kB before compression and about 209 kB gzip. Vite warned about chunk size and removed two dependency comments. Recharts is a separate lazy chunk.

| Executed check | Outcome |
|---|---|
| Windows setup.ps1 and start.ps1 | Passed using the project-local cluster and venv |
| Pytest with PostgreSQL temporary schema | 22 passed |
| Vitest with jsdom and React Testing Library | 4 passed |
| Playwright with Chromium | 13 passed |
| TypeScript including unused local checks | Passed |
| Vite production bundle and service worker | Passed |
| Standalone model training and controlled benchmark | Completed with saved JSON |

Backend checks cover registration, failed and successful sign-in, logout, expired sessions, write guards, profile changes, account deletion, contacts, duplicate connections, request ownership, member eligibility, version replay, duplicate votes, concurrent confirmations, conflicting votes, inability to verify, timeouts, history opt-out, deletion and export, PDF access and selectable text, OCR, file cleanup, invalid and overlength audio, missing models, local silence decoding, benchmark math and ownership, scoring boundaries, negation and group isolation.

The unit tests exercise debounced local rules, empty input, accessible meter text, repeated indicators, empty history and error display. The browser checks used three isolated sessions. Both confirmations, a second run with a denial, real report download, dashboard and live benchmark were observed. Additional checks covered the fictional OCR fixture, account switching without reload, in-place login preserving a draft, offline screening, no API entries in Cache Storage, and web share handoff via multipart requests for text and file objects. The image and audio handoff cases check transport and user approval only. Independent extraction tests check media decoding.

The landing page and analyzer were exercised at 360, 390, 768, 1024 and 1440 CSS pixels, including navigation, light theme and horizontal overflow assertions. Desktop and narrow screenshots were inspected. These are browser viewports. Native Android behavior, speech intelligibility, installation on physical devices, other browsers, SMTP, Linux and Docker were not verified.

During development the browser exposed a stale demo account label, PostgreSQL returned inconsistent timestamp offsets, and Whisper rejected the PyAV 19 decoder interface. The fixes preserve the active session observer, force UTC per connection and pin PyAV 16.1.0. Tests cover those behaviors. The OCR fixture can turn capital I into a vertical bar. Always review the text.

Reproduction commands are in the [README](../README.md). API tests isolate the schema and remove it on teardown. Browser checks deliberately use fictional accounts and retain their visible histories.
