import test from "node:test";
import assert from "node:assert/strict";
import { createDom, loadScripts } from "./helpers/dom.js";
import { correctCard, incorrectCard } from "./fixtures/short-answer-sentence.js";
import { completeWordsCard } from "./fixtures/reading-result-cards.js";

const scripts = [
  "src/content/core.js",
  "src/content/adapters/short-answer-sentence.js",
  "src/content/collection-policy.js",
  "src/content/selection-ui.js",
  "src/content/launcher-state.js",
  "src/content/collector.js"
];

function installChromeMock(dom) {
  const saved = [];
  saved.storageWrites = [];
  dom.window.chrome = {
    storage: {
      local: {
        async get() {
          return {};
        },
        async set(value) {
          saved.storageWrites.push(value);
        }
      }
    },
    runtime: {
      onMessage: { addListener() {} },
      async sendMessage(message) {
        saved.push(message);
        return {
          ok: true,
          insertedQuestions: message.payload.items.length,
          insertedAttempts: message.payload.items.length
        };
      }
    }
  };
  return saved;
}

test("mistake 与 collect_all 发送正确的统一保存协议", async () => {
  const dom = createDom(incorrectCard + correctCard);
  const saved = installChromeMock(dom);
  const root = await loadScripts(dom, scripts);

  const mistakes = await root.collector.collectImmediate("mistake");
  assert.equal(mistakes.insertedAttempts, 1);
  assert.equal(mistakes.skippedCorrect, 1);
  assert.equal(saved[0].type, "SAVE_SCAN");
  assert.equal(saved[0].payload.collection_reason, "mistake");
  assert.equal(saved[0].payload.items[0].attempt.collection_reason, "mistake");
  assert.equal(
    saved[0].payload.items[0].attempt.collection_batch_id,
    saved[0].payload.collection_batch_id
  );

  const all = await root.collector.collectImmediate("collect_all");
  assert.equal(all.insertedAttempts, 2);
  assert.equal(saved[1].payload.items.length, 2);
  assert.equal(saved[1].payload.collection_reason, "collect_all");
});

test("手动模式注入选择控件，取消后完整清理", async () => {
  const dom = createDom(incorrectCard + correctCard);
  installChromeMock(dom);
  const root = await loadScripts(dom, scripts);

  const result = await root.collector.runCollection("manual");
  assert.equal(result.state, "selecting");
  assert.equal(dom.window.document.querySelectorAll(".tmb-card-selector").length, 2);
  assert.ok(dom.window.document.querySelector("#tmb-selection-toolbar"));

  dom.window.document
    .querySelector("#tmb-selection-toolbar .tmb-secondary-button")
    .click();
  assert.equal(dom.window.document.querySelectorAll(".tmb-card-selector").length, 0);
  assert.equal(dom.window.document.querySelector("#tmb-selection-toolbar"), null);
  assert.equal(
    dom.window.document.querySelectorAll(".tmb-card-selectable, .tmb-card-selected").length,
    0
  );
});

test("完形手动模式按空生成独立选择项", async () => {
  const dom = createDom(completeWordsCard);
  installChromeMock(dom);
  const root = await loadScripts(dom, [
    "src/content/core.js",
    "src/content/adapters/result-json-shared.js",
    "src/content/adapters/reading-complete-word-blank.js",
    "src/content/collection-policy.js",
    "src/content/selection-ui.js",
    "src/content/launcher-state.js",
    "src/content/collector.js"
  ]);

  const result = await root.collector.runCollection("manual");
  assert.equal(result.supported, 3);
  assert.equal(dom.window.document.querySelectorAll(".tmb-unit-selector input").length, 3);
  root.selectionUI.cleanup();
});

test("悬浮入口可收起并把状态写入扩展存储", async () => {
  const dom = createDom(incorrectCard);
  const saved = installChromeMock(dom);
  await loadScripts(dom, scripts);
  await new Promise((resolve) => dom.window.setTimeout(resolve, 0));

  const launcherButton = dom.window.document.querySelector("#tmb-launcher-button");
  launcherButton.click();
  assert.equal(
    dom.window.document.querySelector("#tmb-mode-menu").classList.contains("is-open"),
    true
  );
  dom.window.document.querySelector(".tmb-collapse-action").click();
  await new Promise((resolve) => dom.window.setTimeout(resolve, 0));

  assert.equal(dom.window.document.querySelector("#tmb-launcher").dataset.collapsed, "true");
  assert.equal(launcherButton.querySelector(".tmb-launcher-label").textContent, "TM");
  assert.ok(
    saved.storageWrites.some(
      (entry) => entry.tmb_launcher_state_v1?.collapsed === true
    )
  );
});
