// A separate parent can stop a busy loop
// during import, rendering or cleanup when the in-process test timer cannot fire.
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { environmentFor } from "../test/bun/environment.mjs";
import { availableParallelism } from "node:os";

export function runGroup({ name, files, isolate = false }, options, idleMs) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(
      "bun",
      ["test", ...(isolate ? ["--isolate"] : []), ...options, ...files.map((file) => `./${file}`)],
      {
        env: {
          ...process.env,
          NODE_ENV: "test",
          TZ: "UTC",
          UNIT_PROGRESS_FD: "3",
          UNIT_SHARED: !isolate && files.length > 1 ? "1" : "0",
        },
        detached: process.platform !== "win32",
        stdio: ["ignore", "pipe", "pipe", "pipe"],
      },
    );
    const output = [];
    // Keep the tail of a noisy failure without retaining an unlimited render loop.
    let bytes = 0;
    for (const stream of [child.stdout, child.stderr]) {
      stream.on("data", (data) => {
        output.push(data);
        bytes += data.length;
        while (bytes > 512 * 1024 && output.length > 1) bytes -= output.shift().length;
      });
    }
    // Only the test lifecycle can renew the watchdog. A loop can flood stderr.
    let completed = 0;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      console.error(`[timeout] ${name} made no test progress for ${idleMs}ms (${completed} completed)`);
      if (process.platform === "win32") child.kill("SIGKILL");
      else {
        try {
          process.kill(-child.pid, "SIGKILL");
        } catch (error) {
          if (error.code !== "ESRCH") throw error;
        }
      }
    }, idleMs);
    child.stdio[3].on("data", (events) => {
      for (const event of events) if (event === 1) completed++;
      timer.refresh();
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      const ok = !timedOut && code === 0;
      if (!ok) console.error(`[failed] ${name} (${signal ?? code})\n${Buffer.concat(output)}`);
      else console.log(`[pass] ${name} (${files.length} files)`);
      resolveRun(ok);
    });
  });
}

function collect(path, files) {
  if (statSync(path).isFile()) {
    if (/\.(test|spec)\.[cm]?[jt]sx?$/.test(path)) files.add(relative(".", path));
    return;
  }
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    if (
      entry.isSymbolicLink() ||
      entry.name.startsWith("._") ||
      ["node_modules", "coverage", "dist", "build", "test-output", ".git"].includes(entry.name)
    )
      continue;
    collect(join(path, entry.name), files);
  }
}

// Bun's --isolate gives module replacements a fresh registry per file and reuses
// compiled code. With coverage, retaining 43 isolated editor realms peaked at
// 3.3 GiB on Linux. Recycle these children before they exhaust a two-core runner.
const MAX_ISOLATED_FILES = 8;
export function planGroups(files, environment, read = (file) => readFileSync(file, "utf8")) {
  const groups = new Map();
  for (const file of [...new Set(files)].sort()) {
    const [root, project] = file.split("/");
    const pkg = root === "apps" || root === "libs" ? root + "/" + project : root;
    const source = read(file);
    const replacesModules =
      source.includes("@isolated-modules") ||
      /\b(?:mockModule|mock\s*\.\s*module|jest\s*\.\s*(?:doMock|mock))\s*\(/.test(source);
    const key = pkg + "-" + environment(file) + (replacesModules ? "-isolated" : "");
    if (!groups.has(key)) groups.set(key, []);
    const batches = groups.get(key);
    if (!batches.length || (replacesModules && batches.at(-1).files.length >= MAX_ISOLATED_FILES)) {
      const name = replacesModules ? key + "-" + batches.length : key;
      batches.push({ name, files: [], isolate: replacesModules });
    }
    batches.at(-1).files.push(file);
  }
  // Start the biggest packages first to keep the final worker from running alone.
  return [...groups.values()].flat().sort((a, b) => b.files.length - a.files.length);
}

// Keep the watchdog in Node. The selector uses Bun's own resolver in a short-lived child.
function affectedTests(files, base) {
  const all = [...files];
  if (!base) return all;
  try {
    const script = fileURLToPath(new URL("./affected-tests.ts", import.meta.url));
    const plan = JSON.parse(
      execFileSync("bun", [script, base.slice("--affected-base=".length)], {
        input: JSON.stringify(all),
        encoding: "utf8",
        timeout: 60000,
      }),
    );
    if (plan.reason) {
      console.log("Full suite:", plan.reason);
    } else {
      if (!plan.files.length || plan.files.some((file) => !files.has(file))) throw new Error("Invalid test selection");
      console.log(
        `Affected tests: ${plan.direct} linked, ${plan.files.length} including indirect readers, ${files.size} total`,
      );
      if (process.env.GITHUB_OUTPUT && plan.appOnly) appendFileSync(process.env.GITHUB_OUTPUT, "app_only=true\n");
      return plan.files;
    }
  } catch (error) {
    console.warn("Cannot determine affected tests, running the full suite", error.message);
  }
  return all;
}

export async function runTests(args, environment, timeoutFor = () => 30000) {
  const files = new Set();
  const coverage = args.includes("--coverage");
  if (args.some((arg) => arg.startsWith("--shard"))) throw new Error("Run the full suite or pass a test path");
  const seedArg = args.find((arg) => arg.startsWith("--seed="))?.slice(7);
  if (seedArg !== undefined && (!/^\d+$/.test(seedArg) || Number(seedArg) > 0xffffffff)) {
    throw new Error("Expected an unsigned 32-bit --seed=<number>");
  }
  const seed = seedArg !== undefined ? Number(seedArg) : args.includes("--randomize") ? 1783 : undefined;
  const paths = args.filter((arg) => !arg.startsWith("-"));
  const explicitFiles = paths.filter((path) => statSync(path).isFile());
  const roots = explicitFiles.length ? explicitFiles : paths;
  for (const root of roots.length ? roots : ["."]) collect(root, files);
  const base = args.find((arg) => arg.startsWith("--affected-base="));
  const selected = affectedTests(files, base);
  const queue = planGroups(selected, environment);
  if (!queue.length) throw new Error("No unit tests found");
  const options = args.filter((arg) => arg.startsWith("-") && !/^--(affected-base=|seed=|randomize$)/.test(arg));
  if (seed !== undefined) options.push("--randomize", `--seed=${seed}`);
  console.log(
    `Running ${selected.length} files in ${queue.length} processes, ${seed === undefined ? "default order" : "seed " + seed}`,
  );
  if (coverage) mkdirSync("test-output", { recursive: true });
  const failed = [];
  let next = 0;
  async function worker() {
    while (next < queue.length) {
      const group = queue[next++];
      const timeout = Math.max(...group.files.map(timeoutFor));
      const flags = [...options, "--timeout", String(timeout)];
      if (coverage) {
        const id = group.name.replaceAll("/", "__");
        flags.push("--reporter=junit", `--reporter-outfile=test-output/${id}.xml`, `--coverage-dir=coverage/${id}`);
      }
      if (!(await runGroup(group, flags, timeout * 3))) {
        failed.push(group.name);
        console.error(
          `Replay: bun run test:unit ${options.join(" ")} ${group.files.map((file) => JSON.stringify(file)).join(" ")}`,
        );
      }
    }
  }
  const total = queue.length;
  await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, worker));
  console.log(`${total - failed.length}/${total} processes passed`);
  if (failed.length) {
    console.error("Failed groups", failed.sort());
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  await runTests(process.argv.slice(2), environmentFor);
