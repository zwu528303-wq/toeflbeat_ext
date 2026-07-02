(() => {
  const root = (globalThis.TOEFLMistakeBank ||= {});
  const adapters = [];

  function normalizeText(value) {
    return String(value ?? "")
      .replace(/\u00a0/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function normalizeForId(value) {
    return normalizeText(value).normalize("NFKC").toLocaleLowerCase("en-US");
  }

  async function sha256(value) {
    const bytes = new TextEncoder().encode(value);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(digest)]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
  }

  async function makeQuestionId(question) {
    let parts;
    if (question.context_id && Number.isInteger(question.blank_index)) {
      parts = [
        question.question_type,
        question.context_id,
        String(question.blank_index),
        question.correct_answer
      ];
    } else if (question.context_id) {
      parts = [
        question.question_type,
        question.context_id,
        question.prompt,
        question.correct_answer
      ];
    } else {
      // Preserve the v0.1 identity exactly for existing Build a Sentence records.
      parts = [question.question_type, question.prompt, question.correct_answer];
    }
    const identity = parts.map(normalizeForId).join("\n");
    return sha256(identity);
  }

  async function makeContextId(context) {
    return sha256(
      [context.subject, context.context_type, context.content].map(normalizeForId).join("\n")
    );
  }

  function makeBatchId() {
    return crypto.randomUUID?.() || `batch-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function validateExtracted(extracted) {
    if (!extracted || typeof extracted !== "object") {
      return { valid: false, reason: "Adapter 未返回解析结果" };
    }
    if (!extracted.question?.question_type) {
      return { valid: false, reason: "缺少 question_type" };
    }
    if (!normalizeText(extracted.question?.prompt)) {
      return { valid: false, reason: "缺少题干" };
    }
    if (!normalizeText(extracted.question?.correct_answer)) {
      return { valid: false, reason: "缺少正确答案" };
    }
    if (!extracted.attempt || typeof extracted.attempt.is_correct !== "boolean") {
      return { valid: false, reason: "缺少作答状态" };
    }
    return { valid: true };
  }

  function snapshotElement(element) {
    const clone = element.cloneNode(true);
    clone
      .querySelectorAll(
        ".tmb-card-selector, .tmb-unit-selector-list, #tmb-selection-toolbar, #tmb-launcher, #tmb-toast"
      )
      .forEach((node) => node.remove());
    [clone, ...clone.querySelectorAll("*")].forEach((node) => {
      for (const className of [...node.classList]) {
        if (className.startsWith("tmb-")) node.classList.remove(className);
      }
    });
    return clone;
  }

  function registerAdapter(adapter) {
    const required = ["detect", "extract", "analyze"];
    if (!adapter?.id || required.some((method) => typeof adapter[method] !== "function")) {
      throw new Error("Adapter 必须包含 id、detect(card)、extract(card)、analyze(question, attempt)");
    }
    if (adapters.some((existing) => existing.id === adapter.id)) {
      throw new Error(`Adapter 已注册：${adapter.id}`);
    }
    adapters.push(adapter);
  }

  function getCandidates() {
    const selectors = new Set(
      adapters.flatMap((adapter) => adapter.cardSelectors || [])
    );
    if (selectors.size === 0) return [];
    return [...document.querySelectorAll([...selectors].join(","))];
  }

  function discoverSupportedCards() {
    return getCandidates()
      .map((card) => {
        const adapter = adapters.find((candidate) => {
          try {
            return candidate.detect(card);
          } catch (error) {
            console.warn("[TOEFL Mistake Bank] detect 失败", candidate.id, error);
            return false;
          }
        });
        return adapter ? { card, adapter } : null;
      })
      .filter(Boolean);
  }

  root.core = {
    adapters,
    discoverSupportedCards,
    getCandidates,
    makeBatchId,
    makeContextId,
    makeQuestionId,
    normalizeForId,
    normalizeText,
    registerAdapter,
    snapshotElement,
    validateExtracted
  };
})();
