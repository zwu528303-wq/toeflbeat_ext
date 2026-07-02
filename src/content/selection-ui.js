(() => {
  const root = (globalThis.TOEFLMistakeBank ||= {});
  let session = null;

  function updateToolbar() {
    if (!session) return;
    const count = session.selectedUnitKeys.size;
    session.countNode.textContent = `已选择 ${count} 题`;
    session.saveButton.disabled = count === 0 || session.saving;
    for (const [card, inputs] of session.cardInputs) {
      card.classList.toggle(
        "tmb-card-selected",
        inputs.some((input) => input.checked)
      );
    }
  }

  function cleanup() {
    if (!session) return;
    for (const [card] of session.cardInputs) {
      card.querySelectorAll(".tmb-card-selector, .tmb-unit-selector-list").forEach((node) =>
        node.remove()
      );
      card.classList.remove("tmb-card-selectable", "tmb-card-selected");
    }
    session.toolbar.remove();
    session = null;
  }

  function makeCheckbox(record, compact = false) {
    const label = document.createElement("label");
    label.className = compact ? "tmb-unit-selector" : "tmb-card-selector";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.dataset.unitKey = record.unit_key;
    input.setAttribute("aria-label", record.extracted.selection_label || "选择这道题");
    const text = document.createElement("span");
    text.textContent = record.extracted.selection_label || "选择";
    label.append(input, text);
    return { label, input };
  }

  function start(records, { onSave, onCancel }) {
    cleanup();
    const grouped = new Map();
    for (const record of records) {
      const list = grouped.get(record.card) || [];
      list.push(record);
      grouped.set(record.card, list);
    }

    const cardInputs = new Map();
    const selectedUnitKeys = new Set();

    for (const [card, cardRecords] of grouped) {
      card.classList.add("tmb-card-selectable");
      const inputs = [];
      if (cardRecords.length === 1) {
        const { label, input } = makeCheckbox(cardRecords[0]);
        card.prepend(label);
        inputs.push(input);
      } else {
        const list = document.createElement("div");
        list.className = "tmb-unit-selector-list";
        const title = document.createElement("strong");
        title.textContent = "按空选择";
        list.append(title);
        const grid = document.createElement("div");
        grid.className = "tmb-unit-selector-grid";
        for (const record of cardRecords) {
          const { label, input } = makeCheckbox(record, true);
          grid.append(label);
          inputs.push(input);
        }
        list.append(grid);
        card.prepend(list);
      }

      for (const input of inputs) {
        input.addEventListener("change", () => {
          if (input.checked) selectedUnitKeys.add(input.dataset.unitKey);
          else selectedUnitKeys.delete(input.dataset.unitKey);
          updateToolbar();
        });
      }
      cardInputs.set(card, inputs);
    }

    const toolbar = document.createElement("div");
    toolbar.id = "tmb-selection-toolbar";
    const countNode = document.createElement("strong");
    countNode.textContent = "已选择 0 题";
    const hint = document.createElement("span");
    hint.textContent = "勾选想收录的题目或空";
    const actions = document.createElement("div");
    actions.className = "tmb-selection-actions";
    const cancelButton = document.createElement("button");
    cancelButton.type = "button";
    cancelButton.className = "tmb-secondary-button";
    cancelButton.textContent = "取消";
    const saveButton = document.createElement("button");
    saveButton.type = "button";
    saveButton.className = "tmb-primary-button";
    saveButton.textContent = "保存所选";
    saveButton.disabled = true;
    actions.append(cancelButton, saveButton);
    toolbar.append(countNode, hint, actions);
    document.documentElement.append(toolbar);

    session = {
      cardInputs,
      selectedUnitKeys,
      toolbar,
      countNode,
      saveButton,
      saving: false
    };

    cancelButton.addEventListener("click", () => {
      cleanup();
      onCancel?.();
    });

    saveButton.addEventListener("click", async () => {
      if (!session || session.selectedUnitKeys.size === 0 || session.saving) return;
      session.saving = true;
      session.saveButton.textContent = "正在保存…";
      updateToolbar();
      try {
        const result = await onSave(new Set(session.selectedUnitKeys));
        if (result?.ok) cleanup();
        else {
          session.saving = false;
          session.saveButton.textContent = "重试保存";
          updateToolbar();
        }
      } catch {
        if (!session) return;
        session.saving = false;
        session.saveButton.textContent = "重试保存";
        updateToolbar();
      }
    });

    return { ok: true, state: "selecting", supported: records.length };
  }

  root.selectionUI = {
    cleanup,
    isActive: () => Boolean(session),
    start
  };
})();
