import { getAllData, saveScan } from "./db.js";

chrome.runtime.onInstalled.addListener(() => {
  console.info("[TOEFL Mistake Bank] 已安装");
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "SAVE_SCAN") {
    saveScan(message.payload)
      .then(sendResponse)
      .catch((error) => {
        console.error("[TOEFL Mistake Bank] 保存失败", error);
        sendResponse({ ok: false, code: "SAVE_FAILED", message: error.message || "保存失败" });
      });
    return true;
  }

  if (message?.type === "GET_ALL_DATA") {
    getAllData()
      .then((data) => sendResponse({ ok: true, data }))
      .catch((error) =>
        sendResponse({ ok: false, code: "READ_FAILED", message: error.message || "读取失败" })
      );
    return true;
  }

  if (message?.type === "OPEN_DASHBOARD") {
    chrome.runtime.openOptionsPage();
    sendResponse({ ok: true });
    return true;
  }

  return false;
});
