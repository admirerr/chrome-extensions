// Runs on chatgpt.com. Picks up a prompt saved by the LeetCode page,
// pastes it into the ChatGPT composer and sends it.
window.addEventListener('load', () => {
  // Check if there is a pending prompt waiting in storage
  chrome.storage.local.get(['pendingLeetPrompt'], (result) => {
    if (!result.pendingLeetPrompt) return;

    const promptText = result.pendingLeetPrompt;

    // Clear it from storage so it doesn't paste again if you refresh the page
    chrome.storage.local.remove('pendingLeetPrompt');

    // --- Toast notification ---
    const toast = document.createElement('div');
    Object.assign(toast.style, {
      position: 'fixed',
      top: '24px',
      left: '50%',
      transform: 'translateX(-50%)',
      backgroundColor: 'rgba(15, 15, 20, 0.4)',
      color: '#ffffff',
      border: '1px solid rgba(255, 255, 255, 0.18)',
      padding: '12px 24px',
      borderRadius: '16px',
      zIndex: '999999',
      fontSize: '14px',
      fontWeight: '500',
      fontFamily: 'system-ui, -apple-system, sans-serif',
      boxShadow: '0 8px 32px rgba(0, 0, 0, 0.4)',
      backdropFilter: 'blur(16px) saturate(180%)',
      WebkitBackdropFilter: 'blur(16px) saturate(180%)',
      transition: 'all 0.4s cubic-bezier(0.4, 0, 0.2, 1)',
      textAlign: 'center',
      display: 'flex',
      alignItems: 'center',
      gap: '10px',
    });
    toast.innerHTML = '✨ <span style="letter-spacing: 0.3px;">LeetCode Copilot: Auto-pasting...</span>';
    document.body.appendChild(toast);

    const dismissToast = (ms) => {
      setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translate(-50%, -10px)';
      }, ms);
      setTimeout(() => toast.remove(), ms + 500);
    };

    const setToast = (html, bg, border, shadow) => {
      toast.innerHTML = html;
      toast.style.backgroundColor = bg;
      toast.style.borderColor = border;
      toast.style.boxShadow = shadow;
    };

    // If ChatGPT is showing a login wall, pasting is pointless. Say so early.
    const loginButton = document.querySelector(
      'button[data-testid="login-button"], a[href*="/auth/login"]'
    );
    if (loginButton) {
      setToast(
        '🔑 <span>Please log in to ChatGPT first, then press Ctrl+V to paste.</span>',
        'rgba(234, 179, 8, 0.35)',
        'rgba(234, 179, 8, 0.5)',
        '0 8px 32px rgba(234, 179, 8, 0.25)'
      );
      dismissToast(6000);
      return;
    }

    let attempts = 0;
    const checkInterval = setInterval(() => {
      attempts++;

      const chatInput =
        document.querySelector('div[contenteditable="true"].ProseMirror') ||
        document.querySelector('div[contenteditable="true"]') ||
        document.querySelector('textarea#prompt-textarea');

      if (chatInput) {
        clearInterval(checkInterval);
        chatInput.focus();

        if (chatInput.tagName.toLowerCase() === 'div') {
          document.execCommand('insertText', false, promptText);
        } else {
          const nativeSetter = Object.getOwnPropertyDescriptor(
            window.HTMLTextAreaElement.prototype,
            'value'
          ).set;
          nativeSetter.call(chatInput, promptText);
          chatInput.dispatchEvent(new Event('input', { bubbles: true }));
        }

        let clickAttempts = 0;
        const clickInterval = setInterval(() => {
          clickAttempts++;
          const sendButton =
            document.querySelector('button[data-testid="send-button"]') ||
            document.querySelector('button[aria-label="Send prompt"]');

          // If button is active, click it!
          if (sendButton && !sendButton.hasAttribute('disabled')) {
            clearInterval(clickInterval);
            setTimeout(() => {
              sendButton.click();

              // SUCCESS STATE
              setToast(
                '✅ <span>Analysis requested!</span>',
                'rgba(16, 163, 127, 0.35)',
                'rgba(16, 163, 127, 0.5)',
                '0 8px 32px rgba(16, 163, 127, 0.25)'
              );
              dismissToast(2000);
            }, 100);
          }
          // Wait up to 7 seconds for UI to load
          else if (clickAttempts > 35) {
            clearInterval(clickInterval);

            chatInput.dispatchEvent(
              new KeyboardEvent('keydown', {
                bubbles: true,
                cancelable: true,
                key: 'Enter',
                code: 'Enter',
                keyCode: 13,
              })
            );

            // WARNING STATE
            setToast(
              '⏳ <span>Taking longer than usual. Press Enter to send.</span>',
              'rgba(234, 179, 8, 0.35)',
              'rgba(234, 179, 8, 0.5)',
              '0 8px 32px rgba(234, 179, 8, 0.25)'
            );
            dismissToast(4000);
          }
        }, 200);
      }

      // FALLBACK MECHANISM
      if (attempts > 20) {
        clearInterval(checkInterval);

        // ERROR STATE
        setToast(
          '⚠️ <span>ChatGPT UI updated! Please press Ctrl+V to paste.</span>',
          'rgba(239, 68, 68, 0.35)',
          'rgba(239, 68, 68, 0.5)',
          '0 8px 32px rgba(239, 68, 68, 0.25)'
        );
        dismissToast(6000);
      }
    }, 500);
  });
});
