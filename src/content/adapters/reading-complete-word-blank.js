(() => {
  const root = globalThis.TOEFLMistakeBank;
  const { normalizeForId, normalizeText, snapshotElement } = root.core;
  const adapterId = "reading_complete_word_blank";

  const TAGS = {
    unanswered: { name: "未作答", description: "该空没有填写答案。" },
    word_completion_error: {
      name: "单词补全错误",
      description: "该空填写的字母与参考答案不同。"
    }
  };

  function parseNumberedAnswers(html) {
    const text = root.resultJson.htmlToText(html, { preserveLines: true });
    const values = new Map();
    for (const line of text.split("\n")) {
      const match = line.match(/^\s*(\d+)\.\s*(.*?)\s*$/);
      if (!match) continue;
      const value = /^\(?\s*(空|未作答|unanswered|not answered)\s*\)?$/i.test(match[2])
        ? ""
        : normalizeText(match[2]);
      values.set(Number(match[1]), value);
    }
    return values;
  }

  function buildCompletedPassage(passageHtml, correctAnswers) {
    const documentNode = new DOMParser().parseFromString(
      `<body>${passageHtml || ""}</body>`,
      "text/html"
    );
    [...documentNode.querySelectorAll(".fill-blank-visual")].forEach((blank, index) => {
      blank.replaceWith(documentNode.createTextNode(`[${correctAnswers.get(index + 1) || "____"}]`));
    });
    return normalizeText(documentNode.body.textContent);
  }

  function makeExcerpt(completedPassage, blankIndex) {
    const markers = [...completedPassage.matchAll(/\[[^\]]*]/g)];
    const selected = markers[blankIndex - 1];
    const marker = selected?.[0] || "";
    const markerAt = selected?.index ?? -1;
    if (markerAt < 0) return `第 ${blankIndex} 空`;
    const sentenceStart = Math.max(
      completedPassage.lastIndexOf(".", markerAt - 1),
      completedPassage.lastIndexOf("?", markerAt - 1),
      completedPassage.lastIndexOf("!", markerAt - 1)
    );
    const endings = [".", "?", "!"]
      .map((punctuation) => completedPassage.indexOf(punctuation, markerAt + marker.length))
      .filter((position) => position >= 0);
    const sentenceEnd = endings.length ? Math.min(...endings) + 1 : completedPassage.length;
    return normalizeText(completedPassage.slice(sentenceStart + 1, sentenceEnd));
  }

  function extract(card) {
    const data = root.resultJson.parseCardData(card);
    const correctAnswers = parseNumberedAnswers(data.correct);
    const userAnswers = parseNumberedAnswers(data.user_ans);
    if (correctAnswers.size === 0) throw new Error("完形填空缺少分空参考答案");

    const completedPassage = buildCompletedPassage(data.passage, correctAnswers);
    const context = {
      subject: "reading",
      context_type: "reading_complete_words_passage",
      content: completedPassage,
      content_html: data.passage || "",
      raw_text: root.resultJson.htmlToText(data.passage),
      raw_html_snapshot: data.passage || ""
    };
    const snapshot = snapshotElement(card);
    const rawText = normalizeText(snapshot.innerText || snapshot.textContent);
    const rawHtml = snapshot.outerHTML;

    return [...correctAnswers.entries()].map(([blankIndex, correctAnswer]) => {
      const userAnswer = userAnswers.get(blankIndex) || "";
      const excerpt = makeExcerpt(completedPassage, blankIndex);
      return {
        unit_key: `${adapterId}:${data.qid}:${blankIndex}`,
        selection_label: `第 ${blankIndex} 空 · ${userAnswer || "未作答"} → ${correctAnswer}`,
        context,
        question: {
          subject: "reading",
          question_type: "reading_complete_word_blank",
          prompt: `第 ${blankIndex} 空：${excerpt}`,
          correct_answer: correctAnswer,
          blank_index: blankIndex,
          context_excerpt: excerpt,
          options: [],
          source_item_id: String(data.qid)
        },
        attempt: {
          user_answer: userAnswer,
          is_correct:
            Boolean(userAnswer) &&
            normalizeForId(userAnswer) === normalizeForId(correctAnswer),
          ...root.resultJson.analysisForBlank(card, blankIndex)
        },
        raw_text: rawText,
        raw_html_snapshot: rawHtml
      };
    });
  }

  function analyze(_question, attempt) {
    const tagId = attempt.user_answer ? "word_completion_error" : "unanswered";
    return [{ tag_id: tagId, ...TAGS[tagId] }];
  }

  root.core.registerAdapter({
    id: adapterId,
    version: 1,
    cardSelectors: [".result-card"],
    detect(card) {
      return ["CompleteTheWords", "FillInLetters"].includes(root.resultJson.dataType(card));
    },
    extract,
    analyze
  });

  root.readingCompleteWordBlank = {
    TAGS,
    buildCompletedPassage,
    extract,
    makeExcerpt,
    parseNumberedAnswers
  };
})();
