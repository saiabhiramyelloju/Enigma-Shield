# Test report

Windows x64, Python 3.12.12 and Node 24.22.1. The final production build succeeded with 16 precached resources. The initial application JS is about 658 kB before compression and about 212 kB gzip. Vite warned about chunk size and removed two dependency comments. Recharts is a separate lazy chunk.

| Executed check | Outcome |
|---|---|
| Windows setup.ps1 and start.ps1 | Passed using the project-local cluster and venv |
| Pytest with PostgreSQL temporary schema | 28 passed |
| Vitest with jsdom and React Testing Library | 4 passed |
| Playwright with Chromium | 17 passed |
| TypeScript including unused local checks | Passed |
| Vite production bundle and service worker | Passed |
| Standalone model training and controlled benchmark | Completed with saved JSON |

Backend checks cover registration, failed and successful sign-in, logout, expired sessions, write guards, profile changes, account deletion, contacts, duplicate connections, request ownership, member eligibility, version replay, duplicate votes, concurrent confirmations, conflicting votes, inability to verify, timeouts, history opt-out, deletion and export, PDF access and selectable text, OCR, file cleanup, invalid and overlength audio, missing models, local silence decoding, benchmark math and ownership, scoring boundaries, negation and group isolation.

The unit tests exercise debounced local rules, empty input, accessible meter text, repeated indicators, empty history and error display. The browser checks used three isolated sessions. Both confirmations, a second run with a denial, real report download, dashboard and live benchmark were observed. Additional checks covered the fictional OCR fixture, account switching without reload, in-place login preserving a draft, offline screening, no API entries in Cache Storage, and web share handoff via multipart requests for text and file objects. The image and audio handoff cases check transport and user approval only. Independent extraction tests check media decoding.

The landing page and analyzer were exercised at 360, 390, 768, 1024 and 1440 CSS pixels, including navigation, light theme and horizontal overflow assertions. Desktop and narrow screenshots were inspected. These are browser viewports. Native Android behavior, speech intelligibility, installation on physical devices, other browsers, SMTP, Linux and Docker were not verified.

During development the browser exposed a stale demo account label, PostgreSQL returned inconsistent timestamp offsets, and Whisper rejected the PyAV 19 decoder interface. The fixes preserve the active session observer, force UTC per connection and pin PyAV 16.1.0. Tests cover those behaviors. The OCR fixture can turn capital I into a vertical bar. Always review the text.

## Voice upgrade

The [voice evaluation](VOICE_PROTECTION.md) describes the 28 public source clips, the compressed copies, the negative controls and the paired CPU experiment. Run scripts/fetch_voice_samples.py after installing the optional models to exercise the full suite. The optional inference tests skip when their assets are absent. All 49 tests ran here.

Backend tests verify strict inference on labeled clips, sustained warnings across multiple windows, recovery through silence, and the availability response for absent or invalid weights. The policy tests supply known financial pressure text to isolate the combined and missing-detector cases from transcription accuracy. A real upload goes through Whisper and AASIST-L. The PDF includes the experimental warning. Forged and cross-account assessment receipts are refused. Anonymous, wrong-origin and unapproved remote streams are refused.

Four Chromium tests cover browser permission denial via Permissions Policy, virtual microphone input with live inference, two-browser WebRTC and recorded voice uploads. The microphone check exercises disconnection, explicit stop and route cleanup. The call check covers rejection, acceptance, mute, unmute, denial, grant, withdrawal and end. It compares the actual analyzed track ID against the incoming audio element and the local microphone, verifies that consent withdrawal closes the analysis socket, and checks microphone release on both sides. The upload case verifies that synthetic speech can accompany a low language risk score. Desktop and 390-pixel mobile layouts were inspected.

The browser tests use virtual input devices. Physical microphones, speakerphone replay, separate LAN devices and STUN/TURN remain untested. The observed looped human false alert is a reason to verify independently. These checks establish application behavior, with no clinical or forensic reliability claim.

Reproduction commands are in the [README](../README.md). API tests isolate the schema and remove it on teardown. Browser checks deliberately use fictional accounts and retain their visible histories.
