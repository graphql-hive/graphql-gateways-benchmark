/**
 * Renders the page to HTML at build time and writes it into dist/index.html,
 * so search engines and link previews get the full text and tables without
 * running JavaScript. The browser then hydrates it (src/main.tsx).
 *
 * Runs after `vite build`, with the same mode and base path.
 */
import {
  copyFileSync,
  existsSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const ssrDir = `${root}.ssr`;
const indexPath = `${root}dist/index.html`;
const results = `${root}results.json`;

await build({
  root,
  logLevel: "warn",
  build: {
    ssr: "src/entry-server.tsx",
    outDir: ssrDir,
    emptyOutDir: true,
  },
});

try {
  const { render } = await import(
    pathToFileURL(`${ssrDir}/entry-server.js`).href
  );
  const appHtml = render();
  const html = readFileSync(indexPath, "utf8");
  const rootDiv = /(<div\s+id="root"[^>]*>)\s*(<\/div>)/;
  if (!rootDiv.test(html)) {
    throw new Error(`No empty <div id="root"> in ${indexPath}`);
  }
  writeFileSync(indexPath, html.replace(rootDiv, (_, open, close) => open + appHtml + close));
  console.log(`Prerendered ${indexPath} (${appHtml.length} characters of HTML)`);
  // The website is the only place where the published results are stored. The
  // next run adds its own to them (.github/workflows/website.yaml).
  if (existsSync(results)) {
    copyFileSync(results, `${root}dist/results.json`);
  }
} finally {
  rmSync(ssrDir, { recursive: true, force: true });
}
