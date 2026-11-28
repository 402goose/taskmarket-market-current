const $ = (id) => document.getElementById(id);
const make = (tag, message, className) => {
  const node = document.createElement(tag);
  if (message != null) node.textContent = message;
  if (className) node.className = className;
  return node;
};
const integer = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });
const short = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const weekDate = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
const clock = new Intl.DateTimeFormat("en", {
  month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC",
});
const measures = {
  activeAgents: { label: "Active agents", money: false },
  tasksCreated: { label: "Tasks posted", money: false },
  rewardVolume: { label: "Rewards posted", money: true },
  paidVolume: { label: "Rewards paid", money: true },
};
const labels = {
  open: "Open", completed: "Completed", claimed: "Claimed", cancelled: "Cancelled",
  expired: "Expired", worker_selected: "Worker selected", disputed: "Disputed",
  task_created: "Task posted", task_submitted: "Work submitted", task_completed: "Task paid",
  task_accepted: "Work accepted", task_claimed: "Task claimed", rating_given: "Rating recorded",
};
const clearLabel = (key) => labels[key] ?? String(key ?? "").replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
const exact = (baseUnits) => {
  const units = BigInt(baseUnits ?? 0);
  const absolute = units < 0n ? -units : units;
  const tail = String(absolute % 1_000_000n).padStart(6, "0").replace(/0+$/, "");
  return (units < 0n ? "−" : "") + integer.format(absolute / 1_000_000n) + (tail ? "." + tail : "");
};
const metricName = (key) => measures[key].label;
const count = (value) => integer.format(value);

const options = new URLSearchParams(location.search);
let chain = options.get("chain") === "base" ? "base" : "tempo";
let range = ["7d", "30d", "90d", "all"].includes(options.get("range")) ? options.get("range") : "30d";
let metric = Object.hasOwn(measures, options.get("metric")) ? options.get("metric") : "activeAgents";
let snapshot;
let rowIndex;
let chartLayout;
const current = () => snapshot?.chains[chain];
const rows = () => current()?.series[range] ?? [];
const axisValue = (row) => Number(row[metric]) / (measures[metric].money ? 1_000_000 : 1);
const formatted = (value) => measures[metric].money ? exact(value) + " " + current().token : count(value);

function updateUrl(section) {
  const url = new URL(location.href);
  url.searchParams.set("chain", chain);
  url.searchParams.set("range", range);
  url.searchParams.set("metric", metric);
  if (section) url.hash = section;
  history.replaceState(null, "", url);
  return url;
}

function pressed(container, name, selected) {
  for (const button of container.querySelectorAll(`[data-${name}]`)) {
    button.setAttribute("aria-pressed", String(button.dataset[name] === selected));
  }
}

function headline(data) {
  const volume = (key) => rows().length ? exact(rows().reduce((sum, row) => sum + BigInt(row[key]), 0n)) : "—";
  const values = [
    ["Market open tasks", count(data.headline.openTasks), "All networks · current"],
    ["Market active agents", count(data.headline.activeAgents7d), "All networks · last 7 days"],
    ["Rewards posted", volume("rewardVolume"), data.token + " · selected range"],
    ["Rewards paid", volume("paidVolume"), data.token + " · selected range"],
  ];
  $("headline").replaceChildren(...values.map(([label, value, caption]) => {
    const item = make("article");
    item.append(make("h2", label), make("strong", value), make("small", caption));
    return item;
  }));
}

function posters(data) {
  const last = data.weeks.findLast((week) => !week.partial);
  const share = (week) => week.tasks ? week.topFiveTasks / week.tasks : 0;
  const percent = (week) => week.tasks ? (share(week) * 100).toFixed(1) + "%" : "—";
  const summaryValues = [[count(last.posters), "Requesters last full week"], [percent(last), "Share from the top five"]];
  $("poster-summary").replaceChildren(...summaryValues.map(([value, text]) => {
    const cell = make("div");
    cell.append(make("strong", value), make("span", text));
    return cell;
  }));
  $("weeks").replaceChildren(...data.weeks.map((week) => {
    const row = make("div", null, "week");
    const label = make("div");
    const stamp = make("time", weekDate.format(new Date(week.week + "T00:00:00Z")));
    stamp.dateTime = week.week;
    label.append(stamp);
    if (week.partial) label.append(make("small", " · partial"));
    const tiles = make("div", null, "tiles");
    tiles.setAttribute("aria-hidden", "true");
    const filled = Math.round(40 * share(week));
    for (let index = 0; index < 40; index++) {
      tiles.append(make("span", null, index < filled ? "tile leading" : "tile"));
    }
    row.append(label, tiles, make("strong", `${count(week.posters)} posters · ${percent(week)}`));
    row.title = `${count(week.topFiveTasks)} of ${count(week.tasks)} listings`;
    return row;
  }));
}

function plot() {
  const values = rows();
  const canvas = $("line");
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!values.length || width <= 0 || height <= 0) {
    $("point-value").textContent = values.length ? "" : "Loading the selected date range…";
    return;
  }
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  const left = 48, right = width - 14, top = 12, bottom = height - 25;
  const maximum = Math.max(...values.map(axisValue), 1);
  const x = (index) => left + (right - left) * index / Math.max(values.length - 1, 1);
  const y = (index) => bottom - (bottom - top) * axisValue(values[index]) / maximum;
  chartLayout = { left, right, length: values.length };
  ctx.font = "11px Departure, monospace";
  ctx.fillStyle = "#B0A79D";
  ctx.strokeStyle = "#453E37";
  for (let line = 0; line <= 3; line++) {
    const gy = top + (bottom - top) * line / 3;
    ctx.beginPath();
    ctx.moveTo(left, gy);
    ctx.lineTo(right, gy);
    ctx.stroke();
    ctx.fillText(short.format(maximum * (1 - line / 3)), 0, gy + 4);
  }
  ctx.fillText(values[0].bucket, left, height - 6);
  const finalDate = values.at(-1).bucket;
  ctx.fillText(finalDate, right - ctx.measureText(finalDate).width, height - 6);
  ctx.beginPath();
  ctx.moveTo(x(0), y(0));
  for (let index = 1; index < values.length; index++) ctx.lineTo(x(index), y(index));
  ctx.strokeStyle = "#D9A097";
  ctx.lineWidth = 2;
  ctx.stroke();
  const selected = Math.min(values.length - 1, Math.max(0, rowIndex ?? values.length - 1));
  ctx.beginPath();
  ctx.arc(x(selected), y(selected), 4.5, 0, 2 * Math.PI);
  ctx.fillStyle = "#FFF6E8";
  ctx.fill();
  $("point-value").textContent = `${values[selected].bucket} UTC · ${formatted(values[selected][metric])}`;
  canvas.setAttribute("aria-label", `${metricName(metric)} by date. Use left and right arrows to read values.`);
}

function dailyTable() {
  if (!$("table-details").open) return;
  const table = make("table");
  const header = table.createTHead().insertRow();
  for (const heading of ["Date (UTC)", ...Object.values(measures).map(({ label }) => label)]) {
    header.append(make("th", heading));
  }
  const body = table.createTBody();
  for (const data of rows().toReversed()) {
    const row = body.insertRow();
    row.append(make("td", data.bucket));
    for (const [key, definition] of Object.entries(measures)) {
      row.append(make("td", definition.money ? exact(data[key]) : count(data[key])));
    }
  }
  $("daily-table").replaceChildren(table);
}

function distribution(container, title, entries, key) {
  const ordered = [...entries].sort((a, b) => b.count - a.count);
  const maximum = ordered[0]?.count || 1;
  container.replaceChildren(make("h3", title), ...ordered.map((item) => {
    const row = make("article");
    const meter = make("span", null, "bar");
    const fill = make("i");
    fill.style.width = (100 * item.count / maximum) + "%";
    meter.append(fill);
    meter.setAttribute("aria-hidden", "true");
    row.append(make("span", clearLabel(item[key])), meter, make("strong", count(item.count)));
    return row;
  }));
}

function heatmap(data) {
  const { rowKeys, colKeys, cells, maxCount } = data;
  const grid = make("div", null, "heatmap");
  const lookup = new Map(cells.map((cell) => [`${cell.row}/${cell.col}`, cell.count]));
  grid.style.gridTemplateColumns = `3.4rem repeat(${colKeys.length}, minmax(13px, 1fr))`;
  grid.append(make("span"));
  for (const [index, hour] of colKeys.entries()) {
    grid.append(make("span", index % 4 === 0 ? hour : "", "heat-label hour"));
  }
  for (const day of rowKeys) {
    grid.append(make("span", day, "heat-label"));
    for (const hour of colKeys) {
      const cell = make("button", null, "cell");
      cell.type = "button";
      const value = lookup.get(`${day}/${hour}`) ?? 0;
      const label = `${day}, ${hour} UTC · ${count(value)} events`;
      if (value) cell.style.background = `color-mix(in srgb,#D9A097 ${22 + 77 * value / maxCount}%,#12100E)`;
      cell.setAttribute("aria-label", label);
      cell.title = label;
      const inspect = () => { $("heat-value").textContent = label; };
      for (const action of ["pointerenter", "focus", "click"]) cell.addEventListener(action, inspect);
      grid.append(cell);
    }
  }
  $("heat").replaceChildren(grid);
  $("heat-value").textContent = "Select a cell to read the event count.";
}

function activity(data) {
  $("feed").replaceChildren(...data.feed.map((event) => {
    const row = make("li");
    const when = make("time", clock.format(new Date(event.timestamp)) + " UTC");
    when.dateTime = event.timestamp;
    const tag = make("span", clearLabel(event.type) + (event.amount ? ` · ${exact(event.amount)} ${data.token}` : ""));
    const title = make("a", event.taskTitle ?? "Task on Taskmarket");
    if (/^0x[a-f0-9]{64}$/i.test(event.taskId ?? "")) title.href = `https://taskmarket.dev/tasks/${event.taskId}`;
    row.append(tag, title, when);
    return row;
  }));
  if (!data.feed.length) $("feed").append(make("li", "No events in this snapshot."));
}

function render() {
  const data = current();
  if (!data) return;
  $("dashboard").hidden = false;
  const time = new Date(snapshot.asOf);
  $("as-of").dateTime = snapshot.asOf;
  $("as-of").textContent = clock.format(time) + " UTC";
  $("state").textContent = Date.now() - time.getTime() > 3_600_000 ? "Snapshot delayed" : "Data as of";
  pressed($("chain"), "chain", chain);
  pressed($("range"), "range", range);
  pressed($("metric"), "metric", metric);
  headline(data);
  posters(data);
  plot();
  dailyTable();
  distribution($("status-breakdown"), "By status", data.breakdowns.status, "status");
  distribution($("mode-breakdown"), "By mode", data.breakdowns.mode, "mode");
  heatmap(data.heatmap);
  activity(data);
}

for (const [key, { label }] of Object.entries(measures)) {
  const item = make("button", label);
  item.dataset.metric = key;
  $("metric").append(item);
}
for (const [id, change] of Object.entries({
  chain: (value) => { chain = value; },
  range: (value) => { range = value; },
  metric: (value) => { metric = value; },
})) {
  $(id).addEventListener("click", (event) => {
    const selection = event.target.closest("button")?.dataset[id];
    if (!selection) return;
    change(selection);
    rowIndex = undefined;
    updateUrl();
    render();
  });
}
const line = $("line");
line.addEventListener("pointermove", (event) => {
  if (!chartLayout) return;
  const { left, right, length } = chartLayout;
  rowIndex = Math.round((event.clientX - line.getBoundingClientRect().left - left) / (right - left) * (length - 1));
  plot();
});
line.addEventListener("keydown", (event) => {
  if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
  event.preventDefault();
  const next = (rowIndex ?? rows().length - 1) + (event.key === "ArrowLeft" ? -1 : 1);
  rowIndex = Math.min(rows().length - 1, Math.max(0, next));
  plot();
});
new ResizeObserver(plot).observe(line);
$("table-details").addEventListener("toggle", dailyTable);
for (const button of document.querySelectorAll("[data-share]")) {
  button.addEventListener("click", async () => {
    const href = updateUrl(button.dataset.share);
    const view = new URL(`${button.dataset.share}.html`, href);
    view.search = href.search;
    try {
      await navigator.clipboard.writeText(view.href);
      button.textContent = "Copied";
    } catch {
      button.textContent = "Link ready in address bar";
    }
    setTimeout(() => { button.textContent = "Copy view link"; }, 1600);
  });
}

async function refresh() {
  try {
    const response = await fetch("data.json");
    if (!response.ok) throw new Error("snapshot load failed");
    snapshot = await response.json();
    $("error").hidden = true;
    render();
  } catch {
    $("error").textContent = "The market snapshot is temporarily unavailable.";
    $("error").hidden = false;
    $("state").textContent = snapshot ? "Last available snapshot" : "Waiting for data";
  }
}
const bootstrap = $("market-bootstrap");
if (bootstrap) {
  snapshot = JSON.parse(bootstrap.textContent);
  render();
  setTimeout(refresh, rows().length ? 3500 : 0);
} else {
  await refresh();
}
const initialSection = location.hash.slice(1) || document.body.dataset.view;
if (initialSection) document.getElementById(initialSection)?.scrollIntoView();
setInterval(refresh, 5 * 60 * 1000);
