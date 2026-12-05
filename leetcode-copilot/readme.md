# leetcode-copilot

A Chrome extension that acts as an AI sidekick for solving Data Structures and
Algorithms problems on LeetCode. Click **Analyze** on any problem page and it
sends the question plus your code to ChatGPT, which gives you feedback. If you
have not written any code yet, it asks ChatGPT for a hint and an approach
instead of a review.

Built on the same flow as [tuf-copilot](../tuf-copilot): a content script on
the problem page, a small injected script that reads the Monaco editor, and a
ChatGPT script that auto-pastes the prompt and hits send.

## How it works

1. Open any LeetCode problem (for example `leetcode.com/problems/two-sum/`).
   A green **Analyze** pill with a sparkle icon appears on the right edge of
   the page, vertically centered. It shows as soon as the page loads.
2. Click it (or press `Alt+Shift+A`). The extension extracts:
   - the problem title, difficulty and topic tags,
   - the full problem statement (examples and constraints included),
   - your code from the editor, and the language you are coding in.
3. It builds a strict feedback prompt, copies it to your clipboard, and opens
   ChatGPT in a new tab. The ChatGPT script pastes the prompt and sends it,
   then shows a toast confirming the analysis was requested.

## Feedback prompt

When you have a solution, ChatGPT is asked to answer in a fixed template:
verdict (Optimal / Not Optimal / Buggy), time and space complexity for your
code vs the optimal code, flaws and bottlenecks, the optimal approach, and
concrete steps to fix your code. No fluff, no greetings.

When the editor is empty (or still holds the untouched starter template),
ChatGPT is asked for the key insight, the approach, the optimal complexity
and the edge cases to watch, without giving you the full solution code.

## Code extraction

Three methods, tried in order:

1. The page's own Monaco instance (`window.monaco`), read through the
   injected `inject.js` script.
2. The editor's textbox value (LeetCode exposes the code as a textbox
   labelled "Code editor").
3. The rendered editor lines (`.view-lines .view-line`).

If all three come back empty, the extension falls back to the hint prompt.
Note: the rendered-lines method only sees the lines currently visible in the
editor, so very long solutions are best read through method 1 or 2.

## Language detection

The language is read from the editor header button (C++, Python3, Java and
so on). If that cannot be found, it is guessed from the code, then taken from
the last language used. The code fence in the prompt matches the detected
language, so ChatGPT reviews the right language.

## Files

- `manifest.json` — Manifest V3. Runs on `leetcode.com/problems/*` and
  `chatgpt.com/*`. Permissions: `storage` (passes the prompt to the ChatGPT
  tab) and `clipboardWrite` (copies the prompt as a fallback).
- `content.js` — the Analyze tab, extraction, prompt building and click
  handling on LeetCode pages.
- `inject.js` — runs in the page context so it can reach `window.monaco`.
- `chatgpt.js` — runs on ChatGPT: picks up the saved prompt, pastes it into
  the composer and sends it. Shows a toast for success, and tells you to
  press `Ctrl+V` if the ChatGPT UI has changed, or to log in first if you are
  logged out.

## Install (developer mode)

1. Clone this repo and open `chrome://extensions/`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and select the `leetcode-copilot` folder.

## Testing

The `../test/` folder has an end-to-end test that runs the extension in
headless Chromium against mock LeetCode and ChatGPT pages. It covers five
cases: Monaco extraction, editor-textbox extraction, rendered-lines
extraction, the empty-editor hint branch, and the untouched-starter-template
hint branch. Run it with `node run-test.mjs` from `../test/`.

## Known limits

- LeetCode's DOM changes from time to time. Every extractor has a fallback,
  and the description also falls back to the question data embedded in the
  page, but a big LeetCode redesign can still break it.
- ChatGPT must be logged in. If you are logged out, the extension tells you
  to log in and paste with `Ctrl+V` (the prompt is already on your clipboard).
- The extension does not submit anything on LeetCode and never sends your
  code anywhere except to the ChatGPT tab you opened.
