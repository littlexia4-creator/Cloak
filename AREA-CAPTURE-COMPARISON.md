# Area-capture comparison: GankInterview 1.7.2 and Interview Pocket

The root-level REA JSON evidence bundle is retained in Git history. Restore it
with `git restore --source=8627203 -- rea-area-indicator-evidence.json`.

This compares the locally installed GankInterview 1.7.2 artifact with the
current Interview Pocket source. The original's V8 bytecode was disassembled
using a locally modified jscd 0.3.3; its renderer indicator is readable
packaged JavaScript. No original app code was executed for these new findings.
Runtime behavior and versions 2.2.8/2.4.8 are not established by this report.

## Selection interaction

The original's listener registers `uIOhook.on('click', ...)` through
`uiohook-napi`. The selected `onGlobalClick` bytecode checks
`isAreaSelecting` and forwards the event coordinates to
`handleAreaSelectionClick`. The latter stores the first point, emits a
selection update, and interprets the next call as the opposite corner. The
readable indicator says “Click the first corner” / “Click the second corner”.
This supports a two-click interaction in the examined path; it does not prove
what all native hook versions emit for a drag, or that the hook started on the
running computer. The hook passes button information, but the selected area
callback does not establish a left-button-only requirement.

Interview Pocket shows a new Electron window covering the chosen display,
accepts left-button pointer events, and supports a drag or two clicks. It
captures the pointer during an active drag and clamps selection to that
display. These observations are from `selection.js` and `main.js`.

The original's renderer hook updates a small indicator within the application's
renderer when it receives start, update, and end messages. Its completion
callback calls the supplied hide callback after a successful selection. The
examined indicator code alone cannot prove there is no other overlay or visual
elsewhere. Interview Pocket hides its toolbar before selection and uses a
transparent, screen-sized input window and a small first/second-corner indicator.
That window intercepts the user's selection clicks; whether the original hook
passes or suppresses clicks in every scenario was not tested.

## Size, timing and cancellation

Both implementations use a minimum of 10 units per dimension in their selected
paths. The original handler compares the coordinates supplied by the hook;
Interview Pocket validates display-independent coordinates in the selection
window and main process. Their physical-pixel behavior under scaling is not
proven identical. Both expose Escape cancellation in a renderer; in the
original, the listener is a document keydown handler, so cancellation when the
window lacks focus is not established. Interview Pocket focuses its overlay
and cancels an undersized completed rectangle.

The original's selection completion callback awaits a 300 ms delay on Windows
after a successful result; Interview Pocket currently waits 100 ms after its
selection overlay closes. The original then invokes a PowerShell-based capture;
Interview Pocket calls Electron's desktop capturer. These waits alone do not
measure total latency or prove overlay-free captures.

## Pixels, displays, and storage

The original area path on Windows constructs a rectangle from the supplied
coordinates and uses `System.Drawing.Graphics.CopyFromScreen` via PowerShell,
writes a temporary PNG, reads it, and attempts to delete the temporary file.
The captured PNG is subsequently written to a main or extra screenshot queue.
The original global mouse code includes `screenToDipPoint` for window-related
coordinate handling, while the area callback prefers the event's original
coordinates. Exactly how that behaves with mixed DPI and cross-monitor
rectangles requires a real multi-monitor test.

Interview Pocket obtains the selected display's thumbnail through Electron's
`desktopCapturer`, scales the selection to thumbnail dimensions, and crops it.
The overlay is restricted to the selected display; a rectangle spanning two
displays is not supported. The current screenshot queue holds data URLs in
renderer memory until a completed solution record is saved. The original's
queue writes screenshot files as captures occur and removes the oldest once the
queue exceeds its configured maximum of five. Interview Pocket instead blocks
a sixth pending capture until one is deleted or the queue is reset.

## Screen sharing

Interview Pocket requests content protection for both the toolbar and the
selection overlay. The original requests protection for its main window, but
the provided static evidence does not establish what Zoom, Tencent Meeting, or
Chrome displays in any particular sharing mode. The protected overlay may
therefore produce a visible excluded or blank region depending on the capture
application. These are platform-dependent runtime questions, not results of
the static analysis.

## Evidence

- `research-evidence/original-global-mouse.disasm.txt`, IDs 98615, 98648,
  99434 and 99457; generated `original-global-mouse.resolved.js` has known
  unreliable control flow and must not be executed.
- `research-evidence/original-area-selection-with-children.disasm.txt`,
  especially IDs 86482, 86500 and 86537.
- `research-evidence/original-area-indicator.excerpt.js`, an exact excerpt of
  the extracted original renderer, SHA-256 of the complete renderer bundle
  `ab0e2ef01249629bfc586e858dce1b9b3ec10973f02bd9ab064d9954bb38b371`.
- `research-evidence/original-captureWindowsAreaScreenshot.disasm.txt`,
  `original-takeScreenshot.disasm.txt`, and `original-ScreenshotHelper.disasm.txt`.
- REA analyzed only the saved renderer excerpt, not the V8 bytecode. Its
  evidence bundle is `rea-area-indicator-evidence.json`; semantic coverage is
  partial, and the React hook and UI claims above were read from the excerpt.
