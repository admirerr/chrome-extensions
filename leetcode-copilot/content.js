// LeetCode Copilot — content script.
// Same flow as TUF Copilot: an "Analyze" tab on the problem page extracts the
// title, description and your code, builds a strict feedback prompt, copies
// it, saves it for chatgpt.js, and opens ChatGPT in a new tab.

const STORAGE_KEY = 'pendingLeetPrompt';
const CHATGPT_URL = 'https://chatgpt.com/';

// 1. Inject script to access Monaco Editor (page context)
const script = document.createElement('script');
script.src = chrome.runtime.getURL('inject.js');
script.onload = function () { this.remove(); };
(document.head || document.documentElement).appendChild(script);

// ---------------------------------------------------------------------------
// Small toast for status / errors on the LeetCode page (no alert() popups)
// ---------------------------------------------------------------------------
function showToast(message, ms = 3500) {
  let toast = document.getElementById('lc-copilot-toast');
  if (toast) toast.remove();
  toast = document.createElement('div');
  toast.id = 'lc-copilot-toast';
  Object.assign(toast.style, {
    position: 'fixed',
    bottom: '24px',
    left: '50%',
    transform: 'translateX(-50%)',
    backgroundColor: 'rgba(20, 20, 23, 0.92)',
    color: '#e5e7eb',
    border: '1px solid #374151',
    padding: '10px 18px',
    borderRadius: '10px',
    zIndex: '999999',
    fontSize: '13px',
    fontWeight: '500',
    fontFamily: 'system-ui, -apple-system, sans-serif',
    boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
  });
  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), ms);
}

// ---------------------------------------------------------------------------
// 2. Create the Analyze button (green pill on the right edge, hard to miss)
// ---------------------------------------------------------------------------
// The button used to wait for `main h1` before appearing. That was the bug:
// on LeetCode the title renders after the content script runs (React SPA),
// so the button often never showed up. The button now appears as soon as
// the page loads - the title/description/code are read at CLICK time, with
// fallbacks, so the button does not need the DOM to be ready.
function isProblemPage() {
  // Lenient: any /problems/<slug> URL. The content script only runs on
  // leetcode.com/problems/* anyway; this just excludes the problem list page.
  return /\/problems\/[^/]+/.test(window.location.pathname);
}

function createButton() {
  if (!isProblemPage()) return;
  if (!document.body) return;
  // If an old-version button is on the page (from the previous build, which
  // used the same id), remove it so it cannot block the new one.
  const existing = document.getElementById('lc-copilot-btn');
  if (existing) {
    if (existing.dataset.version === '2') return; // new button already here
    existing.remove();
  }

  const btn = document.createElement('button');
  btn.id = 'lc-copilot-btn';
  btn.type = 'button';
  btn.dataset.version = '2';
  btn.title = 'Analyze with ChatGPT (Alt+Shift+A)';

  // Solid white sparkle icon + "Analyze" text, horizontal. Bright green so
  // it stands out against LeetCode's dark theme.
  btn.innerHTML = `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style="flex-shrink: 0;">
      <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"></path>
    </svg>
    <span style="white-space: nowrap;">Analyze</span>
  `;

  // Fixed size and nowrap so LeetCode's own CSS can never squeeze the button
  // down to a sliver. The layout properties use !important so no page
  // stylesheet can override them.
  const set = (prop, value, important) => {
    if (important) btn.style.setProperty(prop, value, 'important');
    else btn.style.setProperty(prop, value);
  };
  set('position', 'fixed', true);
  set('display', 'flex', true);
  set('z-index', '999999', true);
  set('top', '50%', true);
  set('right', '0px', true);
  set('transform', 'translateY(-50%)', true);
  Object.assign(btn.style, {
    alignItems: 'center',
    gap: '8px',
    minWidth: '150px',
    height: '48px',
    padding: '12px 16px 12px 14px',
    boxSizing: 'border-box',
    whiteSpace: 'nowrap',
    overflow: 'visible',
    backgroundColor: '#10a37f',
    color: '#ffffff',
    border: 'none',
    borderRadius: '12px 0 0 12px',
    cursor: 'pointer',
    fontWeight: '700',
    fontSize: '14px',
    fontFamily: 'system-ui, -apple-system, sans-serif',
    boxShadow: '-4px 4px 16px rgba(0,0,0,0.45)',
    transition: 'background-color 0.2s ease, padding-right 0.2s ease',
  });

  btn.onmouseover = () => {
    btn.style.backgroundColor = '#0d8a6b';
    btn.style.paddingRight = '22px';
  };
  btn.onmouseout = () => {
    btn.style.backgroundColor = '#10a37f';
    btn.style.paddingRight = '16px';
  };

  btn.addEventListener('click', handleAnalyzeClick);
  document.body.appendChild(btn);
}

// ---------------------------------------------------------------------------
// 3. Extraction helpers (each has fallbacks; LeetCode's DOM changes often)
// ---------------------------------------------------------------------------
function cleanTitle(text) {
  return (text || '').replace(/^\s*\d+\.\s*/, '').trim();
}

function getTitle() {
  const h1 = document.querySelector('main h1');
  if (h1 && h1.innerText.trim()) return cleanTitle(h1.innerText);
  const anyH1 = document.querySelector('h1');
  if (anyH1 && anyH1.innerText.trim()) return cleanTitle(anyH1.innerText);
  if (document.title) return cleanTitle(document.title.replace(/\s*-\s*LeetCode\s*$/i, ''));
  const slug = window.location.pathname.split('/')[2] || '';
  return slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') || 'Unknown Problem';
}

// LeetCode embeds the full question payload in the __NEXT_DATA__ script tag.
// It is the most reliable source for description / difficulty / starter code.
function getNextData() {
  try {
    const el = document.getElementById('__NEXT_DATA__');
    if (!el) return null;
    return JSON.parse(el.textContent);
  } catch (e) {
    return null;
  }
}

function findQuestionData(data) {
  if (!data) return null;
  // Walk the JSON looking for an object with a "content" string (the question HTML).
  const stack = [data];
  while (stack.length) {
    const node = stack.pop();
    if (node && typeof node === 'object') {
      if (typeof node.content === 'string' && node.content.includes('<p')) return node;
      for (const key of Object.keys(node)) stack.push(node[key]);
    }
  }
  return null;
}

function htmlToText(html) {
  const div = document.createElement('div');
  div.innerHTML = html;
  return (div.innerText || div.textContent || '').trim();
}

function getDescription() {
  const el = document.querySelector('div[data-track-load="description_content"]');
  if (el && el.innerText.trim()) return el.innerText.trim();
  const q = findQuestionData(getNextData());
  if (q && q.content) {
    const text = htmlToText(q.content);
    if (text) return text;
  }
  return 'Description not found';
}

function getDifficulty() {
  const levels = ['Easy', 'Medium', 'Hard'];
  // The badge sits right under the h1. Search main in document order and take
  // the first element whose whole text is exactly a difficulty level.
  const h1 = document.querySelector('main h1');
  const scope = h1 ? h1.closest('div') || document.querySelector('main') : document.querySelector('main');
  if (scope) {
    const els = scope.querySelectorAll('div, span');
    for (const el of els) {
      const t = (el.textContent || '').trim();
      if (levels.includes(t) && el.children.length === 0) return t;
    }
  }
  const q = findQuestionData(getNextData());
  if (q && q.difficulty) return q.difficulty;
  return 'Unknown';
}

function getTopics() {
  // Topic tags link to /tag/<name>/ (e.g. /tag/array/).
  const links = Array.from(document.querySelectorAll('a[href^="/tag/"]'));
  const topics = [...new Set(links.map((a) => a.textContent.trim()).filter(Boolean))];
  return topics.slice(0, 5);
}

const LANGUAGES = [
  'C++', 'C', 'Java', 'Python', 'Python3', 'JavaScript', 'TypeScript',
  'Go', 'Rust', 'C#', 'Kotlin', 'Swift', 'Ruby', 'PHP', 'Scala', 'R',
  'Dart', 'Elixir', 'Erlang',
];

function getLanguageFromButton() {
  const editor = document.querySelector('.monaco-editor');
  const buttons = Array.from(document.querySelectorAll('button'));
  let best = null;
  let bestScore = -1;
  for (const b of buttons) {
    const text = (b.textContent || '').trim();
    if (!LANGUAGES.includes(text)) continue;
    let score = 0;
    if (editor) {
      let node = b;
      for (let i = 0; i < 8 && node; i++) {
        if (node.contains && node.contains(editor)) { score += 2; break; }
        node = node.parentElement;
      }
    }
    if (b.getBoundingClientRect().left > window.innerWidth / 2) score += 1;
    if (score > bestScore) { bestScore = score; best = text; }
  }
  return best;
}

function guessLanguageFromCode(code) {
  if (/^\s*def\s+\w+\s*\(/m.test(code)) return 'Python3';
  if (/#include\s*</.test(code)) return 'C++';
  if (/public\s+(class|static)\b/.test(code)) return 'Java';
  if (/^\s*func\s+\w+\s*\(/m.test(code)) return 'Go';
  if (/fn\s+main\s*\(/.test(code)) return 'Rust';
  if (/using\s+System;/.test(code)) return 'C#';
  if (/console\.log|=>/.test(code)) return 'JavaScript';
  return null;
}

async function getLanguage(code) {
  const fromButton = getLanguageFromButton();
  if (fromButton) {
    try { await chrome.storage.local.set({ leetLastLanguage: fromButton }); } catch (e) { /* ignore */ }
    return fromButton;
  }
  if (code) {
    const guessed = guessLanguageFromCode(code);
    if (guessed) return guessed;
  }
  try {
    const stored = await chrome.storage.local.get(['leetLastLanguage']);
    if (stored.leetLastLanguage) return stored.leetLastLanguage;
  } catch (e) { /* ignore */ }
  return 'C++';
}

function fenceFor(language) {
  const map = {
    'C++': 'cpp', 'C': 'c', 'Java': 'java', 'Python': 'python',
    'Python3': 'python', 'JavaScript': 'javascript', 'TypeScript': 'typescript',
    'Go': 'go', 'Rust': 'rust', 'C#': 'csharp', 'Kotlin': 'kotlin',
    'Swift': 'swift', 'Ruby': 'ruby', 'PHP': 'php', 'Scala': 'scala',
  };
  return map[language] || 'txt';
}

// Ask the injected page script for Monaco's model value.
function requestMonacoCode(timeoutMs = 300) {
  return new Promise((resolve) => {
    const listener = (event) => {
      if (event.source !== window) return;
      if (event.data.type === 'RECEIVE_LEET_CODE') {
        window.removeEventListener('message', listener);
        clearTimeout(timer);
        resolve(event.data.code || '');
      }
    };
    window.addEventListener('message', listener);
    const timer = setTimeout(() => {
      window.removeEventListener('message', listener);
      resolve('');
    }, timeoutMs);
    window.postMessage({ type: 'REQUEST_LEET_CODE' }, '*');
  });
}

function getCodeFromDom() {
  // The editor exposes a textbox whose value is the code (accessibility tree).
  const textareas = Array.from(document.querySelectorAll('.monaco-editor textarea'));
  for (const ta of textareas) {
    if (ta.value && ta.value.trim()) return ta.value;
  }
  const labelled = document.querySelector('textarea[aria-label*="Code editor" i]');
  if (labelled && labelled.value && labelled.value.trim()) return labelled.value;
  // Monaco renders each visible line as a .view-line node.
  const lines = Array.from(document.querySelectorAll('.monaco-editor .view-lines .view-line'));
  if (lines.length) {
    const code = lines.map((l) => l.textContent).join('\n');
    if (code.trim()) return code;
  }
  return '';
}

async function getCode() {
  const monacoCode = await requestMonacoCode();
  if (monacoCode && monacoCode.trim()) return monacoCode;
  return getCodeFromDom();
}

function normalizeWs(s) {
  return (s || '').replace(/\s+/g, ' ').trim();
}

// If the editor still holds the untouched starter template, treat it as "no
// solution yet" so ChatGPT guides instead of reviewing an empty function.
function isStarterCode(code, language) {
  if (!code || !code.trim()) return true;
  const q = findQuestionData(getNextData());
  const snippets = q && Array.isArray(q.codeSnippets) ? q.codeSnippets : null;
  if (!snippets) return false;
  const slugMap = {
    'C++': 'cpp', 'C': 'c', 'Java': 'java', 'Python': 'python',
    'Python3': 'python3', 'JavaScript': 'javascript', 'TypeScript': 'typescript',
    'Go': 'golang', 'Rust': 'rust', 'C#': 'csharp', 'Kotlin': 'kotlin',
    'Swift': 'swift', 'Ruby': 'ruby', 'PHP': 'php', 'Scala': 'scala',
  };
  const slug = slugMap[language];
  const snip = snippets.find((s) => s.langSlug === slug) || snippets[0];
  if (!snip || !snip.code) return false;
  return normalizeWs(code) === normalizeWs(snip.code);
}

// ---------------------------------------------------------------------------
// 4. Prompt building — same strict template as TUF Copilot, plus context
// ---------------------------------------------------------------------------
function buildFeedbackPrompt({ title, difficulty, topics, description, language, code }) {
  const fence = fenceFor(language);
  const topicsLine = topics.length ? topics.join(', ') : 'Not listed';
  return `Act as a strict, expert competitive programming coach. Your response MUST be extremely brief, direct, and contain zero fluff. Do NOT output any conversational text, greetings, or conclusions outside of this exact template. 
Keep sentences short. I am primarily interested in whether my code is optimal, its flaws, and the absolute best way to solve it.

--- EXACT FORMAT TEMPLATE TO FOLLOW ---
**Verdict**: [Optimal / Not Optimal / Buggy]. [1 brief sentence explaining why].

**Complexity**:
- Your Code: Time [O(...)], Space [O(...)]
- Optimal Code: Time [O(...)], Space [O(...)]

**Flaws & Bottlenecks in Your Code**:
- [Flaw 1 - max 15 words]
- [Flaw 2 - max 15 words]
- [Flaw 3 - max 15 words (if any)]

**The Optimal Approach**:
[2-3 concise sentences describing the absolute best algorithm or data structure to use for the most optimal solution]

**How to Overcome / Fix**:
- [Actionable step 1 to fix or rewrite the code]
- [Actionable step 2]
---------------------------------------

### Problem Title:
${title}

### Difficulty:
${difficulty}

### Topics:
${topicsLine}

### Problem Description:
${description}

### My Code (${language}):
\`\`\`${fence}
${code}
\`\`\`
`;
}

function buildHintPrompt({ title, difficulty, topics, description }) {
  const topicsLine = topics.length ? topics.join(', ') : 'Not listed';
  return `Act as a strict, expert competitive programming coach. Your response MUST be extremely brief, direct, and contain zero fluff. Do NOT output any conversational text, greetings, or conclusions outside of this exact template.
Do NOT give me the full solution code. Guide me to it.

--- EXACT FORMAT TEMPLATE TO FOLLOW ---
**Key Insight**: [1 sentence - the one observation that unlocks the problem].

**Approach**:
[2-3 concise sentences describing the best algorithm or data structure, step by step].

**Complexity**:
- Optimal: Time [O(...)], Space [O(...)]

**Edge Cases to Watch**:
- [Edge case 1 - max 15 words]
- [Edge case 2 - max 15 words]
---------------------------------------

### Problem Title:
${title}

### Difficulty:
${difficulty}

### Topics:
${topicsLine}

### Problem Description:
${description}

### My Code:
(I have not written a solution yet.)
`;
}

// ---------------------------------------------------------------------------
// 5. Handle click
// ---------------------------------------------------------------------------
async function handleAnalyzeClick() {
  const btn = document.getElementById('lc-copilot-btn');
  const originalHTML = btn ? btn.innerHTML : '';
  if (btn) btn.innerHTML = '<span>Analyzing...</span>';

  try {
    if (!chrome || !chrome.storage || !chrome.storage.local) {
      throw new Error('Extension connection lost. Please REFRESH this webpage (Press F5).');
    }

    const title = getTitle();
    const description = getDescription();
    const difficulty = getDifficulty();
    const topics = getTopics();
    const code = await getCode();
    const language = await getLanguage(code);
    const hasSolution = code && code.trim() && !isStarterCode(code, language);

    const prompt = hasSolution
      ? buildFeedbackPrompt({ title, difficulty, topics, description, language, code })
      : buildHintPrompt({ title, difficulty, topics, description });

    // Copy to clipboard FIRST, while the LeetCode tab is still focused
    try {
      await navigator.clipboard.writeText(prompt);
    } catch (clipboardErr) {
      console.warn('LeetCode Copilot: clipboard copy failed, but proceeding anyway:', clipboardErr);
    }

    // Save to storage and open ChatGPT LAST
    chrome.storage.local.set({ [STORAGE_KEY]: prompt }, () => {
      if (chrome.runtime.lastError) {
        throw new Error('Storage error: ' + chrome.runtime.lastError.message);
      }
      showToast(hasSolution ? 'Opening ChatGPT for feedback...' : 'Opening ChatGPT for a hint...');
      window.open(CHATGPT_URL, '_blank');
    });
  } catch (err) {
    console.error('LeetCode Copilot Error:', err);
    showToast('Error: ' + err.message, 6000);
  } finally {
    if (btn) btn.innerHTML = originalHTML;
  }
}

// Inject now (document_idle, so body exists) and keep polling as a backup
// in case something removes the button.
createButton();
setInterval(createButton, 1500);

// Keyboard shortcut: Alt+Shift+A (works even if the button was removed)
window.addEventListener('keydown', (e) => {
  if (e.altKey && e.shiftKey && (e.key === 'a' || e.key === 'A')) {
    if (!isProblemPage()) return;
    e.preventDefault();
    handleAnalyzeClick();
  }
});
