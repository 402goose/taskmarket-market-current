import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (file) => readFile(new URL(`../public/${file}`, import.meta.url));
const snapshot = JSON.parse(await read("data.json"));
assert.ok(Number.isFinite(Date.parse(snapshot.asOf)));
assert.ok(Date.parse(snapshot.collectedFrom) <= Date.parse(snapshot.asOf));
for (const [key, id, token] of [["tempo", 4217, "OUSD"], ["base", 8453, "USDC"]]) {
  const chain = snapshot.chains[key];
  assert.equal(chain.id, id);
  assert.equal(chain.token, token);
  assert.ok(Number.isInteger(chain.headline.openTasks) && chain.headline.openTasks >= 0);
  assert.ok(Number.isInteger(chain.headline.activeAgents7d));
  assert.ok(chain.breakdowns.mode.length);
  assert.ok(chain.breakdowns.status.length);
  assert.ok(chain.heatmap.colKeys.length === 24 && chain.heatmap.rowKeys.length === 7);
  for (const range of ["7d", "30d", "90d", "all"]) {
    assert.ok(chain.series[range].length);
    for (const point of chain.series[range]) {
      assert.match(point.bucket, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(Number.isInteger(point.activeAgents) && Number.isInteger(point.tasksCreated));
      assert.match(String(point.rewardVolume), /^\d+$/);
      assert.match(String(point.paidVolume), /^\d+$/);
    }
  }
  assert.equal(chain.weeks.length, 5);
  assert.deepEqual(chain.weeks.map(({ partial }) => partial), [false, false, false, false, true]);
  for (const { posters, tasks, topFiveTasks } of chain.weeks) {
    assert.ok(Number.isInteger(posters) && Number.isInteger(tasks) && Number.isInteger(topFiveTasks));
    assert.ok(posters <= tasks && topFiveTasks <= tasks);
  }
  assert.ok(!chain.feed.some((item) => "actor" in item || "actorAgentId" in item));
}
for (const suffix of ["", "-activity", "-posters", "-trends"]) {
  const image = await read(`assets/share${suffix}.png`);
  assert.equal(image.readUInt32BE(16), 1200);
  assert.equal(image.readUInt32BE(20), 630);
}
console.log("Both networks, four ranges, poster arithmetic, feed fields and share images passed");
