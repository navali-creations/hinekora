// Run in private Xvfb, or use --portal in the isolated Wayland test harness.
// Only generated test windows are captured; physical desktop dialogs need testing.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire, stripTypeScriptTypes } from "node:module";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";

import { app, BrowserWindow } from "electron";

if (process.platform !== "linux")
  throw new Error("This test requires Linux and an isolated display session.");

const root = mkdtempSync(path.join(os.tmpdir(), "hinekora-aura-"));
app.setPath("userData", path.join(root, "profile"));
const handlerPath = path.join(root, "display-media.mjs");
writeFileSync(
  handlerPath,
  stripTypeScriptTypes(
    readFileSync(
      "main/modules/capture-preview/CapturePreview.display-media.ts",
      "utf8",
    ),
  ),
);
const {
  CapturePreviewDisplayMediaAuthorizer,
  registerCapturePreviewDisplayMediaHandler,
  pickSystemDisplayMediaSource,
} = await import(pathToFileURL(handlerPath).href);

async function startPortalRecording(previewWindow) {
  const require = createRequire(import.meta.url);
  const noobs = require("noobs-linux");
  const runtime = path.join(
    path.dirname(require.resolve("noobs-linux")),
    "dist",
  );
  let stopped = false;
  noobs.Init(runtime, root, (signal) => {
    if (signal.id === "stop") stopped = true;
  });
  try {
    noobs.SetBuffering(true, 5, 32);
    noobs.ResetVideoContext(30, 320, 180);
    noobs.SetRecordingCfg(root, "mp4");
    noobs.SetVideoEncoder("obs_x264", {
      preset: "ultrafast",
      rate_control: "CRF",
      crf: 28,
    });
    const source = noobs.CreateSource(
      "Generated portal capture",
      "pipewire-screen-capture-source",
      {},
    );
    noobs.AddSourceToScene(source);
    for (
      let attempt = 0;
      attempt < 100 && noobs.GetSourceCaptureState(source) === "pending";
      attempt++
    )
      await delay(50);
    assert.equal(
      noobs.GetSourceCaptureState(source),
      "ready",
      "OBS portal capture did not become ready",
    );
    const position = noobs.GetSourcePos(source);
    noobs.SetSourcePos(source, {
      x: 0,
      y: 0,
      scaleX: 320 / position.width,
      scaleY: 180 / position.height,
      cropLeft: 0,
      cropRight: 0,
      cropTop: 0,
      cropBottom: 0,
    });
    noobs.InitPreview(previewWindow.getNativeWindowHandle());
    for (const [width, height] of [
      [320, 180],
      [480, 270],
    ]) {
      noobs.ConfigurePreview(0, 0, width, height);
      noobs.ShowPreview();
      await delay(100);
      assert.deepEqual(noobs.GetPreviewInfo(), {
        canvasWidth: 320,
        canvasHeight: 180,
        previewWidth: width,
        previewHeight: height,
      });
      noobs.DisablePreview();
    }
    assert.equal(noobs.GetSourceCaptureState(source), "ready");
    console.log(
      "Native portal preview initialized, resized, disabled, and reopened",
    );
    noobs.StartBuffer();
    await delay(200);
    noobs.StartRecording(0);
  } catch (error) {
    console.error(
      readFileSync(
        path.join(root, `OBS-${new Date().toISOString().slice(0, 10)}.log`),
        "utf8",
      ).slice(-5000),
    );
    noobs.Shutdown();
    throw error;
  }
  return async () => {
    try {
      noobs.StopRecording();
      for (let attempt = 0; attempt < 100 && !stopped; attempt++)
        await delay(50);
      assert.ok(stopped, "OBS recording did not stop");
      const recording = noobs.GetLastRecording();
      const probe = JSON.parse(
        execFileSync(
          path.join(runtime, "bin/linux/ffprobe"),
          ["-v", "error", "-show_streams", "-of", "json", recording],
          { encoding: "utf8" },
        ),
      );
      assert.ok(
        probe.streams.some(
          (stream) =>
            stream.codec_name === "h264" &&
            stream.width === 320 &&
            stream.height === 180,
        ),
      );
      const pixel = execFileSync(path.join(runtime, "bin/linux/ffmpeg"), [
        "-v",
        "error",
        "-ss",
        "0.3",
        "-i",
        recording,
        "-frames:v",
        "1",
        "-vf",
        "scale=1:1,format=rgb24",
        "-f",
        "rawvideo",
        "pipe:1",
      ]);
      assert.equal(pixel.length, 3);
      assert.ok(
        pixel[1] < 100 && pixel[2] > 40 && pixel[2] < 120,
        `OBS recording missed the generated source colors: ${[...pixel]}`,
      );
      console.log("Concurrent OBS portal recording passed");
    } finally {
      noobs.Shutdown();
    }
  };
}

async function main() {
  await app.whenReady();
  const mainWindow = new BrowserWindow({ width: 320, height: 200 });
  const generated = new BrowserWindow({
    width: 480,
    height: 320,
    webPreferences: { backgroundThrottling: false },
  });
  const aura = new BrowserWindow({
    width: 320,
    height: 200,
    webPreferences: {
      backgroundThrottling: false,
      contextIsolation: true,
      sandbox: true,
    },
  });
  const emptyPath = path.join(root, "overlay.html");
  const sourcePath = path.join(root, "generated.html");
  writeFileSync(emptyPath, "<title>Aura overlay</title>");
  writeFileSync(
    sourcePath,
    `<title>Generated aura source</title>
      <body style="margin:0;background:rgb(120,50,80)"><script>
      let color = 30;
      setInterval(() => {
        color = (color + 17) % 220 + 20;
        document.body.style.background = 'rgb(' + color + ',50,80)';
      }, 50);
      </script>`,
  );
  await mainWindow.loadFile(emptyPath);
  await generated.loadFile(sourcePath);
  await aura.loadFile(emptyPath);
  generated.focus();
  const finishRecording = process.argv.includes("--portal")
    ? await startPortalRecording(mainWindow)
    : null;
  const authorizer = new CapturePreviewDisplayMediaAuthorizer();
  authorizer.replaceAvailableSources([
    { id: "portal:desktop", name: "System picker" },
  ]);
  // Xvfb has no Wayland picker. Supply this test's window through the same
  // permission handler used after a real desktop's selection.
  registerCapturePreviewDisplayMediaHandler(
    authorizer,
    undefined,
    process.argv.includes("--portal")
      ? pickSystemDisplayMediaSource
      : async () => ({
          id: generated.getMediaSourceId(),
          name: "Generated aura source",
        }),
  );
  const frame = aura.webContents.mainFrame;
  assert.ok(
    authorizer.prepare(frame.processId, frame.routingId, "portal:desktop"),
  );
  await aura.webContents.executeJavaScript(
    `(async () => {
    const stream = await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});
    const video = document.createElement('video');
    video.muted = true;
    video.srcObject = stream;
    document.body.append(video);
    await video.play();
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 40;
    document.body.append(canvas);
    const context = canvas.getContext('2d');
    window.auraFrames = 0;
    const draw = () => {
      context.drawImage(video, 40, 80, 160, 40, 0, 0, 160, 40);
      window.auraFrames++;
      video.requestVideoFrameCallback(draw);
    };
    video.requestVideoFrameCallback(draw);
    window.readAura = () => ({
      frames: window.auraFrames,
      pixel: Array.from(context.getImageData(80, 20, 1, 1).data)
    });
  })()`,
    true,
  );
  const sample = () => aura.webContents.executeJavaScript("window.readAura()");
  generated.focus();
  let before;
  for (let attempt = 0; attempt < 50; attempt++) {
    await delay(100);
    before = await sample();
    if (
      before.frames > 2 &&
      before.pixel[1] < 100 &&
      before.pixel[2] > 50 &&
      before.pixel[2] < 110
    )
      break;
  }
  assert.ok(before.frames > 2, "live aura did not receive frames");
  assert.ok(
    before.pixel[1] < 100 && before.pixel[2] > 50 && before.pixel[2] < 110,
    "aura did not receive the generated source colors",
  );
  assert.equal(before.pixel[3], 255, "cropped aura remained transparent");
  mainWindow.hide();
  aura.setIgnoreMouseEvents(true);
  generated.focus();
  let after;
  for (let attempt = 0; attempt < 20; attempt++) {
    await delay(100);
    after = await sample();
    if (after.frames > before.frames + 2 && after.pixel[0] !== before.pixel[0])
      break;
  }
  assert.ok(
    after.frames > before.frames + 2,
    "locked aura stopped receiving frames",
  );
  assert.notDeepEqual(
    after.pixel,
    before.pixel,
    "locked aura crop stopped updating",
  );
  console.log(
    JSON.stringify({ result: "Linux live aura capture passed", before, after }),
  );
  await aura.webContents.executeJavaScript(
    "document.querySelector('video').srcObject.getTracks().forEach(track => track.stop())",
  );
  await finishRecording?.();
  for (const window of [aura, generated, mainWindow]) window.destroy();
}

main().then(
  () => app.quit(),
  (error) => {
    console.error(error, error?.name, error?.message);
    app.exit(1);
  },
);
