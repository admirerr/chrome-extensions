// Runs in the page context (injected by content.js) so it can reach the
// page's own Monaco instance. LeetCode does not always expose window.monaco,
// so content.js also has a DOM fallback that reads the editor's .view-line
// nodes directly.
window.addEventListener('message', (event) => {
  if (event.source !== window) return;
  if (event.data.type === 'REQUEST_LEET_CODE') {
    let code = '';
    try {
      if (window.monaco && window.monaco.editor.getModels().length > 0) {
        code = window.monaco.editor.getModels()[0].getValue();
      }
    } catch (e) {
      console.error('LeetCode Copilot: failed to extract code from Monaco:', e);
    }
    window.postMessage({ type: 'RECEIVE_LEET_CODE', code }, '*');
  }
});
