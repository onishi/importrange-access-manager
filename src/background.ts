// Phase 0: clicking the toolbar button opens the PoC page for the active tab.
chrome.action.onClicked.addListener((tab) => {
  const url = chrome.runtime.getURL(`poc/poc.html?url=${encodeURIComponent(tab.url ?? '')}`);
  void chrome.tabs.create({ url, index: (tab.index ?? 0) + 1 });
});
