import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

const url = new URL(process.env.MARKET_URL ?? "https://402goose.github.io/taskmarket-market-current/");
const root = await mkdtemp(join(tmpdir(), "market-current-qa-"));
const chrome = process.env.CHROME_BIN ??
  join(homedir(), "Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell");
const child = spawn(chrome, [
  "--headless", "--remote-debugging-address=127.0.0.1", "--remote-debugging-port=0",
  ...(process.env.CI ? ["--no-sandbox"] : []),
  `--user-data-dir=${root}`, "--no-first-run", "--disable-gpu", "about:blank",
], { stdio: ["ignore", "ignore", "ignore"] });
const stopped = new Promise((resolve) => {
  child.once("exit", resolve);
  child.once("error", resolve);
});
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check, timeout = 10_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) {
      if (!/execution context was destroyed|cannot find context/i.test(error.message)) throw error;
    }
    await pause(40);
  }
  throw new Error("Market Current browser verification did not reach its expected state");
}
let connection;
try {
  const port = await until(async () => {
    try {
      return Number((await readFile(join(root, "DevToolsActivePort"), "utf8")).split("\n")[0]);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  });
  const tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const socket = new WebSocket(tabs.find((tab) => tab.type === "page").webSocketDebuggerUrl);
  connection = socket;
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  const pending = new Map();
  const failures = [];
  const networkFailures = [];
  const unexpectedOrigins = new Set();
  let sequence = 0;
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const callback = pending.get(message.id);
      if (!callback) return;
      pending.delete(message.id);
      clearTimeout(callback.timer);
      if (message.error) callback.reject(new Error(message.error.message));
      else callback.resolve(message.result);
    } else if (message.method === "Runtime.exceptionThrown") {
      failures.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    } else if (message.method === "Network.loadingFailed") {
      if (!message.params.canceled) networkFailures.push(message.params.errorText);
    } else if (message.method === "Network.requestWillBeSent") {
      const request = new URL(message.params.request.url);
      if (request.protocol === "https:" && request.origin !== url.origin) unexpectedOrigins.add(request.origin);
    }
  });
  function cdp(method, params = {}) {
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timed out calling ${method}`));
      }, 9000);
      pending.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const reply = await cdp("Runtime.evaluate", { expression, returnByValue: true });
    if (reply.exceptionDetails) throw new Error(reply.exceptionDetails.exception?.description ?? reply.exceptionDetails.text);
    return reply.result.value;
  }
  await cdp("Runtime.enable");
  await cdp("Page.enable");
  await cdp("Network.enable");
  await cdp("Network.setCacheDisabled", { cacheDisabled: true });
  const proofs = [];
  for (const mobile of [false, true]) {
    await cdp("Emulation.setDeviceMetricsOverride", {
      width: mobile ? 390 : 1440, height: mobile ? 844 : 900, deviceScaleFactor: 1, mobile,
    });
    if (mobile) {
      await cdp("Network.emulateNetworkConditions", {
        offline: false, latency: 90, downloadThroughput: 625_000, uploadThroughput: 125_000,
        connectionType: "cellular4g",
      });
    }
    const target = new URL(url);
    target.searchParams.set("chain", mobile ? "base" : "tempo");
    const navigation = await cdp("Page.navigate", { url: target.href });
    if (navigation.errorText) throw new Error(navigation.errorText);
    const state = await until(() => evaluate(`(() => {
      const visible = document.getElementById("dashboard")?.hidden === false;
      const active = document.querySelector('#chain button[aria-pressed=true]')?.dataset.chain;
      if (!visible || location.origin !== ${JSON.stringify(url.origin)} || active !== ${JSON.stringify(mobile ? "base" : "tempo")}) return null;
      return { timeMs: Math.round(performance.now()), cards: document.querySelectorAll(".headline article").length,
        weeks: document.querySelectorAll(".week").length,
        heatCells: document.querySelectorAll(".cell").length,
        feed: document.querySelectorAll("#feed li").length,
        title: document.title, asOf: document.querySelector("#as-of")?.dateTime,
        contentWidth: document.documentElement.scrollWidth, viewport: document.documentElement.clientWidth };
    })()`), 17_000).catch(async (error) => {
      const page = await evaluate(`({ location: location.href, state: document.readyState,
        heading: document.querySelector("h1")?.textContent, message: document.querySelector("#error")?.textContent,
        resources: performance.getEntriesByType("resource").map((item) => new URL(item.name).pathname) })`);
      throw new Error(error.message + " " + JSON.stringify({ page, failures, networkFailures }));
    });
    assert.equal(state.cards, 4);
    assert.equal(state.weeks, 5);
    assert.equal(state.heatCells, 168);
    assert.ok(state.feed >= 1, "The public snapshot did not render an activity feed");
    assert.equal(state.contentWidth, state.viewport, "Dashboard content overflows horizontally");
    await evaluate('document.querySelector("[data-metric=paidVolume]").click()');
    assert.match(await evaluate('document.querySelector("#point-value").innerText'), mobile ? /USDC/ : /OUSD/);
    await evaluate(`document.querySelector('[data-range="7d"]').click(); document.querySelector("#table-details").open=true`);
    await until(() => evaluate('document.querySelectorAll("#daily-table tbody tr").length >= 7'));
    await evaluate('document.querySelector(".cell").click()');
    assert.match(await evaluate('document.querySelector("#heat-value").innerText'), /events/);
    if (process.env.SWARM_MARKET_QA_OUTPUT) {
      const png = await cdp("Page.captureScreenshot", { format: "png" });
      await writeFile(join(process.env.SWARM_MARKET_QA_OUTPUT, mobile ? "mobile.png" : "desktop.png"),
        Buffer.from(png.data, "base64"), { mode: 0o600 });
    }
    proofs.push({ mobile, ...state });
  }
  assert.deepEqual(failures, []);
  assert.deepEqual([...unexpectedOrigins], []);
  console.log(JSON.stringify({ proofs, consoleErrors: 0, thirdPartyRequests: 0 }));
  assert.ok(proofs.find(({ mobile }) => mobile).timeMs < 3000, "Cold mobile dashboard exceeded three seconds");
} finally {
  connection?.close();
  child.kill("SIGTERM");
  await stopped;
  await rm(root, { recursive: true, force: true });
}
