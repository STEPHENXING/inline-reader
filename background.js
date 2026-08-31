// [Issue 3 Fix] Two context menu items:
// 1. "朗读选中内容" → readSelection (read ONLY selected text)
// 2. "从选中位置开始往下读" → startFromSelection (read from selection to page end)
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "inline-tts-read-selection",
    title: "🔊 朗读选中内容",
    contexts: ["selection"]
  });
  chrome.contextMenus.create({
    id: "inline-tts-read-from-selection",
    title: "🔊 从选中位置开始往下读",
    contexts: ["selection", "page"]
  });
});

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
