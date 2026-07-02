import test from "node:test";
import assert from "node:assert/strict";
import { indexedDB } from "fake-indexeddb";
import { DB_NAME, getAllData, openDatabase, saveScan } from "../src/background/db.js";

globalThis.indexedDB = indexedDB;

function deleteDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = resolve;
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("delete blocked"));
  });
}

function createLegacyDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      const questions = db.createObjectStore("questions", { keyPath: "question_id" });
      questions.createIndex("question_type", "question_type");
      questions.createIndex("first_seen_at", "first_seen_at");
      questions.createIndex("last_seen_at", "last_seen_at");
      const attempts = db.createObjectStore("attempts", {
        keyPath: "attempt_id",
        autoIncrement: true
      });
      attempts.createIndex("question_id", "question_id");
      attempts.createIndex("question_type", "question_type");
      attempts.createIndex("collected_at", "collected_at");
      attempts.createIndex("error_tags", "error_tags", { multiEntry: true });
      const tags = db.createObjectStore("tags", { keyPath: "tag_id" });
      tags.createIndex("name", "name", { unique: true });
    };
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(["questions", "attempts"], "readwrite");
      tx.objectStore("questions").add({
        question_id: "legacy-q",
        question_type: "short_answer_sentence",
        prompt: "Legacy",
        correct_answer: "Answer"
      });
      tx.objectStore("attempts").add({
        question_id: "legacy-q",
        question_type: "short_answer_sentence",
        user_answer: "Wrong",
        is_correct: false,
        error_tags: [],
        collected_at: "2026-01-01T00:00:00.000Z"
      });
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error);
    };
    request.onerror = () => reject(request.error);
  });
}

function payload(batchId, questionId = "q1") {
  return {
    collection_reason: "mistake",
    collection_batch_id: batchId,
    source_url: "https://tf.51beat.cn/results/writing/1",
    source_title: "Writing Results",
    items: [
      {
        context: {
          context_id: "context-1",
          subject: "reading",
          context_type: "reading_daily_life_passage",
          content: "Shared passage",
          content_html: "<p>Shared passage</p>",
          raw_text: "Shared passage",
          raw_html_snapshot: "<p>Shared passage</p>"
        },
        question: {
          question_id: questionId,
          context_id: "context-1",
          subject: "reading",
          question_type: "short_answer_sentence",
          prompt: "Prompt",
          correct_answer: "Correct",
          raw_text: "raw",
          raw_html_snapshot: "<div>raw</div>"
        },
        attempt: {
          user_answer: "Wrong",
          is_correct: false,
          error_tags: ["word_order"],
          raw_text: "raw",
          raw_html_snapshot: "<div>raw</div>"
        },
        tags: [{ tag_id: "word_order", name: "语序", description: "顺序错误" }]
      }
    ]
  };
}

test("v1 数据迁移到 v3 并补齐收集字段和 contexts store", async () => {
  await deleteDatabase();
  await createLegacyDatabase();
  const db = await openDatabase();
  db.close();
  const data = await getAllData();
  assert.equal(data.questions.length, 1);
  assert.deepEqual(data.contexts, []);
  assert.equal(data.attempts[0].collection_reason, "mistake");
  assert.equal(data.attempts[0].collection_batch_id, "legacy-1");
});

test("重复扫描复用 question 并始终新增 attempt", async () => {
  await deleteDatabase();
  await saveScan(payload("batch-1"));
  await saveScan(payload("batch-2"));
  const data = await getAllData();
  assert.equal(data.questions.length, 1);
  assert.equal(data.contexts.length, 1);
  assert.equal(data.attempts.length, 2);
  assert.deepEqual(
    data.attempts.map((attempt) => attempt.collection_batch_id),
    ["batch-1", "batch-2"]
  );
});

test("约束失败时整批事务回滚", async () => {
  await deleteDatabase();
  const invalid = payload("bad-batch", "rollback-q");
  invalid.items.push({
    ...structuredClone(invalid.items[0]),
    question: {
      ...invalid.items[0].question,
      question_id: "rollback-q2",
      prompt: "Second"
    },
    tags: [{ tag_id: "different-id", name: "语序", description: "重复名称" }]
  });

  await assert.rejects(saveScan(invalid));
  const data = await getAllData();
  assert.equal(data.questions.length, 0);
  assert.equal(data.attempts.length, 0);
  assert.equal(data.tags.length, 0);
});
