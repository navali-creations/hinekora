import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";

const require = createRequire(import.meta.url);
const run = promisify(execFile);
const rebuildRequire = createRequire(require.resolve("@electron/rebuild"));
const gypRequire = createRequire(rebuildRequire.resolve("node-gyp"));
const tar = gypRequire("tar");
const gypBin = gypRequire.resolve("node-gyp/bin/node-gyp.js");

function optionalRequire(name, requiredPlatform) {
  try {
    return createRequire(require.resolve(name));
  } catch (error) {
    if (
      error.code !== "MODULE_NOT_FOUND" ||
      process.platform === requiredPlatform
    ) {
      throw error;
    }
    return null;
  }
}

const windowsRequire = optionalRequire("electron-winstaller", "win32");
const linuxRequire = optionalRequire("electron-installer-common", "linux");

async function workspace(t) {
  const root = await mkdtemp(path.join(tmpdir(), "hinekora-packaging-test-"));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 6 }));
  return root;
}

// These exercise the real consumers of our dependency overrides and patches.
for (const mode of ["callback", "promise", "sync"]) {
  test(`Squirrel temp cleanup supports ${mode} callers and literal paths`, {
    skip:
      !windowsRequire && "Windows installer is not installed on this platform",
  }, async (t) => {
    const root = await workspace(t);
    const temp = windowsRequire("temp").track();
    t.after(() => temp.cleanupSync());
    const affixes = { dir: root, prefix: "literal-[ab]-{x,y}-" };
    const dir = temp.mkdirSync(affixes);
    const file = temp.openSync(affixes);
    closeSync(file.fd);
    await mkdir(path.join(dir, "nested"));
    await writeFile(path.join(dir, "nested", "keep-until-cleanup"), "contents");
    const sibling = path.join(root, "untracked");
    await writeFile(sibling, "keep");

    const result =
      mode === "sync"
        ? temp.cleanupSync()
        : mode === "callback"
          ? await promisify(temp.cleanup)()
          : await temp.cleanup();

    assert.deepEqual(result, { files: 1, dirs: 1 });
    assert.equal(existsSync(dir), false);
    assert.equal(existsSync(file.path), false);
    assert.equal(await readFile(sibling, "utf8"), "keep");
  });
}

test("Squirrel reads package metadata from the upgraded ASAR format", {
  skip:
    !windowsRequire && "Windows installer is not installed on this platform",
}, async (t) => {
  const root = await workspace(t);
  const app = path.join(root, "app");
  await mkdir(app);
  const metadata = { name: "packaging-fixture", version: "1.0.0" };
  await writeFile(path.join(app, "package.json"), JSON.stringify(metadata));
  const asar = windowsRequire("@electron/asar");
  const archive = path.join(root, "app.asar");
  await asar.createPackage(app, archive);
  assert.deepEqual(
    JSON.parse(asar.extractFile(archive, "package.json")),
    metadata,
  );
});

test("Linux installers discover app resources, read ASAR metadata and move artifacts", {
  skip: !linuxRequire && "Linux installer is not installed on this platform",
}, async (t) => {
  const root = await workspace(t);
  const resources = path.join(root, "Hinekora.app", "Contents", "Resources");
  const app = path.join(resources, "app");
  await mkdir(app, { recursive: true });
  const metadata = { name: "packaging-fixture", version: "1.0.0" };
  await writeFile(path.join(app, "package.json"), JSON.stringify(metadata));
  const readMetadata = linuxRequire("./readmetadata");
  const options = { src: root, logger() {} };
  assert.deepEqual(await readMetadata(options), metadata);
  await linuxRequire("@electron/asar").createPackage(
    app,
    path.join(resources, "app.asar"),
  );
  await rm(app, { recursive: true, maxRetries: 6 });
  assert.deepEqual(await readMetadata(options), metadata);

  const source = path.join(root, "artifacts");
  const dest = path.join(root, "output");
  await mkdir(source);
  await writeFile(path.join(source, "hinekora.deb"), "installer");
  await writeFile(path.join(source, "unrelated.txt"), "keep");
  const Installer = linuxRequire("./installer");
  const installer = new Installer({});
  installer.packagePattern = `${source.replaceAll("\\", "/")}/*.deb`;
  installer.options = {
    dest,
    rename: (dir, basename) => path.join(dir, basename),
  };
  await installer.movePackage();
  assert.deepEqual(installer.options.packagePaths, [
    path.join(dest, "hinekora.deb"),
  ]);
  assert.equal(
    await readFile(installer.options.packagePaths[0], "utf8"),
    "installer",
  );
  assert.equal(existsSync(path.join(source, "hinekora.deb")), false);
  assert.equal(
    await readFile(path.join(source, "unrelated.txt"), "utf8"),
    "keep",
  );
});

for (const mode of ["download", "local archive", "invalid checksum"]) {
  test(`node-gyp extracts headers with tar 8: ${mode}`, {
    timeout: 20_000,
  }, async (t) => {
    const root = await workspace(t);
    const version = process.versions.node;
    const name = `node-v${version}`;
    const headers = path.join(root, name, "include", "node");
    await mkdir(headers, { recursive: true });
    await writeFile(path.join(headers, "node.h"), "// fixture header\n");
    await writeFile(path.join(headers, "common.gypi"), "{}\n");
    await writeFile(path.join(headers, "unwanted.txt"), "do not extract");
    const archiveName = `${name}-headers.tar.gz`;
    const archivePath = path.join(root, archiveName);
    await tar.create({ cwd: root, file: archivePath, gzip: true }, [name]);
    const archive = await readFile(archivePath);
    const library = Buffer.from("fixture node.lib");
    const checksum = (data) => createHash("sha256").update(data).digest("hex");
    const headerChecksum =
      mode === "invalid checksum" ? "0".repeat(64) : checksum(archive);
    const shasums = `${headerChecksum}  ${archiveName}\n${checksum(library)}  win-${process.arch}/node.lib\n`;
    const assets = new Map([
      [`/v${version}/${archiveName}`, archive],
      [`/v${version}/SHASUMS256.txt`, shasums],
      [`/v${version}/win-${process.arch}/node.lib`, library],
    ]);
    const server = createServer((request, response) => {
      const body = assets.get(request.url);
      response.writeHead(body === undefined ? 404 : 200);
      response.end(body);
    });
    t.after(async () => {
      server.closeAllConnections();
      await promisify(server.close.bind(server))();
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const devdir = path.join(root, "cache");
    const args = [
      gypBin,
      "install",
      `--target=${version}`,
      `--devdir=${devdir}`,
      `--dist-url=http://127.0.0.1:${server.address().port}`,
      ...(mode === "local archive" ? [`--tarball=${archivePath}`] : []),
    ];
    const install = run(process.execPath, args, { timeout: 15_000 });
    if (mode === "invalid checksum") {
      await assert.rejects(install, /local checksum .* not match remote/i);
      assert.equal(existsSync(path.join(devdir, version)), false);
    } else {
      await install;
      const installed = path.join(devdir, version, "include", "node");
      assert.equal(
        await readFile(path.join(installed, "node.h"), "utf8"),
        "// fixture header\n",
      );
      assert.equal(
        await readFile(path.join(installed, "common.gypi"), "utf8"),
        "{}\n",
      );
      assert.equal(existsSync(path.join(installed, "unwanted.txt")), false);
    }
  });
}
