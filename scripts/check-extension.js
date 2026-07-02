import { readFile, readdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const rootPath = fileURLToPath(root);
const manifest = JSON.parse(await readFile(new URL("manifest.json", root), "utf8"));
const required = [
  manifest.background.service_worker,
  manifest.action.default_popup,
  manifest.options_page,
  ...manifest.content_scripts.flatMap((entry) => [...entry.js, ...(entry.css || [])])
];

for (const relativePath of required) {
  await readFile(new URL(relativePath, root));
}

async function collectJavaScript(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const result = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) result.push(...(await collectJavaScript(path)));
    else if (extname(entry.name) === ".js") result.push(path);
  }
  return result;
}

for (const path of await collectJavaScript(join(rootPath, "src"))) {
  const source = await readFile(path, "utf8");
  if (!source.trim()) throw new Error(`空 JavaScript 文件：${path}`);
  execFileSync(process.execPath, ["--check", path], { stdio: "pipe" });
}

console.log(`Manifest v${manifest.manifest_version} 与 ${required.length} 个入口文件检查通过。`);
