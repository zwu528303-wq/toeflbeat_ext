import test from "node:test";
import assert from "node:assert/strict";
import { createDom, loadScripts } from "./helpers/dom.js";

test("三种 Collection Policy 按约定筛选", async () => {
  const dom = createDom("<div id='a'></div><div id='b'></div><div id='c'></div>");
  const root = await loadScripts(dom, ["src/content/collection-policy.js"]);
  const cards = ["a", "b", "c"].map((id) => dom.window.document.querySelector(`#${id}`));
  const records = cards.map((card, index) => ({
    card,
    unit_key: `unit-${index}`,
    extracted: { attempt: { is_correct: index !== 0 } }
  }));

  const mistakes = root.collectionPolicy.applyPolicy(records, "mistake");
  assert.equal(mistakes.selected.length, 1);
  assert.equal(mistakes.skippedCorrect, 2);

  const manual = root.collectionPolicy.applyPolicy(
    records,
    "manual",
    new Set(["unit-1", "unit-2"])
  );
  assert.equal(manual.selected.length, 2);
  assert.equal(manual.skippedUnselected, 1);

  const all = root.collectionPolicy.applyPolicy(records, "collect_all");
  assert.equal(all.selected.length, 3);
});
