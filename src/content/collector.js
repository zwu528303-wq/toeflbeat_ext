(() => {
  const root = globalThis.TOEFLMistakeBank;
  const {
    discoverSupportedCards,
    makeBatchId,
    makeContextId,
    makeQuestionId,
    validateExtracted
  } = root.core;
  const { MODES, applyPolicy, isValidMode } = root.collectionPolicy;

  let busy = false;

  function showToast(message, tone = "default") {
    let toast = document.querySelector("#tmb-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "tmb-toast";
      document.documentElement.append(toast);
    }
    toast.dataset.tone = tone;
    toast.textContent = message;
    toast.classList.add("is-visible");
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => toast.classList.remove("is-visible"), 4600);
  }

  function formatResult(result) {
    if (!result.ok) return result.message || "收集失败";
    if (result.state === "selecting") return `已进入手动选择，共识别 ${result.supported} 道题。`;
    return [
      `保存 ${result.insertedAttempts || 0} 次作答`,
      `新增 ${result.insertedQuestions || 0} 道题`,
      result.skippedCorrect ? `跳过 ${result.skippedCorrect} 道正确题` : "",
      result.failed ? `${result.failed} 道解析失败` : ""
    ]
      .filter(Boolean)
      .join(" · ");
  }

  function extractRecords(discovered) {
    const records = [];
    let failed = 0;
    const seenUnitKeys = new Set();

    for (const item of discovered) {
      try {
        const output = item.adapter.extract(item.card);
        const extractedItems = Array.isArray(output) ? output : [output];
        for (const extracted of extractedItems) {
          const validation = validateExtracted(extracted);
          if (!validation.valid || !extracted.unit_key || seenUnitKeys.has(extracted.unit_key)) {
            console.warn(
              "[TOEFL Mistake Bank] 解析结果无效",
              validation.reason || "unit_key 缺失或重复",
              item.card
            );
            failed += 1;
            continue;
          }
          seenUnitKeys.add(extracted.unit_key);
          records.push({
            card: item.card,
            adapter: item.adapter,
            unit_key: extracted.unit_key,
            extracted
          });
        }
      } catch (error) {
        console.warn("[TOEFL Mistake Bank] adapter 解析失败", item.adapter.id, error, item.card);
        failed += 1;
      }
    }

    return { records, failed };
  }

  async function saveRecords(records, mode, diagnostics = {}) {
    const batchId = makeBatchId();
    const items = [];

    for (const record of records) {
      const { question, attempt, context, raw_text, raw_html_snapshot } = record.extracted;
      let savedContext = null;
      if (context) {
        const contextId = await makeContextId(context);
        savedContext = { ...context, context_id: contextId };
        question.context_id = contextId;
      }
      const questionId = await makeQuestionId(question);
      const tags = attempt.is_correct ? [] : record.adapter.analyze(question, attempt);
      items.push({
        context: savedContext,
        question: {
          ...question,
          question_id: questionId,
          raw_text,
          raw_html_snapshot
        },
        attempt: {
          ...attempt,
          question_type: question.question_type,
          error_tags: tags.map((tag) => tag.tag_id),
          collection_reason: mode,
          collection_batch_id: batchId,
          raw_text,
          raw_html_snapshot
        },
        tags
      });
    }

    if (items.length === 0) {
      return { ok: true, insertedQuestions: 0, insertedAttempts: 0, ...diagnostics };
    }

    const response = await chrome.runtime.sendMessage({
      type: "SAVE_SCAN",
      payload: {
        collection_reason: mode,
        collection_batch_id: batchId,
        source_url: location.href,
        source_title: document.title,
        items
      }
    });
    return { ...response, ...diagnostics };
  }

  async function collectImmediate(mode, selectedUnitKeys = null) {
    const discovered = discoverSupportedCards();
    if (discovered.length === 0) {
      return {
        ok: false,
        code: "NO_SUPPORTED_CARDS",
        message: "当前页面没有找到已支持的阅读或造句题卡。"
      };
    }

    const parsed = extractRecords(discovered);
    const policy = applyPolicy(parsed.records, mode, selectedUnitKeys || new Set());
    return saveRecords(policy.selected, mode, {
      supported: parsed.records.length,
      failed: parsed.failed,
      skippedCorrect: policy.skippedCorrect,
      skippedUnselected: policy.skippedUnselected
    });
  }

  function enterManualSelection() {
    const discovered = discoverSupportedCards();
    const parsed = extractRecords(discovered);
    if (parsed.records.length === 0) {
      return {
        ok: false,
        code: "NO_SUPPORTED_CARDS",
        message: "当前页面没有找到可手动选择的阅读或造句题。"
      };
    }

    closeMenu();
    return root.selectionUI.start(parsed.records, {
      onCancel() {
        showToast("已取消手动选择");
      },
      async onSave(selectedUnitKeys) {
        const result = await runCollection(MODES.MANUAL, selectedUnitKeys);
        showToast(formatResult(result), result.ok ? "success" : "error");
        return result;
      }
    });
  }

  async function runCollection(mode, selectedUnitKeys = null) {
    if (!isValidMode(mode)) {
      return { ok: false, code: "INVALID_MODE", message: "未知的收集模式。" };
    }
    if (mode === MODES.MANUAL && !selectedUnitKeys) return enterManualSelection();
    if (mode !== MODES.MANUAL && root.selectionUI.isActive()) root.selectionUI.cleanup();
    if (busy) return { ok: false, code: "BUSY", message: "正在处理上一批题目，请稍候。" };

    busy = true;
    setLauncherBusy(true);
    try {
      return await collectImmediate(mode, selectedUnitKeys);
    } catch (error) {
      console.error("[TOEFL Mistake Bank] 收集失败", error);
      return { ok: false, code: "COLLECT_FAILED", message: error.message || "收集失败" };
    } finally {
      busy = false;
      setLauncherBusy(false);
    }
  }

  function closeMenu() {
    document.querySelector("#tmb-mode-menu")?.classList.remove("is-open");
    document.querySelector("#tmb-launcher-button")?.setAttribute("aria-expanded", "false");
  }

  function setLauncherBusy(isBusy) {
    const button = document.querySelector("#tmb-launcher-button");
    if (!button) return;
    const collapsed = document.querySelector("#tmb-launcher")?.dataset.collapsed === "true";
    button.disabled = isBusy;
    button.querySelector(".tmb-launcher-label").textContent = isBusy
      ? collapsed
        ? "…"
        : "正在收集…"
      : collapsed
        ? "TM"
        : "收进题库";
  }

  function mountLauncher() {
    if (document.querySelector("#tmb-launcher")) return;
    const launcher = document.createElement("div");
    launcher.id = "tmb-launcher";
    const menu = document.createElement("div");
    menu.id = "tmb-mode-menu";
    menu.setAttribute("role", "menu");

    const modes = [
      [MODES.MISTAKE, "仅收错题", "跳过本页正确题"],
      [MODES.MANUAL, "手动选择", "按题或按空勾选"],
      [MODES.COLLECT_ALL, "收集全部", "保存本页全部支持题型"]
    ];
    for (const [mode, title, detail] of modes) {
      const option = document.createElement("button");
      option.type = "button";
      option.dataset.mode = mode;
      option.setAttribute("role", "menuitem");
      const strong = document.createElement("strong");
      strong.textContent = title;
      const small = document.createElement("small");
      small.textContent = detail;
      option.append(strong, small);
      option.addEventListener("click", async () => {
        closeMenu();
        const result = await runCollection(mode);
        showToast(formatResult(result), result.ok ? "success" : "error");
      });
      menu.append(option);
    }

    const collapse = document.createElement("button");
    collapse.type = "button";
    collapse.className = "tmb-collapse-action";
    collapse.textContent = "收起为 TM";
    menu.append(collapse);

    const button = document.createElement("button");
    button.id = "tmb-launcher-button";
    button.type = "button";
    button.setAttribute("aria-haspopup", "menu");
    button.setAttribute("aria-expanded", "false");
    const grip = document.createElement("span");
    grip.className = "tmb-drag-grip";
    grip.textContent = "⠿";
    const label = document.createElement("span");
    label.className = "tmb-launcher-label";
    label.textContent = "收进题库";
    const arrow = document.createElement("span");
    arrow.className = "tmb-chevron";
    arrow.textContent = "▴";
    button.append(grip, label, arrow);
    launcher.append(menu, button);
    document.documentElement.append(launcher);

    root.launcherState.initialize(launcher, {
      button,
      menu,
      collapseButton: collapse,
      onToggleMenu() {
        const open = menu.classList.toggle("is-open");
        button.setAttribute("aria-expanded", String(open));
      },
      onCloseMenu: closeMenu
    });

    document.addEventListener("click", (event) => {
      if (!launcher.contains(event.target)) closeMenu();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        closeMenu();
        if (root.selectionUI.isActive()) root.selectionUI.cleanup();
      }
    });
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== "COLLECT_PAGE") return false;
    Promise.resolve(runCollection(message.mode)).then((result) => {
      if (result.state !== "selecting") {
        showToast(formatResult(result), result.ok ? "success" : "error");
      }
      sendResponse(result);
    });
    return true;
  });

  root.collector = { collectImmediate, extractRecords, formatResult, runCollection };
  mountLauncher();
})();
