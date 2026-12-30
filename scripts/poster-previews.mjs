import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

/**
 * Writes src/data/poster-previews.ts: every offer poster at the size of a thumbnail, as a
 * data URL. An offer card is one picture and nothing else, so on a slow connection it would
 * be an empty box until that has come; this is what stands in it meanwhile.
 *
 * Run `npm run previews` after adding or changing a poster. A poster without one still works.
 */
const source = path.resolve("public/images/offer-cards");
const target = path.resolve("src/data/poster-previews.ts");
const WIDTH = 40;

const files = fs.readdirSync(source).filter((name) => /\.(png|jpe?g|webp)$/i.test(name)).sort();
const lines = [];
for (const name of files) {
  const small = await sharp(path.join(source, name)).rotate().resize({ width: WIDTH }).webp({ quality: 40, effort: 6, smartSubsample: true }).toBuffer();
  lines.push(`  "/images/offer-cards/${name}":\n    "data:image/webp;base64,${small.toString("base64")}",`);
}
fs.writeFileSync(
  target,
  `/** Written by scripts/poster-previews.mjs (npm run previews). Not to be edited by hand */\nexport const POSTER_PREVIEWS: Record<string, string> = {\n${lines.join("\n")}\n};\n`,
);
console.log(`${files.length} previews, ${Math.round(fs.statSync(target).size / 1024)} KB.`);
