import test from "node:test";
import assert from "node:assert/strict";
import { createDom, loadScripts } from "./helpers/dom.js";
import { correctCard, incorrectCard } from "./fixtures/short-answer-sentence.js";

const scripts = [
  "src/content/core.js",
  "src/content/adapters/short-answer-sentence.js"
];

test("question_id 对大小写、NBSP 和多余空白稳定", async () => {
  const dom = createDom();
  const root = await loadScripts(dom, scripts);
  const first = await root.core.makeQuestionId({
    question_type: "short_answer_sentence",
    prompt: "  WHAT\u00a0time   is it? ",
    correct_answer: "It Is Nine."
  });
  const second = await root.core.makeQuestionId({
    question_type: "SHORT_ANSWER_SENTENCE",
    prompt: "what time is it?",
    correct_answer: "it is nine."
  });
  assert.equal(first, second);

  const changed = await root.core.makeQuestionId({
    question_type: "short_answer_sentence",
    prompt: "what time is it?",
    correct_answer: "it is ten."
  });
  assert.notEqual(first, changed);
});

test("adapter 识别真实题卡并以状态 badge 为准", async () => {
  const dom = createDom(incorrectCard + correctCard);
  const root = await loadScripts(dom, scripts);
  const adapter = root.core.adapters[0];
  const cards = [...dom.window.document.querySelectorAll(".bsentence-card")];

  assert.equal(adapter.detect(cards[0]), true);
  const incorrect = adapter.extract(cards[0]);
  assert.equal(incorrect.question.question_type, "short_answer_sentence");
  assert.equal(incorrect.question.prompt, "What was the highlight of your trip?");
  assert.equal(incorrect.question.correct_answer, "The tour guides were fantastic.");
  assert.equal(incorrect.attempt.user_answer, "");
  assert.equal(incorrect.attempt.is_correct, false);
  assert.match(incorrect.raw_html_snapshot, /bsentence-card/);

  const correct = adapter.extract(cards[1]);
  assert.equal(correct.attempt.is_correct, true);
  assert.deepEqual(Array.from(adapter.analyze(correct.question, correct.attempt)), []);
});

test("无 badge 时使用规范化答案比较，缺失答案会验证失败", async () => {
  const fallbackCard = `
    <div class="bsentence-card">
      <div class="bsentence-q">Prompt</div>
      <div class="bsentence-box"><div class="bsentence-box-lbl">你的答案</div><div class="bsentence-box-val"> Same Answer </div></div>
      <div class="bsentence-box"><div class="bsentence-box-lbl">参考答案</div><div class="bsentence-box-val">same answer</div></div>
    </div>`;
  const missingAnswerCard = `
    <div class="bsentence-card">
      <div class="bsentence-q">Prompt</div>
      <div class="bsentence-box"><div class="bsentence-box-lbl">你的答案</div><div class="bsentence-box-val">Answer</div></div>
    </div>`;
  const dom = createDom(fallbackCard + missingAnswerCard);
  const root = await loadScripts(dom, scripts);
  const adapter = root.core.adapters[0];
  const cards = [...dom.window.document.querySelectorAll(".bsentence-card")];

  assert.equal(adapter.extract(cards[0]).attempt.is_correct, true);
  assert.equal(root.core.validateExtracted(adapter.extract(cards[1])).valid, false);
});

test("analyzer 覆盖首版全部错误标签", async () => {
  const dom = createDom();
  const root = await loadScripts(dom, scripts);
  const analyze = root.shortAnswerSentence.analyze;
  const tags = (actual, expected) =>
    Array.from(
      analyze(
        { correct_answer: expected },
        { user_answer: actual, is_correct: false }
      ),
      (tag) => tag.tag_id
    );

  assert.deepEqual(tags("", "Hello."), ["unanswered"]);
  assert.deepEqual(tags("hello.", "Hello."), ["capitalization"]);
  assert.deepEqual(tags("Hello", "Hello."), ["punctuation"]);
  assert.ok(tags("I go school.", "I go to school.").includes("missing_word"));
  assert.ok(tags("I really go home.", "I go home.").includes("extra_word"));
  assert.deepEqual(tags("I home go.", "I go home."), ["word_order"]);
  assert.ok(tags("I went home.", "I go home.").includes("spelling_or_word_choice"));
});
