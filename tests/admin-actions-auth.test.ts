import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** Every admin page directory's server actions must check permissions on the server. */
function actionFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return actionFiles(path);
    return /^actions\.tsx?$/.test(name) ? [path] : [];
  });
}

test("every exported admin server action authorizes before doing work", () => {
  const files = actionFiles("app/admin");
  assert.ok(files.length >= 8, "found the admin action files");
  for (const file of files) {
    const src = readFileSync(file, "utf8");
    assert.match(src, /^"use server";/, `${file} is a server-actions module`);
    const parts = src.split(/\nexport async function /).slice(1);
    for (const part of parts) {
      const name = part.slice(0, part.indexOf("("));
      // Body up to the next top-level declaration.
      const body = part.split(/\n(?:export |const |function |async function |type )/)[0];
      assert.match(body, /\b(authorize|requireStaff|requirePage)\(/, `${file}: ${name}() must call authorize()`);
    }
  }
});

test("admin layout requires admin access for every page", () => {
  const layout = readFileSync("app/admin/layout.tsx", "utf8");
  assert.match(layout, /requirePage\(\s*"admin\.access"/);
});
