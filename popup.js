document.addEventListener('DOMContentLoaded', () => {
  const btnStart = document.getElementById('btn-start');
  const btnReadSelection = document.getElementById('btn-read-selection');
  const btnStartSelection = document.getElementById('btn-start-selection');
  const btnStop = document.getElementById('btn-stop');
  const engineType = document.getElementById('engine-type');
  
  const stepfunBox = document.getElementById('stepfun-box');
  const openAiBox = document.getElementById('openai-box');
  const webSpeechBox = document.getElementById('web-speech-box');

  const stepfunVoice = document.getElementById('stepfun-voice');
  const stepfunKey = document.getElementById('stepfun-key');

  const openAiVoice = document.getElementById('openai-voice');
  const openAiKey = document.getElementById('openai-key');

  const voiceSelect = document.getElementById('voice-select');
  const speedRange = document.getElementById('speed-range');
  const speedVal = document.getElementById('speed-val');

  function updateUiState(engine) {
    stepfunBox.style.display = (engine === 'stepfun') ? 'block' : 'none';
    openAiBox.style.display = (engine === 'openai') ? 'block' : 'none';
    webSpeechBox.style.display = (engine === 'webSpeech') ? 'block' : 'none';
  }

  // Load saved config
  chrome.storage.sync.get([
    'engineType', 'speechRate', 'voiceName',
    'stepfunKey', 'stepfunVoice',
    'openaiKey', 'openaiVoice'
  ], (items) => {
    const engine = items.engineType || 'stepfun';
    engineType.value = engine;
    updateUiState(engine);

    if (items.speechRate) {
      speedRange.value = items.speechRate;
      speedVal.textContent = items.speechRate;
    }
    if (items.stepfunVoice) stepfunVoice.value = items.stepfunVoice;
    if (items.stepfunKey) stepfunKey.value = items.stepfunKey;

    if (items.openaiVoice) openAiVoice.value = items.openaiVoice;
    if (items.openaiKey) openAiKey.value = items.openaiKey;
  });

  // Load WebSpeech voices
  function loadVoices() {
    const voices = window.speechSynthesis.getVoices();
    voiceSelect.innerHTML = '';
    
    if (voices.length === 0) {
      voiceSelect.innerHTML = '<option value="">默认系统音色</option>';
      return;
    }

    voices.sort((a, b) => {
      if (a.lang.includes('zh') && !b.lang.includes('zh')) return -1;
      if (!a.lang.includes('zh') && b.lang.includes('zh')) return 1;
      return a.name.localeCompare(b.name);
    });

    chrome.storage.sync.get(['voiceName'], (items) => {
      const savedVoice = items.voiceName || '';
      voices.forEach(voice => {
        const opt = document.createElement('option');
        opt.value = voice.name;
        opt.textContent = `${voice.name} (${voice.lang})`;
        if (voice.name === savedVoice) opt.selected = true;
        voiceSelect.appendChild(opt);
      });
    });
  }

  loadVoices();
  if (window.speechSynthesis.onvoiceschanged !== undefined) {
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }

  engineType.addEventListener('change', () => {
    updateUiState(engineType.value);
    chrome.storage.sync.set({ engineType: engineType.value });
  });

  stepfunVoice.addEventListener('change', () => {
    chrome.storage.sync.set({ stepfunVoice: stepfunVoice.value });
  });

  stepfunKey.addEventListener('input', () => {
    chrome.storage.sync.set({ stepfunKey: stepfunKey.value.trim() });
  });

  voiceSelect.addEventListener('change', () => {
    chrome.storage.sync.set({ voiceName: voiceSelect.value });
  });

  openAiVoice.addEventListener('change', () => {
    chrome.storage.sync.set({ openaiVoice: openAiVoice.value });
  });

  openAiKey.addEventListener('input', () => {
    chrome.storage.sync.set({ openaiKey: openAiKey.value.trim() });
  });

  speedRange.addEventListener('input', (e) => {
    const rate = e.target.value;
    speedVal.textContent = rate;
    chrome.storage.sync.set({ speechRate: rate });
  });

  btnStart.addEventListener('click', () => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0] && tabs[0].id) {
        chrome.tabs.sendMessage(tabs[0].id, { action: 'start' });
      }
    });
  });

  btnReadSelection.addEventListener('click', () => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0] && tabs[0].id) {
        chrome.tabs.sendMessage(tabs[0].id, { action: 'readSelection' });
      }
    });
  });

  btnStartSelection.addEventListener('click', () => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0] && tabs[0].id) {
        chrome.tabs.sendMessage(tabs[0].id, { action: 'startFromSelection' });
      }
    });
  });

  btnStop.addEventListener('click', () => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0] && tabs[0].id) {
        chrome.tabs.sendMessage(tabs[0].id, { action: 'stop' });
      }
    });
  });
});
