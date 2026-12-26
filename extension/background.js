chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === "nextSeq") {
    chrome.storage.local.get({ bspotSeq: 0 }, ({ bspotSeq }) => {
      const seq = Number(bspotSeq) + 1;
      chrome.storage.local.set({ bspotSeq: seq }, () => sendResponse({ seq }));
    });
    return true;
  }
});
