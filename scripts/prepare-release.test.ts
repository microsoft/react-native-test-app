import assert from "node:assert/strict";
import { execFileSync, execSync } from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { test } from "node:test";

test("prepare an npm release from conventional commits", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rnta release-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const cwd = path.join(dir, "repo");
  const script = path.resolve(import.meta.dirname, "prepare-release.ts");
  const app = path.join(cwd, "packages/app");

  function git(...args: string[]) {
    return execFileSync("git", args, { cwd, encoding: "utf-8" }).trim();
  }

  function prepare(output: string) {
    execFileSync(process.execPath, [script, output], {
      cwd,
      env: { ...process.env, NX_DAEMON: "false" },
      stdio: "pipe",
    });
  }

  function filesIn(tarball: string) {
    return execFileSync("tar", ["-tf", tarball], { encoding: "utf-8" })
      .trim()
      .split("\n")
      .sort();
  }

  // Use the real workspace configuration and package, but isolated refs.
  execFileSync("git", ["checkout-index", "--all", `--prefix=${cwd}/`]);
  git("init", "-q");
  git(
    "remote",
    "add",
    "origin",
    "https://github.com/microsoft/react-native-test-app.git"
  );
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.com");
  git("config", "commit.gpgSign", "false");
  git("config", "tag.gpgSign", "false");
  git("add", "-f", ".");
  git("commit", "-qm", "chore: baseline");
  git("tag", "1.2.3");
  fs.symlinkSync(
    path.resolve("node_modules"),
    path.join(dir, "node_modules"),
    "junction"
  );

  // Compare the staged archive against the normal in-workspace npm pack.
  const original = execSync("npm pack --silent --pack-destination ../../..", {
    cwd: app,
    encoding: "utf-8",
  });
  const expectedFiles = filesIn(path.join(dir, original.trim()));

  for (const [message, version] of [
    ["chore: update docs", null],
    ["fix: correct a typo", "1.2.4"],
    ["feat: add a platform", "1.3.0"],
    ["feat!: remove a platform", "2.0.0"],
  ] as const) {
    await t.test(message, () => {
      // Exercise both Git for Windows defaults and explicit native CRLF.
      git("config", "core.autocrlf", String(version === "1.3.0"));
      git("config", "core.eol", version === "2.0.0" ? "crlf" : "lf");
      fs.appendFileSync(path.join(app, "README.md"), `\n${message}\n`);
      git("commit", "-qam", message);
      const sha = git("rev-parse", "HEAD");
      const output = path.join(dir, version ?? "noop");
      prepare(output);
      assert.equal(git("rev-parse", "HEAD"), sha);
      assert.equal(git("tag"), "1.2.3");
      assert.equal(git("status", "--porcelain"), "");
      if (!version) {
        assert(!fs.existsSync(output));
        return;
      }

      const name = "react-native-test-app";
      const filename = `${name}-${version}.tgz`;
      const tarballs = path.join(output, "NpmPackedTarballs");
      const metadata = path.join(output, "ReleaseMetadata");
      assert.deepEqual(fs.readdirSync(tarballs), [filename]);
      const file = path.join(tarballs, filename);
      const digest = createHash("sha512")
        .update(fs.readFileSync(file))
        .digest("base64");
      assert.deepEqual(
        JSON.parse(
          fs.readFileSync(path.join(metadata, "release.json"), "utf-8")
        ),
        {
          name,
          version,
          previousTag: "1.2.3",
          sha,
          filename,
          integrity: `sha512-${digest}`,
        }
      );
      const notes = fs.readFileSync(
        path.join(metadata, "release-notes.md"),
        "utf-8"
      );
      assert(notes.includes(message.split(": ")[1]));
      assert.deepEqual(filesIn(file), expectedFiles);
      for (const [wrapper, eol] of [
        ["gradlew", "\n"],
        ["gradlew.bat", "\r\n"],
      ]) {
        const contents = execFileSync(
          "tar",
          ["-xOf", file, `package/example/android/${wrapper}`],
          { encoding: "utf-8" }
        );
        assert.equal(contents, contents.replaceAll(/\r?\n/g, eol), wrapper);
      }
    });
  }

  await t.test("failed packing leaves no release artifacts", () => {
    git("rm", "-q", "packages/app/example/.gitignore");
    git("commit", "-qm", "fix: break the prepack hook");
    const output = path.join(dir, "failure");
    assert.throws(() => prepare(output), /npm pack/);
    assert(!fs.existsSync(output));
    assert.equal(git("status", "--porcelain"), "");
  });
});
