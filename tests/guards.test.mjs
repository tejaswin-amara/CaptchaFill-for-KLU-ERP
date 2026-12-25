// Pins for the things that must not change by accident.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import crypto from "node:crypto";

const read = (file) => fs.readFileSync(new URL("../" + file, import.meta.url), "utf8");
const manifest = JSON.parse(read("manifest.json"));
const SITES = ["https://newerp.kluniversity.in/*", "https://klhb.vercel.app/*"];
const keys = (value) => Object.keys(value).sort();

test("the manifest asks for nothing beyond running on the two sites", () => {
  assert.deepEqual(keys(manifest), [
    "browser_specific_settings", "content_scripts", "description", "homepage_url", "icons",
    "manifest_version", "name", "short_name", "version", "web_accessible_resources",
  ]);
  assert.equal(manifest.content_scripts.length, 1);
  assert.deepEqual(keys(manifest.content_scripts[0]), ["js", "matches", "run_at"]);
  assert.deepEqual(manifest.content_scripts[0].matches, SITES);
  assert.equal(manifest.web_accessible_resources.length, 1);
  assert.deepEqual(keys(manifest.web_accessible_resources[0]), ["matches", "resources"]);
  assert.deepEqual(manifest.web_accessible_resources[0].matches, SITES);
});

test("the manifest loads the reader before the script, with every file it fetches", () => {
  assert.deepEqual(manifest.content_scripts[0].js, ["lib/ort.min.js", "content.js"]);
  assert.equal(manifest.content_scripts[0].run_at, "document_idle");
  assert.deepEqual([...manifest.web_accessible_resources[0].resources].sort(),
    ["lib/ort-wasm-simd.wasm", "model/crnn.json", "model/crnn.onnx"]);
});

test("the Firefox extension ID never changes", () => {
  assert.equal(manifest.browser_specific_settings.gecko.id, "klu-erp-autofill@tejaswin-amara.github.io");
});

// content.js without its comments.
const code = read("content.js").replace(/(^|\s)\/\/.*$/gm, "$1");

test("the script makes no network, log or storage calls of its own", () => {
  const forbidden = [
    /\b(XMLHttpRequest|WebSocket|EventSource|sendBeacon|RTCPeerConnection|importScripts)\b/,
    /\b(localStorage|sessionStorage|indexedDB|caches|cookieStore|postMessage|clipboard)\b/,
    /document\s*\.\s*cookie/,
    /chrome\s*\.\s*(storage|cookies|tabs|downloads)\b/,
    /chrome\s*\.\s*runtime\s*\.\s*(sendMessage|connect|sendNativeMessage)/,
    /\bnew\s+(Image|Worker|SharedWorker|Audio)\b/,
    /\bimport\s*\(/,
    /\bwindow\s*\.\s*open\b/,
    /https?:\/\//,
    /createElement\(\s*["'](img|script|iframe|link|form|object|embed|video|audio)["']/,
    /\.\s*(src|href|action)\s*=[^=]/,
    /setAttribute\(\s*["'](src|href|action)["']/,
  ];
  for (const pattern of forbidden) assert.doesNotMatch(code, pattern);
  // The only fetch reads the extension's own model settings.
  assert.equal(code.match(/\bfetch\b/g).length, 1);
  assert.match(code, /\bfetch\(chrome\.runtime\.getURL\("model\/crnn\.json"\)\)/);
  // Errors only, so the code that was read never reaches the console.
  assert.deepEqual([...new Set(code.match(/\bconsole\s*(\.\s*\w+|\[)/g))], ["console.error"]);
  assert.deepEqual(code.match(/console\.error\(.*\)/g), ['console.error("[CaptchaFill]", error)']);
});

// ---- A small fake page that runs content.js ----
const RED = "rgb(200, 40, 50)";
const WRONG = "The verification code is incorrect.";
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Logits for the letters given, one blank step after each. `odds` gives each
// letter's probability; anything left out is as good as certain.
function logits(text, odds = []) {
  const classes = 27;
  const data = new Float32Array(text.length * 2 * classes);
  [...text].forEach((letter, i) => {
    const k = letter.charCodeAt(0) - 96;
    const p = odds[i] ?? 0.999999;
    data[i * 2 * classes + k] = Math.log((p * (classes - 1)) / (1 - p));
    data[(i * 2 + 1) * classes] = 30;
  });
  return { dims: [1, text.length * 2, classes], data };
}

function run({ outputs = [logits("abcde")], metadata = {}, field = {}, run: runModel } = {}) {
  const log = { clicks: 0, submits: [], events: [], tensors: [], draws: [] };
  const observers = [];
  const element = (extra) => ({
    isConnected: true, hidden: false, style: {}, listeners: {},
    getAttribute: () => null,
    getBoundingClientRect: () => ({ width: 100, height: 40 }),
    addEventListener(type, fn) { this.listeners[type] = fn; },
    removeEventListener(type) { delete this.listeners[type]; },
    ...extra,
  });
  function HTMLInputElement() {}
  Object.defineProperty(HTMLInputElement.prototype, "value", {
    get() { return this.stored; },
    set(next) { this.stored = String(next); },
  });
  const form = {
    innerText: "",
    submit() { log.submits.push("submit"); },
    requestSubmit() { log.submits.push("requestSubmit"); },
    dispatchEvent(event) { log.submits.push("form " + event.type); },
    contains: () => true,
  };
  const button = { click() { log.submits.push("button"); }, form };
  const image = element({ src: "a.png", complete: true, naturalWidth: 120, click() { log.clicks += 1; } });
  const input = Object.assign(new HTMLInputElement(), element({
    type: "text", stored: "", form,
    dispatchEvent(event) { log.events.push(event.type); this.listeners[event.type]?.(event); },
    closest: () => form,
    ...field,
  }));
  // Red, green, blue and alpha all differ, so reading the wrong one shows.
  const context = {
    clearRect() {},
    drawImage(...args) { log.draws.push(args.slice(1)); },
    getImageData(x, y, w, h) {
      const data = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < w * h; i += 1) data.set([10, 20, 30, (i % 6) * 51], i * 4);
      return { data };
    },
  };
  let next = 0;
  const env = {
    window: {
      getComputedStyle: (el) => el.style,
      addEventListener() {}, removeEventListener() {},
    },
    document: {
      documentElement: {}, body: form,
      addEventListener() {}, removeEventListener() {},
      createElement: () => ({ getContext: () => context }),
      querySelector: () => button,
      querySelectorAll: (selector) => {
        if (selector === "img#loginFormCaptcha-image") return [image];
        return selector === "input#loginFormCaptcha" ? [input] : [];
      },
    },
    MutationObserver: class {
      constructor(callback) { observers.push(callback); }
      observe() {}
      disconnect() {}
    },
    HTMLInputElement, Event, setTimeout, clearTimeout, setInterval, clearInterval,
    console: { error() {} },
    chrome: { runtime: { getURL: (file) => file } },
    fetch: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        alphabet: "abcdefghijklmnopqrstuvwxyz", img_w: 12, img_h: 5, blank_idx: 0,
        model_kind: "crnn_ctc", ...metadata,
      }),
    }),
    ort: {
      env: { wasm: {} },
      Tensor: class {
        constructor(type, data, dims) { log.tensors.push({ type, data, dims }); }
      },
      InferenceSession: {
        create: async () => ({
          inputNames: ["input"], outputNames: ["logits"],
          run: async () => {
            const turn = next;
            next += 1;
            if (runModel) return { logits: await runModel(turn) };
            return { logits: outputs[Math.min(turn, outputs.length - 1)] };
          },
        }),
      },
    },
  };
  vm.runInNewContext(read("content.js"), env);
  const page = {
    image, input, form, log,
    changed: () => observers[0]([]),
    async newImage() {
      image.listeners.load();
      await pause(20);
    },
    // What a browser does when a person types.
    type(value, eventType = "input") {
      input.stored = value;
      input.listeners[eventType]?.({ type: eventType, isTrusted: true, target: input });
    },
    // Longer than the wait before content.js looks at the field's colour.
    async reject() {
      input.style.borderTopColor = RED;
      form.innerText = WRONG;
      observers[0]([]);
      await pause(450);
    },
  };
  return page;
}

test("filling and rejection never submit the form", async () => {
  const page = run();
  await pause(20);
  assert.equal(page.input.value, "abcde");
  await page.reject();
  await page.newImage();
  assert.deepEqual(page.log.submits, []);
  assert.deepEqual([...new Set(page.log.events)].sort(), ["change", "input"]);

  // The only click is on the image, and nothing else can stand in for one.
  assert.deepEqual(code.match(/[\w$]+\s*\.\s*click\s*\(/g), ["image.click("]);
  const withoutSelector = code.replace(/input\[type="submit"\]/g, "");
  assert.doesNotMatch(withoutSelector, /submit/i);
  assert.doesNotMatch(code, /\[\s*["'`](click|submit)/);
  assert.doesNotMatch(code, /\b(KeyboardEvent|MouseEvent|PointerEvent)\b/);
  assert.doesNotMatch(code, /\blocation\b|\bhistory\b/);
});

test("text the user typed over a filled code is kept", async () => {
  for (const eventType of ["input", "change"]) {
    const page = run({ outputs: [logits("abcde"), logits("mnopq")] });
    await pause(20);
    assert.equal(page.input.value, "abcde");
    page.type("mine", eventType);
    await page.newImage();
    assert.equal(page.input.value, "mine", eventType);
  }
});

test("typed text is kept even when the new image cannot be read", async () => {
  const page = run({ outputs: [logits("abcde"), logits("ab")] });
  await pause(20);
  page.type("mine");
  await page.newImage();
  assert.equal(page.input.value, "mine");
});

// Comments are not stripped here: the selectors hold quotes and slashes.
function list(name) {
  const source = read("content.js").match(new RegExp(`const ${name} = (\\[[\\s\\S]*?\\n  \\]);`))[1];
  return Array.from(vm.runInNewContext(source));
}

test("only the CAPTCHA image and box are ever looked for", () => {
  assert.deepEqual(list("IMAGE_SELECTORS"), [
    "img#kl-sync-captcha-image",
    "img#loginFormCaptcha-image",
    "img#loginform-verifycode-image",
    'img[src*="r=site/captcha"]',
    'img[src*="r=site%2Fcaptcha" i]',
    'img[src*="captcha"]',
  ]);
  assert.deepEqual(list("INPUT_SELECTORS"), [
    "input#captcha-field",
    "input#loginFormCaptcha",
    'input[name="LoginForm[captcha]"]',
    "input#loginform-verifycode",
    'input[name*="captcha" i]',
    'input[placeholder*="verification" i]',
  ]);
});

test("a box the user cannot type into is never filled", async () => {
  const cases = {
    disabled: { disabled: true },
    readOnly: { readOnly: true },
    hidden: { hidden: true },
    "display none": { style: { display: "none" } },
    collapsed: { style: { visibility: "collapse" } },
    invisible: { style: { visibility: "hidden" } },
    transparent: { style: { opacity: "0" } },
    "no size": { getBoundingClientRect: () => ({ width: 0, height: 0 }) },
    detached: { isConnected: false },
    "password type": { type: "password" },
  };
  for (const [name, field] of Object.entries(cases)) {
    const page = run({ field });
    await pause(20);
    assert.equal(page.input.value, "", name);
  }
});

test("the bundled model and runtime are the reviewed files, byte for byte", () => {
  // Update a hash only when the file is meant to change, and say why.
  const pinned = {
    "lib/ort.min.js": "f657a826d30547be40ae9f69ec81ffa31b166e4862240c9a5519a633d19bb0b2",
    "lib/ort-wasm-simd.wasm": "8a9ceb098c19f181c72c3beb9e00e718d3a1de139d11eb3e3589c5b557cdd78f",
    "model/crnn.onnx": "11c2c0be4b62bb2bd839422634a31d5a4879b7f5dbd3951c1164a678ae7621e7",
    "model/crnn.json": "ef3e30134264814288e5feacb066ef619b4dbf3975927f7b4f6f318e1c064209",
  };
  for (const [file, hash] of Object.entries(pinned)) {
    const bytes = fs.readFileSync(new URL("../" + file, import.meta.url));
    assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"), hash, file);
  }
});

test("the model is given the image's transparency, scaled to its size", async () => {
  const page = run();
  await pause(20);
  assert.deepEqual(Array.from(page.log.draws[0]), [0, 0, 12, 5]);
  const { type, data, dims } = page.log.tensors[0];
  assert.equal(type, "float32");
  assert.deepEqual(Array.from(dims), [1, 1, 5, 12]);
  assert.deepEqual(
    Array.from(data),
    Array.from(Float32Array.from({ length: 60 }, (_, i) => ((i % 6) * 51) / 255)),
  );
});

test("the confidence limit and code lengths stay as reviewed", () => {
  assert.deepEqual(JSON.parse(read("model/crnn.json")), {
    alphabet: "abcdefghijklmnopqrstuvwxyz", img_w: 120, img_h: 50, model_kind: "crnn_ctc",
    blank_idx: 0, min_length: 4, max_length: 7, min_confidence: 0.9,
  });
  assert.match(read("content.js"),
    /const DEFAULTS = \{ min_length: 4, max_length: 7, min_confidence: 0\.9 \};/);
});

test("one doubtful letter leaves the box blank", async () => {
  // One weak letter among sure ones: an average would let 0.85 through.
  for (const [odds, filled] of [[0.95, "abcde"], [0.85, ""]]) {
    const page = run({ outputs: [logits("abcde", [1 - 1e-6, odds])] });
    await pause(20);
    assert.equal(page.input.value, filled, "letter at " + odds);
  }
});

test("codes shorter than four or longer than seven letters are not filled", async () => {
  for (const [text, filled] of [
    ["abc", ""], ["abcd", "abcd"], ["abcdefg", "abcdefg"], ["abcdefgh", ""],
  ]) {
    const page = run({ outputs: [logits(text)] });
    await pause(20);
    assert.equal(page.input.value, filled, text);
  }
});

test("nothing but a rejection clicks the image", async () => {
  const cases = {
    "filled and accepted": {},
    "doubtful letter": { outputs: [logits("abcde", [0.5])] },
    "too short": { outputs: [logits("ab")] },
    "reading fails": { run: () => { throw new Error("boom"); } },
    "bad model settings": { metadata: { blank_idx: 99 } },
    "box already in use": { field: { stored: "mine" } },
  };
  for (const [name, options] of Object.entries(cases)) {
    const page = run(options);
    await pause(20);
    page.changed();
    await page.newImage();
    await pause(450);
    assert.equal(page.log.clicks, 0, name);
  }
});

test("a reading overtaken by a reload of the same address is not filled in", async () => {
  const waiting = [];
  const page = run({ run: () => new Promise((resolve) => waiting.push(resolve)) });
  await pause(20);
  await page.newImage(); // same address, so only the request count can tell
  waiting[0](logits("abcde"));
  await pause(20);
  assert.equal(page.input.value, "");
  waiting[1](logits("mnopq"));
  await pause(20);
  assert.equal(page.input.value, "mnopq");
});

test("the notices for code inside the ONNX Runtime files are shipped", () => {
  const notices = read("THIRD_PARTY_NOTICES.md");
  assert.match(notices, /lib\/ORT-ThirdPartyNotices\.txt/);
  // Eigen's licence (MPL 2.0) asks that we say where its source is.
  assert.match(notices, /gitlab\.com\/libeigen\/eigen\/-\/archive\/e7248b26/);
  const full = read("lib/ORT-ThirdPartyNotices.txt");
  for (const part of ["protocolbuffers/protobuf", "google/re2", "\nEigen\n", "google/sentencepiece"]) {
    assert.ok(full.includes(part), part);
  }
});

test("build output carries the current name", () => {
  for (const file of ["package.json", "scripts/package_extension.py", ".github/workflows/ci.yml",
    "README.md", "CONTRIBUTING.md"]) {
    assert.doesNotMatch(read(file), /klu-erp-autofill/i, file);
  }
  assert.equal(JSON.parse(read("package.json")).name, "captchafill-for-klu-erp");
});

// Note: if CI skips the step that runs this test, only a local run can tell.
test("CI runs every check on each push and pull request, with nothing switched off", () => {
  const ci = read(".github/workflows/ci.yml");
  assert.match(ci, /^on:\n {2}push:\n {2}pull_request:\n {2}workflow_dispatch:\n\n/m);
  assert.doesNotMatch(ci, /^\s*(- )?(if|shell|continue-on-error):/m);
  assert.deepEqual([...ci.matchAll(/^\s*(?:- )?run:\s*(.*)$/gm)].map((line) => line[1]), [
    "npm test",
    "npm run test:package",
    'python scripts/package_extension.py --output "$RUNNER_TEMP/captchafill-for-klu-erp.zip"',
  ]);
  const { scripts } = JSON.parse(read("package.json"));
  assert.equal(scripts.test, "node --test");
  assert.equal(scripts.check, "npm test && npm run test:package");
  assert.match(scripts["test:package"], /'unittest','discover','-s','tests','-p','test_\*\.py'/);
});

test("files check out with the same bytes on every system", () => {
  // Without this, Windows line endings change the ZIP's checksum.
  const rules = read(".gitattributes").split("\n");
  assert.ok(rules.includes("* text=auto eol=lf"));
  for (const type of ["onnx", "wasm", "png", "webp", "mp4", "ttf", "zip"]) {
    assert.ok(rules.includes(`*.${type} binary`), type);
  }
});
