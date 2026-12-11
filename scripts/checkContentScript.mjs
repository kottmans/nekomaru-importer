// Fails the build when the content script bundle can still write to the console (T-016):
// the scraper library and its engines log page text, scraped addresses included.
import { readFileSync } from "node:fs";

const path = new URL("../extension/dist/contentScripts/index.global.js", import.meta.url);
const bundle = readFileSync(path, "utf8");
const found = bundle.match(/\bconsole\b/g)?.length ?? 0;
if (found) {
  console.error(`The content script bundle refers to the console ${found} time(s); see vite.config.content.ts.`);
  process.exit(1);
}
console.log("The content script bundle makes no console call.");
