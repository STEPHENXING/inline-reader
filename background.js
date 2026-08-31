function setupContextMenus() {
  chrome.contextMenus.removeAll(() => {
    // 1. "从选中位置开始往下读" (放在上方)
    chrome.contextMenus.create({
      id: "inline-tts-read-from-selection",
      title: "🔊 从选中位置开始往下读",
      contexts: ["selection", "page"]
    });
    // 2. "朗读选中内容" (放在下方)
    chrome.contextMenus.create({
      id: "inline-tts-read-selection",
      title: "🔊 朗读选中内容",
      contexts: ["selection"]
    });
  });
}

chrome.runtime.onInstalled.addListener(setupContextMenus);
chrome.runtime.onStartup.addListener(setupContextMenus);

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "inline-tts-read-selection" && tab.id) {
    chrome.tabs.sendMessage(tab.id, { action: "readSelection" });
  } else if (info.menuItemId === "inline-tts-read-from-selection" && tab.id) {
    chrome.tabs.sendMessage(tab.id, { action: "startFromSelection" });
  }
});

chrome.commands.onCommand.addListener((command) => {
  if (command === "toggle-read") {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0] && tabs[0].id) {
        chrome.tabs.sendMessage(tabs[0].id, { action: "toggle" });
      }
    });
  }
});
