(() => {
  const root = globalThis.TOEFLMistakeBank;
  if (!root?.core) throw new Error("TOEFL Mistake Bank core 未加载");

  const { normalizeForId, normalizeText, snapshotElement } = root.core;

  const CHOICE_TAGS = {
    unanswered: { name: "未作答", description: "本次作答为空。" },
    wrong_choice: { name: "选项错误", description: "选择的选项与参考答案不同。" }
  };

  function parseCardData(card) {
    const script = card.querySelector('script[type="application/json"][id^="ai-data-"]');
    if (!script) throw new Error("结果卡缺少结构化 JSON");
    let data;
    try {
      data = JSON.parse(script.textContent);
    } catch {
      throw new Error("结果卡 JSON 无法解析");
    }
    if (!data?.item_type || !data?.qid || !data?.correct) {
      throw new Error("结果卡 JSON 字段不完整");
    }
    return data;
  }

  function dataType(card) {
    try {
      return parseCardData(card).item_type;
    } catch {
      return "";
    }
  }

  function htmlToText(html, { preserveLines = false } = {}) {
    const documentNode = new DOMParser().parseFromString(`<body>${html || ""}</body>`, "text/html");
    documentNode.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
    const text = String(documentNode.body.textContent || "").replace(/\u00a0/g, " ");
    if (preserveLines) {
      return text
        .split(/\n+/)
        .map((line) => line.replace(/\s+/g, " ").trim())
        .filter(Boolean)
        .join("\n");
    }
    return normalizeText(text);
  }

  function parseOptions(raw) {
    if (!raw) return [];
    return String(raw)
      .split(/;\s*(?=[A-H]\.)/)
      .map((part) => part.replace(/^;\s*/, "").trim())
      .map((part) => {
        const match = part.match(/^([A-H])\.\s*(.*)$/s);
        return match ? { key: match[1], text: normalizeText(match[2]) } : null;
      })
      .filter(Boolean);
  }

  function normalizeUserAnswer(value) {
    const text = htmlToText(value, { preserveLines: true });
    return /^\(?\s*(未作答|unanswered|not answered)\s*\)?$/i.test(text) ? "" : text;
  }

  function getCardCorrectness(card, userAnswer, correctAnswer) {
    if (card.querySelector(".status-correct, .q-status.status-correct")) return true;
    if (card.querySelector(".status-incorrect, .q-status.status-incorrect")) return false;
    return Boolean(
      userAnswer &&
        correctAnswer &&
        normalizeForId(userAnswer) === normalizeForId(correctAnswer)
    );
  }

  function makeContext(data, contextType) {
    const content = htmlToText(data.passage);
    if (!content) return null;
    return {
      subject: data.subject || "reading",
      context_type: contextType,
      content,
      content_html: data.passage || "",
      raw_text: content,
      raw_html_snapshot: data.passage || ""
    };
  }

  function analysisSections(card) {
    const panel = card.querySelector(".ai-explain-panel.open");
    if (!panel) return null;
    const labels = [...panel.querySelectorAll(".ai-section-label")];
    if (labels.length === 0) return null;
    const sections = {};
    for (const label of labels) {
      const key = normalizeText(label.textContent);
      const value = normalizeText(label.nextElementSibling?.textContent);
      if (/错因分析/.test(key)) sections.error = value;
      else if (/三步提分方法/.test(key)) sections.improvement = value;
      else if (/填空原文|答案定位/.test(key)) sections.location = value;
    }
    const rawText = normalizeText(panel.innerText || panel.textContent);
    if (!rawText) return null;
    return { ...sections, rawText };
  }

  function analysisForChoice(card) {
    const sections = analysisSections(card);
    if (!sections) return { analysis_text: "", analysis_raw_text: "" };
    return {
      analysis_text: [sections.error, sections.improvement].filter(Boolean).join("\n\n"),
      analysis_raw_text: sections.rawText
    };
  }

  function splitBlankSections(text) {
    const chunks = new Map();
    const source = String(text || "");
    const marker = /【?\s*第\s*(\d+)\s*空\s*】?/g;
    const matches = [...source.matchAll(marker)];
    for (let index = 0; index < matches.length; index += 1) {
      const start = matches[index].index + matches[index][0].length;
      const end = matches[index + 1]?.index ?? source.length;
      chunks.set(Number(matches[index][1]), normalizeText(source.slice(start, end)));
    }
    return chunks;
  }

  function analysisForBlank(card, blankIndex) {
    const sections = analysisSections(card);
    if (!sections) return { analysis_text: "", analysis_raw_text: "" };
    const error = splitBlankSections(sections.error).get(blankIndex);
    const improvement = splitBlankSections(sections.improvement).get(blankIndex);
    return {
      analysis_text: [
        error ? `错因分析：${error}` : "",
        improvement ? `提分方法：${improvement}` : ""
      ]
        .filter(Boolean)
        .join("\n\n"),
      analysis_raw_text: sections.rawText
    };
  }

  function extractChoice(card, adapterId, questionType, contextType) {
    const data = parseCardData(card);
    const userAnswer = normalizeUserAnswer(data.user_ans);
    const correctAnswer = htmlToText(data.correct, { preserveLines: true });
    const context = makeContext(data, contextType);
    const prompt = normalizeText(data.question || data.passage);
    const snapshot = snapshotElement(card);

    return {
      unit_key: `${adapterId}:${data.qid}`,
      selection_label: prompt,
      context,
      question: {
        subject: "reading",
        question_type: questionType,
        prompt,
        correct_answer: correctAnswer,
        options: parseOptions(data.options),
        source_item_id: String(data.qid)
      },
      attempt: {
        user_answer: userAnswer,
        is_correct: getCardCorrectness(card, userAnswer, correctAnswer),
        ...analysisForChoice(card)
      },
      raw_text: normalizeText(snapshot.innerText || snapshot.textContent),
      raw_html_snapshot: snapshot.outerHTML
    };
  }

  function analyzeChoice(_question, attempt) {
    const tagId = attempt.user_answer ? "wrong_choice" : "unanswered";
    return [{ tag_id: tagId, ...CHOICE_TAGS[tagId] }];
  }

  root.resultJson = {
    CHOICE_TAGS,
    analysisForBlank,
    analysisForChoice,
    analyzeChoice,
    dataType,
    extractChoice,
    getCardCorrectness,
    htmlToText,
    makeContext,
    normalizeUserAnswer,
    parseCardData,
    parseOptions,
    splitBlankSections
  };
})();
