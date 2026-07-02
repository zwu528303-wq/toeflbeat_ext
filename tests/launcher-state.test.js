import test from "node:test";
import assert from "node:assert/strict";
import { createDom, loadScripts } from "./helpers/dom.js";

function pointerEvent(dom, type, init) {
  const event = new dom.window.MouseEvent(type, {
    bubbles: true,
    button: init.button ?? 0,
    clientX: init.clientX,
    clientY: init.clientY
  });
  Object.defineProperty(event, "pointerId", { value: 1 });
  return event;
}

test("悬浮入口拖动后限制位置、保存状态并抑制误点击", async () => {
  const dom = createDom(`
    <div id="tmb-launcher">
      <div id="tmb-mode-menu"></div>
      <button id="tmb-launcher-button">
        <span class="tmb-launcher-label">收进题库</span>
      </button>
      <button id="collapse">收起</button>
    </div>
  `);
  Object.defineProperty(dom.window, "innerWidth", { configurable: true, value: 1000 });
  Object.defineProperty(dom.window, "innerHeight", { configurable: true, value: 700 });
  const writes = [];
  dom.window.chrome = {
    storage: {
      local: {
        async get() {
          return {
            tmb_launcher_state_v1: { x: 800, y: 600, collapsed: false }
          };
        },
        async set(value) {
          writes.push(value);
        }
      }
    }
  };
  const root = await loadScripts(dom, ["src/content/launcher-state.js"]);
  const launcher = dom.window.document.querySelector("#tmb-launcher");
  const button = dom.window.document.querySelector("#tmb-launcher-button");
  const menu = dom.window.document.querySelector("#tmb-mode-menu");
  const collapseButton = dom.window.document.querySelector("#collapse");
  launcher.getBoundingClientRect = () => ({
    left: Number.parseFloat(launcher.style.left) || 800,
    top: Number.parseFloat(launcher.style.top) || 600,
    width: 120,
    height: 46
  });
  let toggles = 0;

  await root.launcherState.initialize(launcher, {
    button,
    menu,
    collapseButton,
    onToggleMenu() {
      toggles += 1;
    },
    onCloseMenu() {}
  });

  button.dispatchEvent(
    pointerEvent(dom, "pointerdown", { clientX: 850, clientY: 620 })
  );
  button.dispatchEvent(
    pointerEvent(dom, "pointermove", { clientX: 500, clientY: 300 })
  );
  button.dispatchEvent(pointerEvent(dom, "pointerup", { clientX: 500, clientY: 300 }));
  await new Promise((resolve) => dom.window.setTimeout(resolve, 0));

  assert.equal(launcher.style.left, "450px");
  assert.equal(launcher.style.top, "280px");
  assert.ok(writes.some((entry) => entry.tmb_launcher_state_v1?.x === 450));

  button.click();
  assert.equal(toggles, 0);
  button.click();
  assert.equal(toggles, 1);
});
