(() => {
  const root = globalThis.TOEFLMistakeBank;
  if (!root?.core) throw new Error("TOEFL Mistake Bank core 未加载");

  const { normalizeText, normalizeForId, snapshotElement } = root.core;

  const TAGS = {
    unanswered: { name: "未作答", description: "本次作答为空。" },
    capitalization: { name: "大小写", description: "答案仅在大小写方面存在差异。" },
    punctuation: { name: "标点", description: "答案仅在标点方面存在差异。" },
    word_order: { name: "语序", description: "使用了相近词汇，但顺序与参考答案不同。" },
    missing_word: { name: "漏词", description: "作答缺少参考答案中的一个或多个词。" },
    extra_word: { name: "多词", description: "作答包含参考答案之外的词。" },
    spelling_or_word_choice: { name: "拼写/用词", description: "词形、拼写或用词与参考答案不同。" }
  };

  function stripPunctuation(value) {
    return normalizeForId(value).replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim();
  }

  function tokens(value) {
    const normalized = stripPunctuation(value);
    return normalized ? normalized.split(" ") : [];
  }

  function frequency(values) {
    return values.reduce((map, value) => {
      map.set(value, (map.get(value) || 0) + 1);
      return map;
    }, new Map());
  }

  function multisetDifference(left, right) {
    const result = [];
    const remaining = frequency(right);
    for (const value of left) {
      const count = remaining.get(value) || 0;
      if (count > 0) remaining.set(value, count - 1);
      else result.push(value);
    }
    return result;
  }

  function findAnswerBoxes(card) {
    let boxes = [...card.querySelectorAll(".bsentence-box")];
    if (boxes.length === 0) {
      boxes = [...card.querySelectorAll("[class*='answer'], [class*='ans']")].filter((box) =>
        box.querySelector("[class*='label'], [class*='lbl']")
      );
    }
    let userAnswer = "";
    let correctAnswer = "";

    for (const box of boxes) {
      const label = normalizeText(
        box.querySelector(".bsentence-box-lbl, [class*='label'], [class*='lbl']")?.textContent
      );
      const valueNode =
        box.querySelector(".bsentence-box-val, [class*='value'], [class*='val']") || box;
      const value = normalizeText(valueNode.textContent);
      if (/你的答案|your\s*answer/i.test(label)) userAnswer = value;
      if (/参考答案|正确答案|correct\s*answer|reference\s*answer/i.test(label)) {
        correctAnswer = value;
      }
    }

    return { userAnswer, correctAnswer };
  }

  function extract(card) {
    const prompt = normalizeText(
      card.querySelector(".bsentence-q, [class*='question'], [data-question]")?.textContent
    );
    const { userAnswer, correctAnswer } = findAnswerBoxes(card);
    const hasCorrectBadge = card.querySelector(".status-correct") !== null;
    const hasIncorrectBadge = card.querySelector(".status-incorrect") !== null;
    const isCorrect = hasCorrectBadge
      ? true
      : hasIncorrectBadge
        ? false
        : Boolean(userAnswer && correctAnswer && normalizeForId(userAnswer) === normalizeForId(correctAnswer));

    const snapshot = snapshotElement(card);
    const cardIndex = [...document.querySelectorAll(".bsentence-card")].indexOf(card) + 1;
    return {
      unit_key: `short_answer_sentence:${cardIndex}:${normalizeForId(prompt)}`,
      selection_label: prompt,
      question: {
        subject: "writing",
        question_type: "short_answer_sentence",
        prompt,
        correct_answer: correctAnswer
      },
      attempt: {
        user_answer: /^\(?\s*(未作答|not answered|unanswered)\s*\)?$/i.test(userAnswer)
          ? ""
          : userAnswer,
        is_correct: isCorrect
      },
      raw_text: normalizeText(snapshot.innerText || snapshot.textContent),
      raw_html_snapshot: snapshot.outerHTML
    };
  }

  function analyze(question, attempt) {
    const actual = normalizeText(attempt.user_answer);
    const expected = normalizeText(question.correct_answer);
    const tagIds = [];

    if (attempt.is_correct) return [];
    if (!actual) return [{ tag_id: "unanswered", ...TAGS.unanswered }];
    if (actual === expected) return [];

    const actualLower = normalizeForId(actual);
    const expectedLower = normalizeForId(expected);
    if (actualLower === expectedLower) tagIds.push("capitalization");

    const actualPlain = stripPunctuation(actual);
    const expectedPlain = stripPunctuation(expected);
    if (actualLower !== expectedLower && actualPlain === expectedPlain) {
      tagIds.push("punctuation");
    }

    const actualTokens = tokens(actual);
    const expectedTokens = tokens(expected);
    const missing = multisetDifference(expectedTokens, actualTokens);
    const extra = multisetDifference(actualTokens, expectedTokens);

    if (
      actualPlain !== expectedPlain &&
      missing.length === 0 &&
      extra.length === 0 &&
      actualTokens.length === expectedTokens.length
    ) {
      tagIds.push("word_order");
    } else {
      if (missing.length) tagIds.push("missing_word");
      if (extra.length) tagIds.push("extra_word");
      if (missing.length && extra.length) tagIds.push("spelling_or_word_choice");
    }

    if (tagIds.length === 0) tagIds.push("spelling_or_word_choice");
    return [...new Set(tagIds)].map((tagId) => ({ tag_id: tagId, ...TAGS[tagId] }));
  }

  root.core.registerAdapter({
    id: "short_answer_sentence",
    version: 1,
    cardSelectors: [".bsentence-card"],
    detect(card) {
      return (
        card.matches?.(".bsentence-card") &&
        card.querySelector(".bsentence-q") !== null &&
        /参考答案|正确答案|correct\s*answer|reference\s*answer/i.test(card.textContent)
      );
    },
    extract,
    analyze
  });

  root.shortAnswerSentence = { analyze, extract, TAGS };
})();
