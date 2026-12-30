import fs from "node:fs";
import path from "node:path";

/**
 * Runs after `next build`. The tracking tags are rendered by the root layout
 * (src/components/analytics/HeadTags.tsx), but React sorts a <head> itself: it puts inline
 * scripts at the very end, where they wait for the stylesheets. This moves the tags to the top
 * of every page, right after the character set and the viewport, which browsers need first.
 * Nothing is added here that the layout has not rendered. A page without them stops the build.
 */
const root = path.resolve("out");
const TOP = /<head>(?:<meta charSet="utf-8"\/>|<meta name="viewport"[^>]*>)*/;
const BLOCKS = [
  ["Google Tag Manager - GTM-NHZBGTNG", /<script async="" src="https:\/\/www\.googletagmanager\.com\/gtm\.js\?id=GTM-NHZBGTNG"><\/script>/, /<script id="gtm-start">.*?<\/script>/s],
  ["Microsoft Clarity", /<script id="clarity-start">.*?<\/script>/s],
  ["Google Tag Manager - GTM-MJX35N4T", /<script async="" src="https:\/\/www\.googletagmanager\.com\/gtm\.js\?id=GTM-MJX35N4T"><\/script>/],
];

const pages = fs
  .readdirSync(root, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith(".html"))
  .map((entry) => path.join(entry.parentPath, entry.name));

for (const file of pages) {
  const html = fs.readFileSync(file, "utf8");
  const end = html.indexOf("</head>");
  let head = html.slice(0, end);
  const block = BLOCKS.map(([name, ...tags]) => {
    const found = tags.map((tag) => {
      const [text] = head.match(tag) ?? [];
      if (!text) throw new Error(`No "${name}" in ${path.relative(root, file)}`);
      head = head.replace(text, () => "");
      return text;
    });
    return `<!-- ${name} -->${found.join("")}<!-- End ${name} -->`;
  }).join("");
  if (!TOP.test(head)) throw new Error("No <head> in " + path.relative(root, file));
  fs.writeFileSync(file, head.replace(TOP, (top) => top + block) + html.slice(end));
}
console.log(`Tracking tags at the top of the <head> of ${pages.length} pages.`);
