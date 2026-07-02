(() => {
  const root = globalThis.TOEFLMistakeBank;
  const adapterId = "reading_academic_passage";

  root.core.registerAdapter({
    id: adapterId,
    version: 1,
    cardSelectors: [".result-card"],
    detect(card) {
      return root.resultJson.dataType(card) === "AcademicPassage";
    },
    extract(card) {
      return root.resultJson.extractChoice(
        card,
        adapterId,
        "reading_academic_passage",
        "reading_academic_passage"
      );
    },
    analyze: root.resultJson.analyzeChoice
  });
})();
