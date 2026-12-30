import assert from "node:assert/strict";
import { execFileSync, execSync } from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { releaseChangelog, releaseVersion } from "nx/release";
import { writeJSONFile } from "../packages/app/scripts/utils/filesystem.mjs";

const name = "react-native-test-app";
const options = {
  dryRun: true,
  stageChanges: false,
  gitCommit: false,
  gitTag: false,
  gitPush: false,
};

function pack(dir: string, sha: string, version: string) {
  // Run the pack hooks on the committed files, not the contributor's checkout.
  const archive = path.join(dir, "app.tar");
  const cwd = path.join(dir, "app");
  fs.mkdirSync(cwd);
  // Keep root .gitattributes (notably CRLF for *.bat) and use the same
  // default line endings as the Linux publisher regardless of local Git settings.
  execFileSync("git", [
    "-c",
    "core.autocrlf=false",
    "-c",
    "core.eol=lf",
    "archive",
    "-o",
    archive,
    sha,
    "packages/app",
  ]);
  // npm omits symlinks. Don't require privileges to extract them on Windows.
  const links = execFileSync("git", ["ls-tree", "-rz", sha, "packages/app"], {
    encoding: "utf-8",
  })
    .split("\0")
    .filter((entry) => entry.startsWith("120000 "))
    .map((entry) => `--exclude=${entry.slice(entry.indexOf("\t") + 1)}`);
  execFileSync("tar", [
    "-xf",
    archive,
    "-C",
    cwd,
    "--strip-components=2",
    ...links,
  ]);

  const manifest = path.join(cwd, "package.json");
  const pkg = JSON.parse(fs.readFileSync(manifest, "utf-8"));
  assert.equal(pkg.name, name);
  writeJSONFile(manifest, { ...pkg, version });

  const tarballs = path.join(dir, "output", "NpmPackedTarballs");
  fs.mkdirSync(tarballs, { recursive: true });
  const stdout = execSync(
    "npm pack --json --pack-destination ../output/NpmPackedTarballs",
    { cwd, encoding: "utf-8" }
  );
  // npm 12 keys results by package name rather than array index.
  const [packed] = Object.values<{ filename: string; integrity: string }>(
    JSON.parse(stdout)
  );
  const filename = `${name}-${version}.tgz`;
  assert.equal(packed.filename, filename);
  assert.deepEqual(fs.readdirSync(tarballs), [filename]);
  const file = path.join(tarballs, filename);
  const digest = createHash("sha512")
    .update(fs.readFileSync(file))
    .digest("base64");
  assert.equal(packed.integrity, `sha512-${digest}`);
  const contents = execFileSync("tar", ["-xOf", file, "package/package.json"], {
    encoding: "utf-8",
  });
  const actual = JSON.parse(contents);
  assert.equal(actual.name, name);
  assert.equal(actual.version, version);
  return { filename, integrity: packed.integrity };
}

async function prepareRelease(output: string) {
  assert(!fs.existsSync(output), `Output path already exists: ${output}`);
  const sha = execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf-8",
  }).trim();
  const { projectsVersionData, releaseGraph } = await releaseVersion(options);
  const { currentVersion: previousTag, newVersion: version } =
    projectsVersionData[name];
  if (version === null) {
    console.log("No release to prepare.");
    return;
  }

  const { projectChangelogs } = await releaseChangelog({
    ...options,
    releaseGraph,
    versionData: projectsVersionData,
    version,
    createRelease: false,
  });
  const notes = projectChangelogs?.[name]?.contents;
  assert(notes, `Missing release notes for ${name}@${version}`);

  // Expose both artifacts together only after the tarball passes validation.
  const dir = fs.mkdtempSync(`${output}-`);
  try {
    const tarball = pack(dir, sha, version);
    const metadata = path.join(dir, "output", "ReleaseMetadata");
    fs.mkdirSync(metadata);
    writeJSONFile(path.join(metadata, "release.json"), {
      name,
      version,
      previousTag,
      sha,
      ...tarball,
    });
    fs.writeFileSync(path.join(metadata, "release-notes.md"), notes);
    fs.renameSync(path.join(dir, "output"), output);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const output = process.argv[2];
assert(output, "Usage: node --run prepare-release -- <new-output-directory>");
await prepareRelease(path.resolve(output));
