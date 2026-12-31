/**
 * formal/ のモデルをまとめて検査する（使い方は README.md）。
 *
 *   node formal/run.mjs quint simulate   無作為な実行（証明ではない）
 *   node formal/run.mjs quint tlc        TLC ですべての状態を調べる
 *   node formal/run.mjs alloy            範囲内のすべての場合を調べる
 *
 * checks.json の expect（quint）と check ... expect（alloy）のとおりなら成功。
 * 0.0.6 の実装やわざと壊した版で反例が見つからないときも失敗にする（検査が働いていることを確かめるため）。
 * 環境変数: QUINT（quint のパス）、ALLOY_JAR（alloy の jar）、MODEL（ファイル名で絞り込む）、
 *           SAMPLES・STEPS（simulate の試行回数・1回の手順の数）、JOBS（同時に動かす数）
 */
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const { quint, alloy } = JSON.parse(readFileSync(path.join(root, "checks.json"), "utf8"));
const [tool, mode = "simulate"] = process.argv.slice(2);
const only = process.env.MODEL ?? "";

const run = (command, args, cwd) =>
  new Promise((resolve) => {
    execFile(command, args, { cwd, maxBuffer: 1 << 28 }, (error, stdout, stderr) => {
      resolve({ code: error ? (error.code ?? 1) : 0, output: `${stdout}\n${stderr}` });
    });
  });

async function checkQuint({ file, main, invariant, expect }) {
  const args =
    mode === "tlc"
      ? ["verify", "--backend", "tlc", "--main", main, "--invariant", invariant, file]
      : [
          ...["run", "--backend", "typescript", "--main", main, "--invariant", invariant],
          ...["--max-samples", process.env.SAMPLES ?? "10000"],
          ...["--max-steps", process.env.STEPS ?? "25", "--verbosity", "1", file],
        ];
  const { output } = await run(process.env.QUINT ?? "quint", args, path.join(root, "quint"));
  const actual = output.includes("[violation]")
    ? "violation"
    : output.includes("[ok]")
      ? "ok"
      : "error";
  const states = /([\d,]+) distinct states found/.exec(output)?.[1];
  const detail = states
    ? `${states} states`
    : (/\[(?:ok|violation)\][^\n]*/.exec(output)?.[0] ?? "");
  return [{ name: `${main}.${invariant}`, expect, actual, detail, output }];
}

async function checkAlloy(file) {
  const out = mkdtempSync(path.join(tmpdir(), "alloy-"));
  const { output } = await run(
    "java",
    [
      "-jar",
      process.env.ALLOY_JAR ?? "alloy.jar",
      "exec",
      "-f",
      "-o",
      out,
      path.join(root, "alloy", file),
    ],
    out
  );
  const expected = [
    ...readFileSync(path.join(root, "alloy", file), "utf8").matchAll(
      /^(check|run)\s+(\w+)[\s\S]*?expect\s+([01])/gm
    ),
  ];
  return expected.map(([, kind, name, expect]) => {
    const found = new RegExp(`${kind}\\s+${name}\\s.*?\\b(UNSAT|SAT)\\b`).exec(output)?.[1];
    return {
      name: `${file} ${kind} ${name}`,
      expect: expect === "1" ? "SAT" : "UNSAT",
      actual: found ?? "error",
      detail: "",
      output,
    };
  });
}

const tasks = (
  tool === "quint"
    ? quint.filter((c) => c.file.includes(only)).map((c) => () => checkQuint(c))
    : alloy.filter((f) => f.includes(only)).map((f) => () => checkAlloy(f))
).entries();
let failed = 0;
const worker = async () => {
  for (const [, task] of tasks) {
    for (const { name, expect, actual, detail, output } of await task()) {
      const ok = expect === actual;
      console.log(`${ok ? "PASS" : "FAIL"} ${name}: ${actual} (expected ${expect}) ${detail}`);
      if (!ok) {
        failed += 1;
        console.log(output.split("\n").slice(-60).join("\n"));
      }
    }
  }
};
const jobs = Number(process.env.JOBS ?? Math.max(1, Math.min(4, availableParallelism() - 1)));
await Promise.all(Array.from({ length: jobs }, worker));
console.log(
  failed === 0 ? "すべて期待どおりです" : `期待と違う結果が ${String(failed)} 件あります`
);
process.exitCode = failed === 0 ? 0 : 1;
