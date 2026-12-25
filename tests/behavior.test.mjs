import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const SOURCE = fs.readFileSync(new URL("../content.js", import.meta.url), "utf8");
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

function start({ opaque = false, logit = 10, value = "", metaOk = true } = {}) {
  const log = { runs: 0, fetches: 0, clicks: 0 };
  const observers = [];
  const element = (extra) => ({
    isConnected: true, hidden: false, style: {}, listeners: {},
    getAttribute: () => null,
    getBoundingClientRect: () => ({ width: 100, height: 40 }),
    addEventListener(type, fn) { this.listeners[type] = fn; },
    removeEventListener(type) { delete this.listeners[type]; },
    dispatchEvent(event) { this.listeners[event.type]?.(event); },
    ...extra,
  });
  function HTMLInputElement() {}
  Object.defineProperty(HTMLInputElement.prototype, "value", {
    get() { return this.stored; },
    set(next) { this.stored = String(next); },
  });
  const image = element({
    src: "a.png", complete: true, naturalWidth: 120,
    click() { log.clicks += 1; },
  });
  const input = Object.assign(new HTMLInputElement(), element({ type: "text", stored: value }));
  const data = new Float32Array(12 * 4);
  [1, 2, 3, 1, 2, 3].forEach((k, i) => {
    data[i * 2 * 4 + k] = logit;
    data[(i * 2 + 1) * 4] = 10;
  });
  const context = {
    clearRect() {}, drawImage() {},
    getImageData: (x, y, w, h) => ({
      data: new Uint8ClampedArray(w * h * 4).map((_, i) => (opaque || i % 8 === 3 ? 255 : 0)),
    }),
  };
  const env = {
    window: { getComputedStyle: (el) => el.style },
    document: {
      documentElement: {},
      createElement: () => ({ getContext: () => context }),
      querySelectorAll: (selector) => {
        if (selector === "img#loginFormCaptcha-image") return [image];
        return selector === "input#loginFormCaptcha" ? [input] : [];
      },
    },
    MutationObserver: class {
      constructor(callback) { this.callback = callback; observers.push(this); }
      observe() {}
      disconnect() {}
    },
    HTMLInputElement, Event, setTimeout, clearTimeout,
    console: { error() {} },
    chrome: { runtime: { getURL: (file) => file } },
    fetch: async () => {
      log.fetches += 1;
      return {
        ok: metaOk, status: metaOk ? 200 : 503,
        json: async () => ({
          alphabet: "abc", img_w: 120, img_h: 50, blank_idx: 0, model_kind: "crnn_ctc",
        }),
      };
    },
    ort: {
      env: { wasm: {} },
      Tensor: class {},
      InferenceSession: {
        create: async () => ({
          inputNames: ["input"], outputNames: ["logits"],
          run: async () => {
            log.runs += 1;
            return { logits: { dims: [1, 12, 4], data } };
          },
        }),
      },
    },
  };
  vm.runInNewContext(SOURCE, env);
  return { image, input, log, observers };
}

test("a confident code is filled", async () => {
  const { input } = start();
  await settle();
  assert.equal(input.value, "abcabc");
});

test("a low-confidence code is left blank", async () => {
  const { input, log } = start({ logit: 1 });
  await settle();
  assert.equal(log.runs, 1);
  assert.equal(input.value, "");
});

test("an opaque image is skipped", async () => {
  const { input, log } = start({ opaque: true });
  await settle();
  assert.equal(log.runs, 0);
  assert.equal(input.value, "");
});

test("existing text is never replaced, even if a script set it", async () => {
  const { input } = start({ value: "mine" });
  await settle();
  assert.equal(input.value, "mine");
});

test("model loading stops after three failures, and the image is never clicked", async () => {
  const { image, log } = start({ metaOk: false });
  for (let i = 0; i < 6; i += 1) {
    await settle();
    image.listeners.load();
  }
  await settle();
  assert.equal(log.fetches, 3);

  const page = start();
  await settle();
  page.input.style.borderTopColor = "rgb(200, 40, 50)";
  page.observers.forEach((observer) => observer.callback([]));
  await settle();
  assert.equal(page.log.clicks, 0);
});
