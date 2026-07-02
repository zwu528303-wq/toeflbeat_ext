import { readFile } from "node:fs/promises";
import { JSDOM } from "jsdom";

export function createDom(html = "") {
  const dom = new JSDOM(`<!doctype html><html><body>${html}</body></html>`, {
    runScripts: "outside-only",
    url: "https://tf.51beat.cn/results/writing/1"
  });
  Object.defineProperty(dom.window, "crypto", {
    configurable: true,
    value: globalThis.crypto
  });
  dom.window.TextEncoder = globalThis.TextEncoder;
  return dom;
}

export async function loadScripts(dom, paths) {
  for (const path of paths) {
    const source = await readFile(new URL(`../../${path}`, import.meta.url), "utf8");
    dom.window.eval(source);
  }
  return dom.window.TOEFLMistakeBank;
}
