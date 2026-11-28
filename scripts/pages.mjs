import { cp, readFile, writeFile } from "node:fs/promises";

const source = new URL("../public/", import.meta.url);
const dist = new URL("../dist/", import.meta.url);
const page = await readFile(new URL("index.html", source), "utf8");
const snapshot = JSON.parse(await readFile(new URL("data.json", source), "utf8"));
const chains = Object.fromEntries(Object.entries(snapshot.chains).map(([key, chain]) => [
  key, { ...chain, series: { "7d": chain.series["7d"], "30d": chain.series["30d"] } },
]));
const safeJson = JSON.stringify({ ...snapshot, chains }).replaceAll("<", "\\u003c");
const readyPage = page.replace("</head>", `  <script type="application/json" id="market-bootstrap">${safeJson}</script>\n</head>`);
const site = process.env.SITE_URL?.replace(/\/$/, "") ??
  "https://402goose.github.io/taskmarket-market-current";
const image = "https://402goose.github.io/taskmarket-market-current/assets/share.png";
await cp(source, dist, { recursive: true });
await writeFile(new URL("index.html", dist), readyPage.replace(image, `${site}/assets/share.png`));
for (const [section, name] of [
  ["posters", "The posting tide"], ["trends", "Work over time"], ["activity", "When work moves"],
]) {
  const copy = readyPage.replace("<body>", `<body data-view="${section}">`)
    .replace('og:title" content="Market Current"', `og:title" content="${name} · Market Current"`)
    .replace("<title>Market Current</title>", `<title>${name} · Market Current</title>`)
    .replace(image, `${site}/assets/share-${section}.png`);
  await writeFile(new URL(`${section}.html`, dist), copy);
}
