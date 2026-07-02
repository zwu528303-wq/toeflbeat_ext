import test from "node:test";
import assert from "node:assert/strict";
import { createDom, loadScripts } from "./helpers/dom.js";

const data = {
  contexts: [],
  questions: [
    {
      question_id: "q1",
      question_type: "short_answer_sentence",
      prompt: "=SUM(1,1)",
      correct_answer: "Correct one",
      first_seen_at: "2026-07-01T00:00:00.000Z",
      last_seen_at: "2026-07-02T00:00:00.000Z"
    },
    {
      question_id: "q2",
      question_type: "short_answer_sentence",
      prompt: "Second prompt",
      correct_answer: "Correct two",
      first_seen_at: "2026-05-01T00:00:00.000Z",
      last_seen_at: "2026-05-01T00:00:00.000Z"
    }
  ],
  attempts: [
    {
      attempt_id: 1,
      question_id: "q1",
      user_answer: "Wrong",
      is_correct: false,
      error_tags: ["word_order"],
      collection_reason: "mistake",
      collected_at: "2026-07-02T00:00:00.000Z"
    },
    {
      attempt_id: 2,
      question_id: "q2",
      user_answer: "Correct two",
      is_correct: true,
      error_tags: [],
      collection_reason: "manual",
      collected_at: "2026-05-01T00:00:00.000Z"
    }
  ],
  tags: [{ tag_id: "word_order", name: "语序" }]
};

test("Dashboard 统计口径和组合筛选正确", async () => {
  const dom = createDom();
  const root = await loadScripts(dom, ["src/dashboard/dashboard-core.js"]);
  const stats = root.dashboardCore.computeStats(data, new Date("2026-07-03T00:00:00.000Z"));
  assert.equal(stats.totalQuestions, 2);
  assert.equal(stats.mistakeQuestions, 1);
  assert.equal(stats.manualQuestions, 1);
  assert.equal(stats.recentQuestions, 1);
  assert.equal(stats.byTag[0].questionCount, 1);
  assert.equal(stats.byTag[0].occurrences, 1);

  assert.deepEqual(
    root.dashboardCore.filterQuestions(data, { reason: "manual" }).map((q) => q.question_id),
    ["q2"]
  );
  assert.deepEqual(
    root.dashboardCore
      .filterQuestions(data, { tag: "word_order", correctness: "incorrect" })
      .map((q) => q.question_id),
    ["q1"]
  );
});

test("JSON 带 schema version，CSV 带 BOM 并防公式注入", async () => {
  const dom = createDom();
  const root = await loadScripts(dom, ["src/dashboard/dashboard-core.js"]);
  const exported = JSON.parse(root.dashboardCore.buildJson(data));
  assert.equal(exported.schema_version, 3);
  assert.equal(exported.questions.length, 2);

  const csv = root.dashboardCore.buildCsv(data);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.match(csv, /"'=SUM\(1,1\)"/);
});
