// GitHub, every few minutes: tell the phone page the robot is there and see whether a
// button was pressed (or a Facebook connect waits). Only then does the workflow install
// Chrome's helpers and run the robot (node run.mjs --phone).
import fs from "node:fs";
import { pullAll } from "./lib/cloud.mjs";
import { loadConfig } from "./lib/util.mjs";
import { heartbeatBody } from "./lib/remote.mjs";

await pullAll();
const cfg = loadConfig();
const r = await fetch(`${cfg.remote.url}/robot.php?action=next`, {
  method: "POST",
  headers: { "content-type": "application/json", "x-robot-key": process.env.ROBOT_KEY },
  body: JSON.stringify({ ...heartbeatBody(cfg, false), peek: true }),
  signal: AbortSignal.timeout(30000),
});
if (!r.ok) { console.log("check failed"); process.exit(1); }
const { work } = await r.json();
console.log(work ? "work" : "idle");
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `work=${work ? "yes" : "no"}\n`);
