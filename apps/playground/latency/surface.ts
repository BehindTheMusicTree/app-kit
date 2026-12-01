import { expect, type Browser, type Page, type TestInfo } from "@playwright/test";
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import type { GenreTreeNode } from "@behindthemusictree/genre-tree-view";

export const sha256 = (data: string) => createHash("sha256").update(data).digest("hex");
export type Consumer = "app-kit" | "standalone";
const trace = process.env.DRAG_DIAGNOSTIC_TRACE;
if (trace !== undefined && trace !== "0" && trace !== "1") throw new Error("DRAG_DIAGNOSTIC_TRACE must be 0 or 1");
const promoteStage = process.env.DRAG_DIAGNOSTIC_PROMOTE_STAGE;
if (promoteStage !== undefined && promoteStage !== "0" && promoteStage !== "1") throw new Error("DRAG_DIAGNOSTIC_PROMOTE_STAGE must be 0 or 1");
type Point = { x: number; y: number };
type Sample = Point & { at: number; k: number };
type Input = Point & { type: string; at: number; buttons: number; eventTimestamp?: number };
type Injection = { start: number; end: number; requestedMs: number };
type Gesture = { initial: Sample; final?: Sample; events: Input[]; samples: Sample[]; injections: Injection[] };
type Probe = Gesture & { stop: () => void };
declare global {
  interface Window {
    __dragRendererNodes?: GenreTreeNode[];
    __dragProbe?: Probe;
  }
}
type Frame = {
  data: string;
  arrivalEpochMs: number;
  metadata: { timestamp?: number; deviceWidth: number; deviceHeight: number };
};
type Position = { at: number; point: (Point & { count: number }) | null };
type PreparedFrame = { at: number; expected: Point; shade: number; gesture: number };
type DecodedPosition = Position & { preparationShade: number };

function assertPreparedFrame(prepared: PreparedFrame, frame: DecodedPosition | undefined, now: number) {
  const diagnostic = JSON.stringify({ ...prepared, observed: frame ?? null, ageMs: frame ? now - frame.at : null });
  expect(frame?.at, diagnostic).toBeGreaterThanOrEqual(prepared.at);
  expect(frame?.point, diagnostic).toBeTruthy();
  expect(Math.abs(frame!.preparationShade - prepared.shade), diagnostic).toBeLessThan(30);
  expect(Math.abs(frame!.point!.x - prepared.expected.x), diagnostic).toBeLessThan(1.5);
  expect(Math.abs(frame!.point!.y - prepared.expected.y), diagnostic).toBeLessThan(1.5);
}
export type Capture = {
  consumer: Consumer; dose: number; observe: boolean; browser: string;
  preparation: { viewport: Point & { width: number; height: number }; initial: Sample; dots: number; nodes: string };
  gestures: Gesture[]; positions: Position[]; latencies: number[]; clickLatencies: number[]; inputGaps: number[]; transforms: (number | null)[]; tracking: { at: number; lagPx: number }[][];
};

export async function capture(
  browser: Browser, baseURL: string, consumer: Consumer, dose: number, observe: boolean,
  installRoutes: (page: Page, consumer: Consumer) => Promise<void>, info: TestInfo,
): Promise<Capture> {
  const context = await browser.newContext({ viewport: { width: 1200, height: 814 }, deviceScaleFactor: 1, serviceWorkers: "block" });
  const page = await context.newPage();
  const errors: string[] = [];
  const frames: Frame[] = [];
  const gestures: Gesture[] = [];
  const preparations: PreparedFrame[] = [];
  const dispatches: { gesture: number; step: number; sentEpochMs: number; acknowledgedEpochMs?: number }[] = [];
  const clocks: { sentEpochMs: number; receivedEpochMs: number; page: { epochMs: number; timeOrigin: number; now: number } }[] = [];
  let marker: Point & { timeOrigin: number } | undefined;
  try {
    page.on("pageerror", error => errors.push(error.message));
    page.on("requestfailed", request => errors.push(`Failed request: ${request.url()} ${request.failure()?.errorText}`));
    page.on("response", response => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    await installRoutes(page, consumer);
    if (consumer === "standalone") await page.addInitScript(() => {
      document.addEventListener("DOMContentLoaded", () => {
        document.body.style.margin = "0";
        document.getElementById("root")!.style.cssText = "position:absolute;left:24px;top:206px;width:1152px;height:584px";
      });
    });
    await page.goto(`${baseURL}/${consumer === "standalone" ? "drag-standalone.html" : ""}`);
    await page.locator('.gtv-wheel-container[aria-busy="false"]').waitFor();
    // Experiment (#593): composite the wheel content, a static child of the moving stage wrapper, before
    // the gesture, so the wrapper promoted at drag start has no content left to rasterize.
    if (promoteStage === "1") await page.addStyleTag({ content: ".gtv-wheel-stage { will-change: transform; }" });
    await page.waitForTimeout(1500);
    const preparation = await page.evaluate(() => {
      const viewport = document.querySelector<HTMLElement>(".gtv-wheel-container")!;
      const stage = viewport.firstElementChild!;
      const r = viewport.getBoundingClientRect();
      const m = new DOMMatrixReadOnly(getComputedStyle(stage).transform);
      if (!window.__dragRendererNodes) throw new Error("Missing diagnostic renderer-input hook");
      return { viewport: { x: r.x, y: r.y, width: r.width, height: r.height },
        initial: { x: m.e, y: m.f, k: m.a, at: performance.now() },
        dots: viewport.querySelectorAll(".gtv-node-dot").length, nodes: JSON.stringify(window.__dragRendererNodes) };
    });
    expect(preparation.viewport).toEqual({ x: 24, y: 206, width: 1152, height: 584 });
    expect(preparation.dots).toBe(1720);
    marker = await page.evaluate(() => {
      const patch = document.createElement("div");
      patch.id = "drag-preparation-patch";
      patch.style.cssText = "position:fixed;left:0;top:0;width:16px;height:16px;pointer-events:none;z-index:2147483647";
      document.body.append(patch);
      const viewport = document.querySelector(".gtv-wheel-container")!;
      const stage = viewport.firstElementChild!;
      const r = viewport.getBoundingClientRect();
      const m = new DOMMatrixReadOnly(getComputedStyle(stage).transform);
      const element = document.createElement("div");
      element.id = "drag-surface-marker";
      element.style.cssText = `position:absolute;background:rgb(255,0,255);pointer-events:none;z-index:99999;left:0;top:0;width:${16 / m.a}px;height:${16 / m.a}px`;
      stage.append(element);
      const box = element.getBoundingClientRect();
      const x = r.x + 100, y = r.y + 100;
      element.style.left = `${(x - box.x) / m.a}px`;
      element.style.top = `${(y - box.y) / m.a}px`;
      return { x, y, timeOrigin: performance.timeOrigin };
    });
    const cdp = await context.newCDPSession(page);
    cdp.on("Page.screencastFrame", frame => {
      frames.push({ data: frame.data, metadata: frame.metadata, arrivalEpochMs: performance.timeOrigin + performance.now() });
      void cdp.send("Page.screencastFrameAck", { sessionId: frame.sessionId }).catch(error => errors.push(String(error)));
    });
    if (trace === "1") {
      await cdp.send("Tracing.start", {
        categories: "devtools.timeline,blink.user_timing,input,cc,viz,benchmark,gpu",
        transferMode: "ReturnAsStream",
      });
      await page.evaluate(() => console.timeStamp(`probe-epoch:${performance.timeOrigin + performance.now()}`));
    }
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: 50, everyNthFrame: 1 });
    // No preparatory pan or zoom: the first gesture is the cold drag.
    for (let index = 0; index < 3; index++) {
      const origin = await page.evaluate(() => {
        const viewport = document.querySelector(".gtv-wheel-container")!;
        const r = viewport.getBoundingClientRect();
        for (let y = r.y + 40; y < r.bottom - 40; y += 20) {
          for (let x = r.x + 40; x < r.right - 200; x += 20) {
            const hit = document.elementFromPoint(x, y);
            if (hit && viewport.contains(hit) && !hit.closest("g.node,button,foreignObject,.gtv-wheel-chip")) return { x, y };
          }
        }
        throw new Error("No background drag origin");
      });
      await page.mouse.move(origin.x, origin.y);
      await page.evaluate(({ dose, observe }) => {
        const stage = document.querySelector(".gtv-wheel-container")!.firstElementChild!;
        const read = (): Sample => {
          const m = new DOMMatrixReadOnly(getComputedStyle(stage).transform);
          return { at: performance.now(), x: m.e, y: m.f, k: m.a };
        };
        let armed = false, running = true;
        const data: Probe = { initial: read(), events: [], samples: [], injections: [], stop: () => {} };
        const record = (event: PointerEvent) => {
          data.events.push({ type: event.type, at: performance.now(), x: event.clientX, y: event.clientY, buttons: event.buttons, eventTimestamp: event.timeStamp });
          if (event.type === "pointerdown") armed = true;
          if (event.type === "pointermove" && armed && event.buttons === 1) {
            armed = false;
            const start = performance.now();
            while (performance.now() - start < dose) { /* Known blocking control. */ }
            data.injections.push({ start, end: performance.now(), requestedMs: dose });
          }
        };
        const types = ["pointerdown", "pointermove", "pointerup"] as const;
        types.forEach(type => window.addEventListener(type, record, true));
        data.stop = () => { running = false; types.forEach(type => window.removeEventListener(type, record, true)); };
        const frame = () => { if (!running) return; data.samples.push(read()); requestAnimationFrame(frame); };
        if (observe) requestAnimationFrame(frame);
        window.__dragProbe = data;
      }, { dose, observe });
      // An idle screencast can retain a frame from the previous drag. Invalidate a
      // stationary region and verify a new surface observation before pressing.
      const shade = [0, 128, 255][index];
      const prepared = await page.evaluate(shade => {
        const element = document.getElementById("drag-preparation-patch")!;
        const at = performance.now();
        element.style.backgroundColor = `rgb(${shade},${shade},${shade})`;
        return { at, initial: window.__dragProbe!.initial };
      }, shade);
      const expected = {
        x: marker.x + 8 + prepared.initial.x - preparation.initial.x,
        y: marker.y + 8 + prepared.initial.y - preparation.initial.y,
      };
      const reference = { at: prepared.at, expected, shade, gesture: index + 1 };
      preparations.push(reference);
      await expect(async () => {
        // Metal can deliver an older surface after a newer one; arrival order is not surface order.
        const newest = frames.reduce<Frame | undefined>((best, frame) =>
          !best || Number(frame.metadata.timestamp) > Number(best.metadata.timestamp) ? frame : best, undefined);
        const [latest] = await decodeFrames(page, newest ? [newest] : [], marker!);
        assertPreparedFrame(reference, latest, await page.evaluate(() => performance.now()));
      }).toPass({ timeout: 5000 });
      const sentEpochMs = performance.timeOrigin + performance.now();
      const clock = await page.evaluate(() => ({ epochMs: Date.now(), timeOrigin: performance.timeOrigin, now: performance.now() }));
      clocks.push({ sentEpochMs, receivedEpochMs: performance.timeOrigin + performance.now(), page: clock });
      await page.mouse.down();
      // Send the drag immediately after the press; only hold afterward to observe its response.
      const pending: Promise<unknown>[] = [];
      const started = performance.now();
      for (let step = 1; step <= 60; step++) {
        const wait = started + (step - 1) * 16 - performance.now();
        if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
        // Do not await dispatch: a blocked renderer must not throttle the input producer.
        const dispatch = { gesture: index, step, sentEpochMs: performance.timeOrigin + performance.now(), acknowledgedEpochMs: undefined as number | undefined };
        dispatches.push(dispatch);
        pending.push(cdp.send("Input.dispatchMouseEvent", {
          type: "mouseMoved", x: origin.x + step * 80 / 60,
          y: origin.y + step * 10 / 60, button: "left", buttons: 1,
        }).then(() => { dispatch.acknowledgedEpochMs = performance.timeOrigin + performance.now(); }));
      }
      await Promise.all(pending);
      await page.waitForTimeout(1000);
      await page.mouse.up();
      await page.waitForTimeout(150);
      gestures.push(await page.evaluate(() => {
        const data = window.__dragProbe!;
        data.stop();
        const m = new DOMMatrixReadOnly(getComputedStyle(document.querySelector(".gtv-wheel-container")!.firstElementChild!).transform);
        return { initial: data.initial, final: { at: performance.now(), x: m.e, y: m.f, k: m.a },
          events: data.events, samples: data.samples, injections: data.injections };
      }));
    }
    await cdp.send("Page.stopScreencast");
    if (trace === "1") {
      const completed = new Promise<{ stream?: string }>(resolve => cdp.once("Tracing.tracingComplete", resolve));
      await cdp.send("Tracing.end");
      const { stream } = await completed;
      if (!stream) throw new Error("Missing rendering trace stream");
      const chunks: Buffer[] = [];
      try {
        for (;;) {
          const chunk = await cdp.send("IO.read", { handle: stream });
          chunks.push(Buffer.from(chunk.data, chunk.base64Encoded ? "base64" : "utf8"));
          if (chunk.eof) break;
        }
      } finally { await cdp.send("IO.close", { handle: stream }); }
      await writeFile(info.outputPath("render-trace.json.gz"), gzipSync(Buffer.concat(chunks)));
    }
    const positions = await decodeFrames(page, frames, marker);
    await writeFile(info.outputPath("observations.json"), JSON.stringify({ preparation, positions }, null, 2));
    const { latencies, clickLatencies, inputGaps, transforms, tracking } = analyze(gestures, positions, dose);
    for (const [index, gesture] of gestures.entries()) {
      const moveAt = gesture.events[1].at;
      const before = positions.filter(frame => frame.at < moveAt && frame.point).at(-1);
      assertPreparedFrame(preparations[index], before, moveAt);
    }
    expect(errors, "Browser runtime errors").toEqual([]);
    const result = { consumer, dose, observe, browser: browser.version(), preparation, gestures, positions, latencies, clickLatencies, inputGaps, transforms, tracking };
    await writeFile(info.outputPath("capture.json"), JSON.stringify(result, null, 2));
    return result;
  } finally {
    await writeFile(info.outputPath("raw-frames.json.gz"), gzipSync(JSON.stringify({ marker, frames })));
    await writeFile(info.outputPath("events.json"), JSON.stringify({ preparations, gestures, errors, clocks, hostTimeOrigin: performance.timeOrigin, dispatches }));
    await context.close();
  }
}

async function decodeFrames(page: Page, frames: Frame[], marker: Point & { timeOrigin: number }): Promise<DecodedPosition[]> {
  const positions: DecodedPosition[] = [];
  for (const frame of [...frames].sort((a, b) => Number(a.metadata.timestamp) - Number(b.metadata.timestamp))) {
    const at = Number(frame.metadata.timestamp) * 1000 - marker.timeOrigin;
    expect(Number.isFinite(at), "Missing surface timestamp").toBe(true);
    if (positions.length) expect(at, "Surface timestamps must not decrease").toBeGreaterThanOrEqual(positions.at(-1)!.at);
    const observation = await page.evaluate(async ({ data, metadata }) => {
      const bitmap = new Image();
      bitmap.src = `data:image/jpeg;base64,${data}`;
      await bitmap.decode();
      if (Math.abs(bitmap.width / metadata.deviceWidth - bitmap.height / metadata.deviceHeight) > 0.01) throw new Error("Capture aspect mismatch");
      const canvas = document.createElement("canvas");
      canvas.width = metadata.deviceWidth; canvas.height = metadata.deviceHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const { data: pixels, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, count = 0;
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        if (pixels[i] > 230 && pixels[i + 1] < 30 && pixels[i + 2] > 230) {
          minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); count++;
        }
      }
      const preparationShade = pixels[(8 * width + 8) * 4];
      if (count < 100) return { point: null, preparationShade };
      if (count > 320 || maxX - minX > 20 || maxY - minY > 20) throw new Error("Ambiguous surface marker");
      const x = (minX + maxX + 1) / 2, y = (minY + maxY + 1) / 2;
      return { point: { x, y, count }, preparationShade };
    }, frame);
    positions.push({ at, ...observation });
  }
  return positions;
}

export function analyze(gestures: Gesture[], positions: Position[], dose: number) {
  const transforms: (number | null)[] = [];
  const clickLatencies: number[] = [];
  const inputGaps: number[] = [];
  const tracking: { at: number; lagPx: number }[][] = [];
  const latencies = gestures.map((gesture) => {
    const down = gesture.events[0], up = gesture.events.at(-1)!;
    const moves = gesture.events.slice(1, -1);
    expect(down.type).toBe("pointerdown");
    expect(up.type).toBe("pointerup");
    expect(moves.length).toBeGreaterThan(0);
    expect(moves.every(event => event.type === "pointermove")).toBe(true);
    const move = moves[0], last = moves.at(-1)!;
    expect(last.x - down.x).toBeCloseTo(80, 1);
    expect(last.y - down.y).toBeCloseTo(10, 1);
    expect(gesture.final, "Missing final transform").toBeDefined();
    expect(gesture.final!.x - gesture.initial.x).toBeCloseTo(80, 0);
    expect(gesture.final!.y - gesture.initial.y).toBeCloseTo(10, 0);
    expect(gesture.final!.k).toBeCloseTo(gesture.initial.k, 6);
    expect(down.buttons === 1 && moves.every(event => event.buttons === 1) && up.buttons === 0).toBe(true);
    for (let index = 1; index < gesture.events.length; index++) expect(gesture.events[index].at).toBeGreaterThanOrEqual(gesture.events[index - 1].at);
    expect(gesture.injections).toHaveLength(1);
    const injection = gesture.injections[0];
    expect(injection.requestedMs).toBe(dose);
    expect(injection.start).toBeGreaterThanOrEqual(move.at);
    expect(injection.end - injection.start).toBeGreaterThanOrEqual(dose);
    expect(injection.end - injection.start).toBeLessThan(dose + 1000);
    const before = positions.filter(frame => frame.at < move.at && frame.point).at(-1);
    expect(before, "Missing stationary pre-input marker frame").toBeDefined();
    const prior = positions.filter(frame => frame.at <= down.at && frame.point).at(-1);
    expect(prior, "Missing pre-down marker frame").toBeDefined();
    expect(Math.hypot(prior!.point!.x - before!.point!.x, prior!.point!.y - before!.point!.y)).toBeLessThan(1.5);
    const moved = positions.find(frame => frame.at >= move.at && frame.at <= up.at && frame.point &&
      Math.hypot(frame.point.x - before!.point!.x, frame.point.y - before!.point!.y) > 1.5);
    expect(moved, "Missing moved surface observation").toBeDefined();
    tracking.push(positions.filter(frame => frame.point && frame.at >= move.at && frame.at <= up.at).map(frame => {
      const input = moves.filter(event => event.at <= frame.at).at(-1)!;
      return { at: frame.at, lagPx: Math.hypot(
        input.x - down.x - (frame.point!.x - before!.point!.x),
        input.y - down.y - (frame.point!.y - before!.point!.y),
      ) };
    }));
    const latency = moved!.at - move.at;
    clickLatencies.push(moved!.at - down.at);
    inputGaps.push(move.at - down.at);
    expect(latency, "Surface precedes injected delay").toBeGreaterThanOrEqual(dose - 2);
    const transform = gesture.samples.find(sample => Math.hypot(sample.x - gesture.initial.x, sample.y - gesture.initial.y) > 1);
    transforms.push(transform ? transform.at - move.at : null);
    return latency;
  });
  return { latencies, clickLatencies, inputGaps, transforms, tracking };
}
