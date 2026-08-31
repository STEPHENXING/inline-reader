(function () {
  let isPlaying = false;
  let isPaused = false;
  let sentenceList = [];
  let currentIndex = 0;
  let activeHighlightSpan = null;
  let floatingBar = null;
  let currentAudio = null;
  
  // Prefetch Cache: Map<sentenceIndex, { promise: Promise<string>, url: string|null }>
  const audioCache = new Map();
  const PREFETCH_AHEAD = 2;

  // Config
  let engineType = 'stepfun';
  let speechRate = 1.0;
  let voiceName = '';
  let stepfunKey = '';
  let stepfunVoice = 'livelybreezy-female';
  let openaiKey = '';
  let openaiBaseUrl = 'https://api.openai.com/v1';
  let openaiVoice = 'cove';

  const STEPFUN_VOICE_MAP = {
    'linjiajiejie': 'livelybreezy-female',
    'yuanye': 'calmcomposed-male',
    'haofeng': 'magneticbaritone-male',
    'boyuan': 'clearbright-male',
    'yiting': 'elegantgentle-female',
    'yunjian': 'calmcomposed-male',
    'meiying': 'vibrantcheerful-female'
  };

  function getValidStepfunVoice(voice) {
    if (STEPFUN_VOICE_MAP[voice]) return STEPFUN_VOICE_MAP[voice];
    if (voice && voice.includes('-')) return voice;
    return 'livelybreezy-female';
  }

  function loadSettings(cb) {
    chrome.storage.sync.get([
      'engineType', 'speechRate', 'voiceName', 
      'stepfunKey', 'stepfunVoice',
      'openaiKey', 'openaiBaseUrl', 'openaiVoice'
    ], (items) => {
      if (items.engineType) engineType = items.engineType;
      if (items.speechRate) speechRate = parseFloat(items.speechRate);
      if (items.voiceName) voiceName = items.voiceName;
      if (items.stepfunKey) stepfunKey = items.stepfunKey;
      if (items.stepfunVoice) stepfunVoice = getValidStepfunVoice(items.stepfunVoice);
      if (items.openaiKey) openaiKey = items.openaiKey;
      if (items.openaiBaseUrl) openaiBaseUrl = items.openaiBaseUrl.replace(/\/+$/, '');
      if (items.openaiVoice) openaiVoice = items.openaiVoice;
      if (cb) cb();
    });
  }

  loadSettings();

  // Shared sentence regex (used in extractSentences and readSelection).
  // Using a RegExp literal to avoid string-escaping pitfalls with \n \r.
  function makeSentenceRegex() {
    return /([^。！？；.!?\n\r]+[。！？；.!?\n\r]?)/g;
  }

  function getContentRoot() {
    const candidates = document.querySelectorAll('article, main, .article, .post-content, .entry-content, .content');
    return candidates.length > 0 ? candidates[0] : document.body;
  }

  // [Issue 1 Fix] Returns { text, rawMatch, container } instead of Range objects.
  // container is the parentElement of the text node — a stable DOM reference
  // that survives highlight/clearHighlight cycles.
  function extractSentences() {
    const rootNode = getContentRoot();
    const walker = document.createTreeWalker(
      rootNode,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode: (node) => {
          const parent = node.parentElement;
          if (!parent) return NodeFilter.FILTER_REJECT;
          const tag = parent.tagName.toLowerCase();
          if (['script', 'style', 'noscript', 'textarea', 'input', 'button', 'code'].includes(tag)) {
            return NodeFilter.FILTER_REJECT;
          }
          if (parent.closest('#inline-tts-floating-bar')) return NodeFilter.FILTER_REJECT;
          if (parent.closest('.inline-tts-highlight-span')) return NodeFilter.FILTER_REJECT;
          if (!node.textContent || !node.textContent.trim()) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        }
      }
    );

    const items = [];
    let textNode;

    while ((textNode = walker.nextNode())) {
      const text = textNode.textContent;
      const container = textNode.parentElement;
      const regex = makeSentenceRegex();
      let match;
      while ((match = regex.exec(text)) !== null) {
        const sentenceText = match[0].trim();
        if (sentenceText.length < 2) continue;

        items.push({
          text: sentenceText,
          rawMatch: match[0],
          container: container
        });
      }
    }
    return items;
  }

  // [Issue 1 Fix] Rewritten to use container-based DOM proximity instead of
  // stale startNode references.
  function findSentenceIndexFromSelection() {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
      return -1;
    }

    const selRange = selection.getRangeAt(0);
    const selNode = selRange.startContainer;
    const selectedText = selection.toString().trim();

    // Strategy 1: DOM proximity + text overlap
    for (let i = 0; i < sentenceList.length; i++) {
      const item = sentenceList[i];
      if (item.container.contains(selNode) ||
          (selNode.contains && selNode.contains(item.container))) {
        if (selectedText.length > 0) {
          if (item.text.includes(selectedText.slice(0, 15)) ||
              selectedText.includes(item.text.slice(0, 15))) {
            return i;
          }
        }
        return i;
      }
    }

    // Strategy 2: pure text match
    if (selectedText.length > 0) {
      const prefix = selectedText.slice(0, 15);
      for (let i = 0; i < sentenceList.length; i++) {
        if (sentenceList[i].text.includes(prefix)) {
          return i;
        }
      }
    }

    return -1;
  }

  function clearHighlight() {
    if (activeHighlightSpan && activeHighlightSpan.parentNode) {
      const parent = activeHighlightSpan.parentNode;
      while (activeHighlightSpan.firstChild) {
        parent.insertBefore(activeHighlightSpan.firstChild, activeHighlightSpan);
      }
      parent.removeChild(activeHighlightSpan);
      parent.normalize();
    }
    activeHighlightSpan = null;
  }

  // [Issue 1 Fix] Re-locates text in the DOM each time via a TreeWalker search,
  // then wraps with surroundContents instead of the destructive extractContents.
  // After clearHighlight()+normalize() the text node is restored, so the next
  // search always finds a clean, merged text node.
  function highlightSentence(item) {
    clearHighlight();
    if (!item || !item.text) return;

    try {
      const container = item.container;
      if (!container || !document.body.contains(container)) return;

      // Walk text nodes within container to re-locate the sentence
      const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
      let textNode;
      let foundRange = null;

      while ((textNode = walker.nextNode())) {
        const idx = textNode.textContent.indexOf(item.rawMatch);
        if (idx !== -1) {
          foundRange = document.createRange();
          foundRange.setStart(textNode, idx);
          foundRange.setEnd(textNode, idx + item.rawMatch.length);
          break;
        }
      }

      // Fallback: search in the broader content root
      if (!foundRange) {
        const rootWalker = document.createTreeWalker(getContentRoot(), NodeFilter.SHOW_TEXT, null);
        while ((textNode = rootWalker.nextNode())) {
          const idx = textNode.textContent.indexOf(item.rawMatch);
          if (idx !== -1) {
            foundRange = document.createRange();
            foundRange.setStart(textNode, idx);
            foundRange.setEnd(textNode, idx + item.rawMatch.length);
            break;
          }
        }
      }

      if (!foundRange) return;

      const span = document.createElement('span');
      span.className = 'inline-tts-highlight-span';
      foundRange.surroundContents(span);
      activeHighlightSpan = span;

      span.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
        inline: 'nearest'
      });
    } catch (e) {
      console.warn("Highlight error:", e);
    }
  }

  function clearAudioCache() {
    for (const [idx, cached] of audioCache.entries()) {
      if (cached.url) {
        URL.revokeObjectURL(cached.url);
      }
    }
    audioCache.clear();
  }

  function fetchSentenceAudio(index) {
    if (index >= sentenceList.length || index < 0) {
      return Promise.reject("Out of bounds");
    }

    if (audioCache.has(index)) {
      return audioCache.get(index).promise;
    }

    const item = sentenceList[index];
    const fetchPromise = (async () => {
      let blob;
      if (engineType === 'stepfun') {
        if (!stepfunKey) throw new Error("缺少 StepFun API Key，请在插件弹出菜单中设置 Key");
        const key = stepfunKey;
        console.log('[TTS] StepFun请求:', { voice: stepfunVoice, textLen: item.text.length, hasKey: !!key });
        const resp = await fetch('https://api.stepfun.com/step_plan/v1/audio/speech', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${key}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: 'stepaudio-2.5-tts',
            input: item.text,
            voice: getValidStepfunVoice(stepfunVoice),
            response_format: 'mp3',
            speed: speechRate
          })
        });

        if (!resp.ok) {
          const errText = await resp.text();
          console.error('[TTS] StepFun错误:', resp.status, errText);
          throw new Error(`StepFun TTS Error ${resp.status}: ${errText}`);
        }
        console.log('[TTS] StepFun成功, 音频大小:', (await resp.clone().blob()).size, 'bytes');
        blob = await resp.blob();
      } else if (engineType === 'openai') {
        if (!openaiKey) throw new Error("缺少 OpenAI API Key");
        const resp = await fetch(`${openaiBaseUrl}/audio/speech`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${openaiKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: 'tts-1',
            input: item.text,
            voice: openaiVoice || 'cove',
            speed: speechRate
          })
        });

        if (!resp.ok) {
          throw new Error(`OpenAI TTS Error ${resp.status}: ${await resp.text()}`);
        }
        blob = await resp.blob();
      } else {
        throw new Error("WebSpeech engine handled separately");
      }

      const url = URL.createObjectURL(blob);
      const entry = audioCache.get(index);
      if (entry) entry.url = url;
      return url;
    })();

    audioCache.set(index, { promise: fetchPromise, url: null });
    return fetchPromise;
  }

  function triggerPrefetch(fromIndex) {
    if (engineType === 'webSpeech') return;
    for (let i = 1; i <= PREFETCH_AHEAD; i++) {
      const targetIndex = fromIndex + i;
      if (targetIndex < sentenceList.length && !audioCache.has(targetIndex)) {
        fetchSentenceAudio(targetIndex).catch(err => {
          console.warn(`Prefetch failed for index ${targetIndex}:`, err);
        });
      }
    }
  }

  function startReading(fromSelection = false) {
    loadSettings(() => {
      clearAudioCache();
      sentenceList = extractSentences();
      console.log('[TTS] 提取到句子数:', sentenceList.length, sentenceList.length > 0 ? '首句:' + sentenceList[0].text.slice(0, 30) : '');
      if (sentenceList.length === 0) {
        alert("未找到可朗读的文本内容");
        return;
      }

      if (fromSelection) {
        const selIdx = findSentenceIndexFromSelection();
        if (selIdx >= 0) {
          currentIndex = selIdx;
        } else {
          alert("未检测到有效划词选中位置，将从开头开始朗读");
          currentIndex = 0;
        }
      } else {
        currentIndex = 0;
      }

      isPlaying = true;
      isPaused = false;
      showFloatingBar();
      playNextSentence();
    });
  }

  // [New Feature] Read ONLY the selected text, then stop.
  function readSelection() {
    loadSettings(() => {
      clearAudioCache();

      const selection = window.getSelection();
      if (!selection || selection.isCollapsed) {
        alert("请先选中要朗读的文本");
        return;
      }

      const selectedText = selection.toString().trim();
      if (!selectedText) {
        alert("选中内容为空");
        return;
      }

      // Use the selection's common ancestor as the container for highlighting
      const selRange = selection.getRangeAt(0);
      const ancestor = selRange.commonAncestorContainer;
      const container = ancestor.nodeType === Node.TEXT_NODE
        ? ancestor.parentElement
        : ancestor;

      // Split selected text into sentences
      sentenceList = [];
      const regex = makeSentenceRegex();
      let match;
      while ((match = regex.exec(selectedText)) !== null) {
        const sentenceText = match[0].trim();
        if (sentenceText.length < 2) continue;
        sentenceList.push({
          text: sentenceText,
          rawMatch: match[0],
          container: container
        });
      }

      if (sentenceList.length === 0) {
        alert("选中内容中未找到可朗读的句子");
        return;
      }

      currentIndex = 0;
      isPlaying = true;
      isPaused = false;
      showFloatingBar();
      playNextSentence();
    });
  }

  async function playNextSentence() {
    if (!isPlaying) return;

    if (currentIndex >= sentenceList.length) {
      stopReading();
      return;
    }

    const item = sentenceList[currentIndex];
    highlightSentence(item);
    updateBarStatus(`${currentIndex + 1} / ${sentenceList.length}`);

    if (currentAudio) {
      currentAudio.pause();
      currentAudio = null;
    }
    window.speechSynthesis.cancel();

    triggerPrefetch(currentIndex);

    if (engineType === 'webSpeech') {
      playWebSpeechTts(item.text);
    } else {
      try {
        const isPreloaded = audioCache.has(currentIndex) && audioCache.get(currentIndex).url;
        if (!isPreloaded) {
          updateBarStatus(`缓冲中 ${currentIndex + 1} / ${sentenceList.length}...`);
        }

        const audioUrl = await fetchSentenceAudio(currentIndex);
        if (!isPlaying || isPaused) return;

        currentAudio = new Audio(audioUrl);
        currentAudio.onended = () => {
          if (audioCache.has(currentIndex - 2)) {
            const old = audioCache.get(currentIndex - 2);
            if (old.url) URL.revokeObjectURL(old.url);
            audioCache.delete(currentIndex - 2);
          }
          currentAudio = null;
          if (isPlaying && !isPaused) {
            currentIndex++;
            playNextSentence();
          }
        };

        currentAudio.onerror = (e) => {
          console.error("Audio playback error:", e);
          if (isPlaying && !isPaused) {
            currentIndex++;
            playNextSentence();
          }
        };

        currentAudio.play();
        updateBarStatus(`${currentIndex + 1} / ${sentenceList.length}`);
      } catch (err) {
        console.error('[TTS] 获取音频失败:', err.message || err);
        if (isPlaying && !isPaused) {
          currentIndex++;
          playNextSentence();
        }
      }
    }
  }

  function playWebSpeechTts(text) {
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = speechRate;
    
    if (voiceName) {
      const voices = window.speechSynthesis.getVoices();
      const v = voices.find(x => x.name === voiceName);
      if (v) utter.voice = v;
    }

    utter.onend = () => {
      if (isPlaying && !isPaused) {
        currentIndex++;
        playNextSentence();
      }
    };

    utter.onerror = (err) => {
      console.error("WebSpeech error:", err);
      if (isPlaying && !isPaused) {
        currentIndex++;
        playNextSentence();
      }
    };

    window.speechSynthesis.speak(utter);
  }

  // [Issue 2 Fix] Added 1-second timeout after resume() to detect Chrome's
  // silent-failure bug (resume stops working after ~15s pause).
  // If speaking hasn't resumed, cancel and re-speak the current sentence.
  function togglePause() {
    if (!isPlaying) {
      startReading();
      return;
    }

    if (engineType === 'stepfun' || engineType === 'openai') {
      if (currentAudio) {
        if (currentAudio.paused) {
          currentAudio.play();
          isPaused = false;
          updatePauseButton(false);
        } else {
          currentAudio.pause();
          isPaused = true;
          updatePauseButton(true);
        }
      }
    } else {
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
        isPaused = false;
        updatePauseButton(false);
        // Chrome bug workaround: resume() silently fails after ~15s pause
        setTimeout(() => {
          if (isPlaying && !isPaused &&
              !window.speechSynthesis.speaking && !window.speechSynthesis.pending) {
            window.speechSynthesis.cancel();
            playNextSentence();
          }
        }, 1000);
      } else if (window.speechSynthesis.speaking) {
        window.speechSynthesis.pause();
        isPaused = true;
        updatePauseButton(true);
      }
    }
  }

  function stopReading() {
    isPlaying = false;
    isPaused = false;
    if (currentAudio) {
      currentAudio.pause();
      currentAudio = null;
    }
    window.speechSynthesis.cancel();
    clearAudioCache();
    clearHighlight();
    removeFloatingBar();
  }

  function prevSentence() {
    if (currentIndex > 0) {
      currentIndex--;
      playNextSentence();
    }
  }

  function nextSentence() {
    if (currentIndex < sentenceList.length - 1) {
      currentIndex++;
      playNextSentence();
    }
  }

  function showFloatingBar() {
    if (floatingBar) return;

    floatingBar = document.createElement('div');
    floatingBar.id = 'inline-tts-floating-bar';
    floatingBar.innerHTML = `
      <button id="tts-prev-btn" title="上一句">⏮</button>
      <button id="tts-play-btn" title="暂停/继续">⏸</button>
      <button id="tts-next-btn" title="下一句">⏭</button>
      <span class="tts-status" id="tts-status-text">准备朗读...</span>
      <input type="range" id="tts-rate-range" min="0.5" max="2.0" step="0.25" value="${speechRate}" title="语速: ${speechRate}x">
      <button id="tts-stop-btn" title="停止并关闭" style="background: rgba(239,68,68,0.25); color: #f87171;">✕</button>
    `;

    document.body.appendChild(floatingBar);

    document.getElementById('tts-prev-btn').onclick = prevSentence;
    document.getElementById('tts-play-btn').onclick = togglePause;
    document.getElementById('tts-next-btn').onclick = nextSentence;
    document.getElementById('tts-stop-btn').onclick = stopReading;
    
    const rateInput = document.getElementById('tts-rate-range');
    rateInput.oninput = (e) => {
      speechRate = parseFloat(e.target.value);
      e.target.title = `语速: ${speechRate}x`;
      chrome.storage.sync.set({ speechRate });
      clearAudioCache();
      if (isPlaying && !isPaused) playNextSentence();
    };
  }

  function updatePauseButton(isPaused) {
    const playBtn = document.getElementById('tts-play-btn');
    if (playBtn) playBtn.textContent = isPaused ? '▶' : '⏸';
  }

  function updateBarStatus(text) {
    const statusText = document.getElementById('tts-status-text');
    if (statusText) statusText.textContent = text;
  }

  function removeFloatingBar() {
    if (floatingBar && floatingBar.parentNode) {
      floatingBar.parentNode.removeChild(floatingBar);
    }
    floatingBar = null;
  }

  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    console.log('[TTS] 收到消息:', request.action);
    if (request.action === 'start') {
      startReading(false);
      sendResponse({ status: 'ok' });
    } else if (request.action === 'startFromSelection') {
      startReading(true);
      sendResponse({ status: 'ok' });
    } else if (request.action === 'readSelection') {
      readSelection();
      sendResponse({ status: 'ok' });
    } else if (request.action === 'toggle') {
      if (!isPlaying) startReading(false);
      else togglePause();
      sendResponse({ status: 'ok' });
    } else if (request.action === 'stop') {
      stopReading();
      sendResponse({ status: 'ok' });
    }
  });
})();
