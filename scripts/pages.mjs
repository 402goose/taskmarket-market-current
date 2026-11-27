import { readFile, writeFile } from "node:fs/promises";

const dir = new URL("../public/", import.meta.url);
const file = new URL("index.html", dir);
const page = await readFile(file, "utf8");
const site = process.env.SITE_URL?.replace(/\/$/, "") ??
  "https://402goose.github.io/taskmarket-market-current";
const image = "https://402goose.github.io/taskmarket-market-current/assets/share.png";
await writeFile(file, page.replace(image, `${site}/assets/share.png`));
for (const [section, name] of [
  ["posters", "The posting tide"], ["trends", "Work over time"], ["activity", "When work moves"],
]) {
  const copy = page.replace("<body>", `<body data-view="${section}">`)
    .replace('og:title" content="Market Current"', `og:title" content="${name} · Market Current"`)
    .replace("<title>Market Current</title>", `<title>${name} · Market Current</title>`)
    .replace(image, `${site}/assets/share-${section}.png`);
  await writeFile(new URL(`${section}.html`, dir), copy);
}
