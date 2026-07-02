(() => {
  const root = globalThis.TOEFLMistakeBank;
  const adapterId = "reading_daily_life";

  root.core.registerAdapter({
    id: adapterId,
    version: 1,
    cardSelectors: [".result-card"],
    detect(card) {
      return root.resultJson.dataType(card) === "DailyLife";
    },
    extract(card) {
      return root.resultJson.extractChoice(
        card,
        adapterId,
        "reading_daily_life",
        "reading_daily_life_passage"
      );
    },
    analyze: root.resultJson.analyzeChoice
  });
})();
