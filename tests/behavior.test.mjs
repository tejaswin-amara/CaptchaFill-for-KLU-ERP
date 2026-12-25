import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const SOURCE = fs.readFileSync(new URL("../content.js", import.meta.url), "utf8");
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

// Longer than the wait before content.js looks at the field's colour.
const checked = () => new Promise((resolve) => setTimeout(resolve, 450));
const RED = "rgb(200, 40, 50)";
const WRONG = "The verification code is incorrect.";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function start({
  opaque = false, logit = 10, value = "", metaOk = true, rejected = false,
  meta = {}, delay = 0, labels = false,
} = {}) {
  const log = { runs: 0, fetches: 0, clicks: 0, listeners: {}, page: {}, label: null, delay, broken: false };
  const form = { innerText: rejected ? WRONG : "" };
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
  const input = Object.assign(new HTMLInputElement(), element({
    type: "text", stored: value, form, style: rejected ? { borderTopColor: RED } : {},
  }));
  const data = new Float32Array(12 * 4);
  // Six letters (1 = a, 2 = b, 3 = c), each followed by a blank step.
  const spell = (letters) => {
    data.fill(0);
    letters.forEach((k, i) => {
      data[i * 2 * 4 + k] = logit;
      data[(i * 2 + 1) * 4] = 10;
    });
  };
  spell([1, 2, 3, 1, 2, 3]);
  const div = () => ({
    style: {}, textContent: "",
    setAttribute(name, text) { if (name === "role" && text === "status") log.label = this; },
    attachShadow: () => ({ appendChild() {} }),
    getBoundingClientRect: () => ({ width: 100, height: 20 }),
  });
  const context = {
    clearRect() {}, drawImage() {},
    getImageData: (x, y, w, h) => ({
      data: new Uint8ClampedArray(w * h * 4).map((_, i) => (opaque || i % 8 === 3 ? 255 : 0)),
    }),
  };
  const env = {
    window: {
      getComputedStyle: (el) => el.style,
      addEventListener: (type, fn) => { log.listeners[type] = (event) => fn({ type, ...event }); },
    },
    document: {
      documentElement: labels ? { appendChild() {} } : {},
      createElement: (name) => (name === "canvas" ? { getContext: () => context } : div()),
      addEventListener: (type, fn) => { log.page[type] = fn; },
      querySelectorAll: (selector) => {
        if (selector === "img#loginFormCaptcha-image") return [image];
        return selector === "input#loginFormCaptcha" ? [input] : [];
      },
    },
    MutationObserver: class {
      constructor(callback) { this.callback = callback; observers.push(this); }
      observe(target, options) { this.options = options; }
      disconnect() {}
    },
    HTMLInputElement, Event, setTimeout, clearTimeout, clearInterval,
    setInterval: (fn, ms) => setInterval(fn, ms).unref(),
    console: { error() {} },
    chrome: { runtime: { getURL: (file) => file } },
    fetch: async () => {
      log.fetches += 1;
      return {
        ok: metaOk, status: metaOk ? 200 : 503,
        json: async () => ({
          alphabet: "abc", img_w: 120, img_h: 50, blank_idx: 0, model_kind: "crnn_ctc", ...meta,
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
            if (log.delay) await wait(log.delay);
            if (log.broken) throw new Error("read failed");
            return { logits: { dims: [1, 12, 4], data } };
          },
        }),
      },
    },
  };
  vm.runInNewContext(SOURCE, env);
  // The first observer watches the whole page; later ones watch the image.
  const changed = () => observers[0].callback([]);
  const site = {
    reject(message = WRONG, colour = RED) {
      input.style.borderTopColor = colour;
      form.innerText = message;
      changed();
      return checked();
    },
    accept: () => site.reject("", "rgb(90, 90, 90)"),
    // The site puts the message on the page again; the field never stops being red.
    rejectAgain() {
      observers[0].callback([{ addedNodes: [{ textContent: WRONG }] }]);
      return checked();
    },
    async newImage() {
      image.listeners.load();
      await settle();
    },
  };
  // What the browser does when a person edits the field.
  const userTypes = (text) => {
    input.stored = text;
    const event = { isTrusted: true, target: input };
    log.listeners.input?.(event);
    input.listeners.input?.(event);
  };
  return { image, input, log, observers, site, spell, userTypes, changed, data };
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
  await checked();
  assert.equal(log.fetches, 3);
  assert.equal(log.clicks, 0);
});

test("a rejected code that we filled clicks the image once", async () => {
  const { log, site } = start();
  await settle();
  await site.reject();
  assert.equal(log.clicks, 1);
  await site.reject();
  await site.reject();
  assert.equal(log.clicks, 1);
});

test("a rejected code that the user typed is left alone", async () => {
  const { input, log, site } = start();
  await settle();
  input.stored = "mine";
  input.listeners.input();
  await site.reject();
  assert.equal(log.clicks, 0);
  assert.equal(input.value, "mine");
});

test("a red field or an error message alone does not click", async () => {
  const red = start();
  await settle();
  await red.site.reject("Password is incorrect.");
  assert.equal(red.log.clicks, 0);

  const text = start();
  await settle();
  await text.site.reject(WRONG, "rgb(90, 90, 90)");
  assert.equal(text.log.clicks, 0);
});

test("a page that already shows the rejection does not click", async () => {
  const { log, site } = start({ rejected: true });
  await checked();
  await site.reject();
  assert.equal(log.clicks, 0);
});

test("clicking stops after three tries until the user does something", async () => {
  const { log, site } = start();
  await settle();
  const rejectNextImage = async () => {
    await site.newImage();
    await site.accept();
    await site.reject();
  };
  for (let i = 0; i < 5; i += 1) await rejectNextImage();
  assert.equal(log.clicks, 3);

  const elsewhere = { closest: () => null };
  const button = { closest: () => button };
  // Typing, clicking elsewhere and scripted events do not count.
  log.listeners.keydown({ isTrusted: true, key: "a", target: elsewhere });
  log.listeners.pointerdown({ isTrusted: true, target: elsewhere });
  log.listeners.keydown({ isTrusted: false, key: "Enter", target: elsewhere });
  await rejectNextImage();
  assert.equal(log.clicks, 3);

  log.listeners.keydown({ isTrusted: true, key: "Enter", target: elsewhere });
  await rejectNextImage();
  assert.equal(log.clicks, 4);

  for (let i = 0; i < 4; i += 1) await rejectNextImage();
  assert.equal(log.clicks, 6);
  log.listeners.pointerdown({ isTrusted: true, target: button });
  await rejectNextImage();
  assert.equal(log.clicks, 7);
});

test("an image inside a link or submit button is never clicked", async () => {
  for (const [type, clicks] of [[null, 0], ["submit", 0], ["button", 1]]) {
    const { image, log, site } = start();
    image.closest = () => ({ getAttribute: () => type });
    await settle();
    await site.reject();
    assert.equal(log.clicks, clicks, "button type " + type);
  }
});

test("a new code that is also rejected gets one more click", async () => {
  const { log, site } = start();
  await settle();
  await site.reject();
  await site.rejectAgain(); // still the same code, so no second click
  assert.equal(log.clicks, 1);

  for (let i = 0; i < 4; i += 1) {
    await site.newImage();
    await site.rejectAgain();
  }
  assert.equal(log.clicks, 3);
});

test("a message written outside the form is not a new verdict", async () => {
  const { input, log, observers, site } = start();
  input.form.contains = (node) => node !== "outside";
  await settle();
  await site.reject();
  await site.newImage();
  observers[0].callback([{ target: "outside", addedNodes: [{ textContent: WRONG }] }]);
  await checked();
  assert.equal(log.clicks, 1);
});

test("text the user retypes is theirs, even if it matches our code", async () => {
  const { input, log, site, spell, userTypes } = start();
  await settle();
  userTypes("");
  userTypes("abcabc");
  spell([3, 2, 1, 3, 2, 1]);
  await site.newImage();
  assert.equal(input.value, "abcabc");
  await site.accept();
  await site.reject();
  assert.equal(log.clicks, 0);
});

test("a field that is briefly disabled is still read afterwards", async () => {
  const { input, site, spell, changed } = start();
  await settle();
  input.disabled = true;
  changed();
  input.disabled = false;
  changed();
  spell([3, 2, 1, 3, 2, 1]);
  await site.newImage();
  assert.equal(input.value, "cbacba");
});

test("a field the user typed in stays theirs after being disabled", async () => {
  const { input, site, spell, userTypes, changed } = start();
  await settle();
  userTypes("mine");
  input.disabled = true;
  changed();
  input.disabled = false;
  changed();
  spell([3, 2, 1, 3, 2, 1]);
  await site.newImage();
  assert.equal(input.value, "mine");
});

test("a site that rewrites the code does not stop later images being read", async () => {
  const { input, site, spell } = start();
  input.addEventListener("input", () => { input.stored = input.stored.toUpperCase(); });
  await settle();
  spell([3, 2, 1, 3, 2, 1]);
  await site.newImage();
  assert.equal(input.value, "CBACBA");
});

test("leaving the page removes our code, and coming back reads again", async () => {
  const { input, log, userTypes } = start();
  await settle();
  log.listeners.pagehide?.({});
  assert.equal(input.value, "");
  log.listeners.pageshow?.({ persisted: true });
  await settle();
  assert.equal(input.value, "abcabc");
  userTypes("mine");
  log.listeners.pagehide?.({});
  assert.equal(input.value, "mine");
  assert.equal(log.listeners.submit, undefined);
  assert.equal(log.listeners.beforeunload, undefined);
});

test("a new image that does not load does not keep the old code", async () => {
  const { input, image, observers, userTypes } = start();
  await settle();
  const swap = async (source) => {
    image.src = source;
    image.complete = false;
    observers[1].callback([]);
    await wait(700);
  };
  await swap("b.png");
  assert.equal(input.value, "");
  userTypes("mine");
  await swap("c.png");
  assert.equal(input.value, "mine");
});

test("a read error does not leave the previous code in the field", async () => {
  const { input, log, site } = start();
  await settle();
  log.broken = true;
  await site.newImage();
  assert.equal(input.value, "");
});

test("a rejection shown as the field or form comes back is still noticed", async () => {
  for (const part of ["input", "image"]) {
    const page = start();
    const { input, image, log, site, changed } = page;
    await settle();
    await site.accept();
    const element = part === "input" ? input : image;
    element.hidden = true;
    changed();
    element.hidden = false;
    input.style.borderTopColor = RED;
    input.form.innerText = WRONG;
    changed();
    await checked();
    assert.equal(log.clicks, 1, part);
    await site.newImage(); // the old message must not count against it
    await checked();
    assert.equal(log.clicks, 1, part);
  }
});

test("Reading is not shown over typing or once the form is hidden", async () => {
  for (const act of ["type", "hide"]) {
    const page = start({ labels: true, delay: 900 });
    await wait(100);
    if (act === "type") page.userTypes("zz");
    else page.input.style.display = "none";
    await wait(650);
    assert.notEqual(page.log.label?.style.display, "block", act);
    await wait(300);
  }
  const page = start({ labels: true, delay: 900 });
  await wait(750);
  assert.equal(page.log.label.textContent, "Reading");
});

test("a form shown by a dialog, a transition or a late image is noticed", async () => {
  const filter = start().observers[0].options.attributeFilter;
  for (const name of ["open", "aria-hidden"]) assert.ok(filter.includes(name), name);
  for (const type of ["load", "transitionend", "animationend", "change"]) {
    const page = start();
    page.input.style.visibility = "hidden"; // before the model has loaded
    await settle();
    assert.equal(page.input.value, "");
    page.input.style.visibility = "";
    page.log.page[type]?.({ type });
    await settle();
    assert.equal(page.input.value, "abcabc", type);
  }
});

test("the label follows the field when only CSS moves it", async () => {
  const { input, log } = start({ labels: true, logit: 1 });
  await wait(50);
  assert.equal(log.label.textContent, "Type this one");
  input.getBoundingClientRect = () => ({ width: 100, height: 40, top: 200, right: 300 });
  await wait(400);
  assert.equal(log.label.style.top, "176px");
});

test("a confidence limit that is not a number is refused", async () => {
  for (const bad of [null, "", false, []]) {
    const { log, input } = start({ meta: { min_confidence: bad } });
    await settle();
    assert.equal(log.runs, 0, JSON.stringify(bad));
    assert.equal(input.value, "");
  }
});

test("a code with a probably dropped letter is left blank", async () => {
  // Step 5 is a blank between letters. Set how likely a "b" was there instead.
  for (const [chance, expected] of [[0.45, ""], [0.1, "abcabc"]]) {
    const { input, data } = start();
    data.set([Math.log(1 - chance), -20, Math.log(chance), -20], 5 * 4);
    await settle();
    assert.equal(input.value, expected, String(chance));
  }
});
