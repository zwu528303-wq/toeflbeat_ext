(() => {
  const root = (globalThis.TOEFLMistakeBank ||= {});
  const MODES = Object.freeze({
    MISTAKE: "mistake",
    MANUAL: "manual",
    COLLECT_ALL: "collect_all"
  });

  function isValidMode(mode) {
    return Object.values(MODES).includes(mode);
  }

  function applyPolicy(records, mode, selectedUnitKeys = new Set()) {
    if (!isValidMode(mode)) throw new Error(`未知收集模式：${mode}`);

    if (mode === MODES.MISTAKE) {
      const selected = records.filter((record) => !record.extracted.attempt.is_correct);
      return {
        selected,
        skippedCorrect: records.length - selected.length,
        skippedUnselected: 0
      };
    }

    if (mode === MODES.MANUAL) {
      const selected = records.filter((record) => selectedUnitKeys.has(record.unit_key));
      return {
        selected,
        skippedCorrect: 0,
        skippedUnselected: records.length - selected.length
      };
    }

    return { selected: [...records], skippedCorrect: 0, skippedUnselected: 0 };
  }

  root.collectionPolicy = { MODES, applyPolicy, isValidMode };
})();
