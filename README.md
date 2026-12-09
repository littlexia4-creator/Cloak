# Interview Pocket

A small Windows Electron app for capturing a selected display and asking DeepSeek for an answer suggestion.

## Run

```powershell
npm install
npm start
```

The app uses JavaScript and TypeScript together. `npm start` and `npm test`
compile the TypeScript files into the ignored `build/` directory automatically.
Run `npm run build` before launching Electron or running a manual test directly;
run `npm run check` to type-check and check JavaScript syntax.

The app starts as a floating toolbar. Drag its handle to move it; use **capture** to capture, **Solve** to generate an answer, and **Screenshots**, **Answer**, or the gear to open the corresponding workspace view or settings. Close either panel to return to the toolbar. Choose **Programming language** in Settings for code answers; your selection is saved on this computer. JavaScript is selected initially. A question that explicitly requires another language takes precedence. Under **Language settings**, select English or Chinese separately for the interface, screenshot answers, and voice answers. The choices are saved locally and default to English. Existing response-language preferences are preserved for both answer types when upgrading.

The DeepSeek API key is read automatically from `config.local.json` in this directory. That file is ignored by Git, but is stored in plaintext on this computer: restrict access and do not share it. Replace the key there when rotating it. Capture up to five screenshots, review them with Previous and Next, and select **Solve**. All queued screenshots are sent to DeepSeek. API usage may incur provider charges.

**Copy answer** copies fenced code blocks from the displayed answer, omitting explanations and blocks labeled as example input, output, or plain text. Multiple code blocks are copied in order. If no code block is present, the app leaves the clipboard unchanged. Press **Ctrl+Shift+C** to copy the screenshot answer even when click-through is enabled or another application has focus.

Global shortcuts follow the relevant GankInterview defaults:

| Shortcut | Action |
| --- | --- |
| Ctrl+B | Hide or restore the window |
| Ctrl+H | Capture the selected display |
| Ctrl+Enter | Generate a suggestion from the current capture |
| Ctrl+D | Continue the previous question using newly captured screenshots |
| Ctrl+L | Delete the last queued screenshot |
| Ctrl+R | Cancel a pending solution and reset the capture, context, and answer |
| Ctrl+Q | Quit |
| Ctrl+, / Ctrl+. | Scroll the answer by a page up / down |
| Ctrl+; / Ctrl+' | Scroll the answer up / down |
| Ctrl+arrow keys | Move the window, including across adjacent displays |
| Ctrl+[ / Ctrl+] | Decrease / increase window opacity |
| Ctrl+- / Ctrl+0 / Ctrl+= | Zoom out / reset / zoom in |
| Ctrl+Shift+Space | Alternate hide or restore shortcut |
| Ctrl+Shift+X | Toggle click-through mode |
| Ctrl+Shift+C | Copy runnable code from the screenshot answer |
| Ctrl+M | Start or stop voice capture |
| Ctrl+G / Ctrl+J | Answer a voice question / solve a voice coding question |

Area capture is selected by default. Choose a display in Settings (the primary display is selected initially), then press Ctrl+H or click capture. On that display, either hold the left mouse button and drag a rectangle, or click one corner and then click the opposite corner. Press Escape to cancel. Settings also offers full-screen capture of the selected display. The app hides itself during capture. Ctrl+R cancels a pending analysis; use Escape to cancel area selection. Use the answer panel's Previous page and Next page buttons to scroll the existing answer. Capture feedback and choose **Continue this question** to revise it; this sends its earlier screenshots and answers along with the new screenshots to DeepSeek. A continuation can include at most 20 earlier screenshots, subject to the combined request size limit. After a successful Solve or Continue, the pending queue is cleared. Capture another question and choose Solve to start it independently; the previous answer stays visible until the new answer arrives.

An area must be at least 10 by 10 display-independent pixels; an undersized second-corner selection is canceled. The capture and solve keyboard shortcuts each ignore repeated presses within one second. Buttons remain available independently of those shortcut guards.

The app requests Windows capture exclusion for its toolbar, panels, and area-selection overlay. Capture exclusion depends on Windows and the sharing application; it is not a guarantee. Test what a second participant actually sees using your particular sharing mode before relying on it. When a hide shortcut is available, the app also requests that Windows omit its window from the taskbar. Ctrl+B hides or restores the app. Other shortcuts can still run while it is hidden and do not automatically show it; if you hide it during area selection, it remains hidden after capture.

The app reports shortcuts that could not be registered, for example because another running app already uses them. Close or reconfigure the other app and restart Interview Pocket. If both hide shortcuts are unavailable, the toolbar's minus button minimizes the window and the taskbar button remains available to restore it.

Click-through starts enabled when the app launches. Press **Ctrl+Shift+X** to interact with the window, and press it again to enable click-through. While enabled, clicks pass through the entire Interview Pocket window, including its buttons. When click-through is disabled, you can also enable it using the cursor icon on the toolbar or **Click-through** in Settings. If the shortcut cannot be registered, click-through remains disabled so the window stays accessible.

Open **Voice** and start recording, or press Ctrl+M. Microphone and system audio are captured separately and sent as short audio segments to DeepSeek's speech-to-text service using the configured key. Transcripts therefore appear after each segment, not word by word. Use the source controls to mute or enable each available source. The transcript labels microphone audio as the candidate and system audio as the interviewer; system audio can include other sounds. Use Ctrl+G for an answer or Ctrl+J for a code solution, and enable Auto answer if desired. The five most recent transcript messages are sent for an answer. Voice transcripts stay in memory until cleared or the app closes. Audio transcription and answers use your DeepSeek account and may incur charges.

Completed answers and screenshots are saved locally without encryption in JSON files under Electron's user-data directory in `solution-records`. The answer panel's **Open records folder** button opens that directory in Windows File Explorer; File Explorer may be visible to screen-sharing participants. Continuing a question updates the same record. If saving fails, the answer remains visible and **Retry saving** saves it without calling DeepSeek again; **Discard unsaved record** lets you proceed without saving it. Keep these files private and remove them when you no longer need them.

The app uses DeepSeek's `deepseek-flash` vision model and Chat Completions API, with thinking mode disabled for faster answer suggestions. If DeepSeek reports a filtering, output-limit, or service error, the app shows the reason when it is available.
