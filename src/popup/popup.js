const modeButtons = [...document.querySelectorAll("[data-mode]")];
const dashboardButton = document.querySelector("#dashboard");
const status = document.querySelector("#status");

function setStatus(message, tone = "default") {
  status.textContent = message;
  status.dataset.tone = tone;
}

function formatResult(result) {
  if (result.state === "selecting") {
    return `已在页面开启选择，共识别 ${result.supported} 道题。`;
  }
  return `保存 ${result.insertedAttempts || 0} 次作答，新增 ${result.insertedQuestions || 0} 道题。`;
}

function setBusy(busy) {
  for (const button of modeButtons) button.disabled = busy;
}

for (const button of modeButtons) {
  button.addEventListener("click", async () => {
    setBusy(true);
    setStatus("正在连接当前结果页…");
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (
        !tab?.id ||
        !/^https:\/\/tf\.51beat\.cn\/results\/(reading|writing)\//.test(tab.url || "")
      ) {
        throw new Error("请先打开 tf.51beat.cn 的阅读或写作结果页。");
      }
      const result = await chrome.tabs.sendMessage(tab.id, {
        type: "COLLECT_PAGE",
        mode: button.dataset.mode
      });
      if (!result?.ok) throw new Error(result?.message || "收集失败");
      setStatus(formatResult(result), "success");
      if (result.state === "selecting") setTimeout(() => window.close(), 450);
    } catch (error) {
      const hint = /Receiving end does not exist/i.test(error.message)
        ? "扩展刚安装或更新，请刷新结果页后再试。"
        : error.message;
      setStatus(hint, "error");
    } finally {
      setBusy(false);
    }
  });
}

dashboardButton.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});
