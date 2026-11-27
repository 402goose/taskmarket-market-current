import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const root = fileURLToPath(new URL("../", import.meta.url));
const origin = "https://api.taskmarket.dev/api/";
const cache = join(root, ".market-cache");
const day = 86_400_000;
const hour = 3_600_000;
const chains = { tempo: { id: 4217, token: "OUSD" }, base: { id: 8453, token: "USDC" } };
const ranges = ["7d", "30d", "90d", "all"];
const iso = (value) => new Date(value).toISOString();
const date = (value) => iso(value).slice(0, 10);

function weekStart(value) {
  const time = new Date(value);
  time.setUTCHours(0, 0, 0, 0);
  return time.getTime() - ((time.getUTCDay() + 6) % 7) * day;
}

async function api(path, chainId, query = {}) {
  const url = new URL(path, origin);
  url.search = new URLSearchParams({ ...(chainId ? { chainId } : {}), ...query });
  const { stdout } = await run("curl", [
    "-fsS", "--compressed", "--connect-timeout", "8", "--max-time", "20",
    "--retry", "1", "--retry-delay", "1", url.href,
  ], { timeout: 48_000, maxBuffer: 8 * 1024 * 1024 });
  return JSON.parse(stdout);
}

async function cachedLedger(path, cutoff) {
  try {
    const body = JSON.parse(await readFile(path, "utf8"));
    if (body.version === 1 && body.coveredFrom <= cutoff &&
        Number.isFinite(body.readAt) && Array.isArray(body.tasks)) return body;
  } catch (error) {
    if (error.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
  }
  return { readAt: cutoff, tasks: [] };
}

async function save(path, value) {
  const temporary = path + ".next";
  await writeFile(temporary, JSON.stringify(value) + "\n");
  await rename(temporary, path);
}

async function posterWeeks(key, chainId, startedAt) {
  const currentWeek = weekStart(startedAt);
  const cutoff = currentWeek - 28 * day;
  const path = join(cache, `${key}.json`);
  const previous = await cachedLedger(path, cutoff);
  const known = new Map(previous.tasks.filter((row) => row[1] >= cutoff).map((row) => [row[0], row]));
  const stopAt = Math.max(cutoff, previous.readAt - 48 * hour);
  let cursor;
  let complete = false;
  for (let page = 0; page < 160; page++) {
    const result = await api("tasks", chainId, {
      status: "ALL", sort: "newest", limit: "100", ...(cursor ? { cursor } : {}),
    });
    if (!Array.isArray(result.tasks)) throw new Error(`Missing task rows for ${key}`);
    let oldest = Infinity;
    for (const task of result.tasks) {
      const time = Date.parse(task.createdAt);
      if (task.chainId !== chainId || !task.id || !Number.isFinite(time)) {
        throw new Error(`Task page contained an invalid row for ${key}`);
      }
      oldest = Math.min(time, oldest);
      if (time < cutoff) continue;
      if (!/^0x[a-f0-9]{40}$/i.test(task.requester)) {
        throw new Error(`Task page did not identify a requester for ${key}`);
      }
      const poster = createHash("sha256").update(task.requester.toLowerCase()).digest("hex");
      known.set(task.id, [task.id, time, poster]);
    }
    if (oldest < stopAt || !result.hasMore) {
      complete = true;
      break;
    }
    if (!result.nextCursor || result.nextCursor === cursor) throw new Error(`Task cursor stalled for ${key}`);
    cursor = result.nextCursor;
  }
  if (!complete) throw new Error(`Task pagination has not covered the required weeks for ${key}`);
  const weeks = Array.from({ length: 5 }, (_, index) => ({ at: cutoff + index * 7 * day, posters: new Map() }));
  for (const [, time, poster] of known.values()) {
    if (time > startedAt) continue;
    const week = weeks[Math.floor((time - cutoff) / (7 * day))];
    if (week) week.posters.set(poster, (week.posters.get(poster) ?? 0) + 1);
  }
  const summary = weeks.map(({ at, posters }) => {
    const counts = [...posters.values()].sort((a, b) => b - a);
    return {
      week: date(at), partial: at === currentWeek, posters: counts.length,
      tasks: counts.reduce((total, count) => total + count, 0),
      topFiveTasks: counts.slice(0, 5).reduce((total, count) => total + count, 0),
    };
  });
  await save(path, { version: 1, coveredFrom: cutoff, readAt: startedAt, tasks: [...known.values()] });
  return summary;
}

async function capture(key, chain, headline, startedAt) {
  const { id, token } = chain;
  const basics = await Promise.all([
    api("stats/breakdowns", id),
    api("stats/activity-heatmap", id, { range: "30d", dimension: "hourOfWeek" }),
    api("stats/activity-feed", id, { limit: 24 }),
  ]);
  const series = {};
  for (const range of ranges) {
    series[range] = await api("stats/platform-time-series", id, { range, bucket: "day" });
    if (!Array.isArray(series[range])) throw new Error(`Missing ${range} series for ${key}`);
  }
  const [breakdowns, heatmap, activity] = basics;
  const feed = activity.items.map(({ taskId, taskTitle, timestamp, type, amount, actorType }) => (
    { taskId, taskTitle, timestamp, type, amount, actorType }
  ));
  return { id, token, headline, breakdowns, series, heatmap, feed, weeks: await posterWeeks(key, id, startedAt) };
}

await mkdir(cache, { recursive: true });
const startedAt = Date.now();
const headline = await api("market/stats");
const results = await Promise.all(Object.entries(chains).map(async ([key, chain]) => [
  key, await capture(key, chain, headline, startedAt),
]));
const snapshot = { collectedFrom: iso(startedAt), asOf: iso(Date.now()), chains: Object.fromEntries(results) };
await save(join(root, "public", "data.json"), snapshot);
console.log(JSON.stringify({ asOf: snapshot.asOf, chains: Object.keys(snapshot.chains) }));
