import test from "node:test";
import assert from "node:assert/strict";
import { createDom, loadScripts } from "./helpers/dom.js";
import {
  academicCard,
  completeWordsCard,
  dailyLifeCard,
  resultCard
} from "./fixtures/reading-result-cards.js";

const scripts = [
  "src/content/core.js",
  "src/content/adapters/result-json-shared.js",
  "src/content/adapters/reading-complete-word-blank.js",
  "src/content/adapters/reading-daily-life.js",
  "src/content/adapters/reading-academic-passage.js"
];

test("日常与学术阅读使用结构化 JSON 提取上下文、选项和答案", async () => {
  const dom = createDom(dailyLifeCard + academicCard);
  const root = await loadScripts(dom, scripts);
  const cards = [...dom.window.document.querySelectorAll(".result-card")];
  const daily = root.core.adapters.find((adapter) => adapter.id === "reading_daily_life");
  const academic = root.core.adapters.find(
    (adapter) => adapter.id === "reading_academic_passage"
  );

  assert.equal(daily.detect(cards[0]), true);
  const dailyItem = daily.extract(cards[0]);
  assert.equal(dailyItem.question.prompt, "How should readers renew books?");
  assert.equal(dailyItem.question.options.length, 4);
  assert.equal(dailyItem.context.content, "Use the library app to renew books.");
  assert.equal(dailyItem.attempt.is_correct, false);
  assert.deepEqual(
    Array.from(daily.analyze(dailyItem.question, dailyItem.attempt), (tag) => tag.tag_id),
    ["wrong_choice"]
  );

  const academicItem = academic.extract(cards[1]);
  assert.equal(academicItem.attempt.is_correct, true);
  assert.equal(academicItem.context.context_type, "reading_academic_passage");
});

test("完形结果卡拆成单空并只映射对应空的已展开分析", async () => {
  const dom = createDom(completeWordsCard);
  dom.window.fetch = () => {
    throw new Error("adapter must not call fetch");
  };
  const root = await loadScripts(dom, scripts);
  const card = dom.window.document.querySelector(".result-card");
  const adapter = root.core.adapters.find(
    (candidate) => candidate.id === "reading_complete_word_blank"
  );
  const items = adapter.extract(card);

  assert.equal(items.length, 3);
  assert.equal(items[0].attempt.is_correct, true);
  assert.equal(items[1].attempt.user_answer, "lished");
  assert.equal(items[1].question.correct_answer, "lishes");
  assert.equal(items[1].question.blank_index, 2);
  assert.match(items[1].question.context_excerpt, /estab\[lishes]/);
  assert.match(items[1].attempt.analysis_text, /主语是单数/);
  assert.equal(items[2].attempt.user_answer, "");
  assert.equal(items[2].attempt.analysis_text, "");
  assert.match(items[2].attempt.analysis_raw_text, /错因分析/);
  assert.match(items[0].context.content, /ca\[t] estab\[lishes] route\[s]/);
});

test("完形 question_id 按 context、空序号和答案区分", async () => {
  const dom = createDom(completeWordsCard);
  const root = await loadScripts(dom, scripts);
  const adapter = root.core.adapters.find(
    (candidate) => candidate.id === "reading_complete_word_blank"
  );
  const items = adapter.extract(dom.window.document.querySelector(".result-card"));
  const contextId = await root.core.makeContextId(items[0].context);
  const question1 = { ...items[0].question, context_id: contextId };
  const question2 = { ...items[1].question, context_id: contextId };
  const firstId = await root.core.makeQuestionId(question1);
  assert.notEqual(firstId, await root.core.makeQuestionId(question2));
  assert.equal(firstId, await root.core.makeQuestionId({ ...question1 }));
});

test("损坏或未知 JSON 不会被阅读 adapter 接受", async () => {
  const unknown = resultCard({
    qid: "unknown-1",
    subject: "reading",
    item_type: "FutureReadingType",
    passage: "<p>Text</p>",
    question: "Question",
    options: "A.One; B.Two",
    user_ans: "A. One",
    correct: "B. Two"
  });
  const dom = createDom(
    `${unknown}<div class="result-card"><script type="application/json" id="ai-data-bad">{bad</script></div>`
  );
  const root = await loadScripts(dom, scripts);
  const cards = [...dom.window.document.querySelectorAll(".result-card")];
  assert.equal(root.core.adapters.some((adapter) => adapter.detect(cards[0])), false);
  assert.equal(root.core.adapters.some((adapter) => adapter.detect(cards[1])), false);
});
