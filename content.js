(() => {
  "use strict";
  if (window.__kluCaptchaSolverLoaded) return;
  window.__kluCaptchaSolverLoaded = true;

  const IMAGE_SELECTORS = [
    'img#kl-sync-captcha-image',
    'img#loginFormCaptcha-image',
    'img#loginform-verifycode-image',
    'img[src*="r=site/captcha"]',
    'img[src*="r=site%2Fcaptcha" i]',
    'img[src*="captcha"]',
  ];
  const INPUT_SELECTORS = [
    'input#captcha-field',
    'input#loginFormCaptcha',
    'input[name="LoginForm[captcha]"]',
    'input#loginform-verifycode',
    'input[name*="captcha" i]',
    'input[placeholder*="verification" i]',
  ];
  const DEFAULTS = { min_length: 4, max_length: 7, min_confidence: 0.9 };
  const MAX_LOAD_FAILURES = 3;
  const MIN_ALPHA_RANGE = 16;

  ort.env.wasm.wasmPaths = chrome.runtime.getURL("lib/");
  ort.env.wasm.numThreads = 1;

  let image = null;
  let input = null;
  let imageObserver = null;
  let generation = 0;
  let pending = false;
  let solving = false;
  let lastWritten = null;
  let rejectionArmed = false;
  let modelPromise = null;
  let loadFailures = 0;

  // ---- Finding the image and field ----
  function isShown(element, allowEmptyBox) {
    if (!element.isConnected || element.hidden) return false;
    if (element.getAttribute("aria-hidden") === "true") return false;
    const style = window.getComputedStyle(element);
    if (style.display === "none") return false;
    if (style.visibility === "hidden" || style.visibility === "collapse") return false;
    if (parseFloat(style.opacity) === 0) return false;
    if (allowEmptyBox) return true;
    const box = element.getBoundingClientRect();
    return box.width > 0 && box.height > 0;
  }

  // An image can have no size until it loads, so bind it early.
  const imageUsable = (el) => isShown(el, el.complete === false);

  const inputUsable = (el) =>
    (el.type || "text").toLowerCase() === "text" &&
    !el.disabled && !el.readOnly && isShown(el, false);

  function findFirst(selectors, usable) {
    for (const selector of selectors) {
      for (const element of document.querySelectorAll(selector)) {
        if (usable(element)) return element;
      }
    }
    return null;
  }

  const sourceOf = (el) => el.currentSrc || el.src || "";

  // Only an empty field, or our own earlier text, may be replaced.
  const canWrite = (el) =>
    el.value === "" || (lastWritten !== null && el.value === lastWritten);

  function bindImage(next) {
    if (image) image.removeEventListener("load", requestSolve);
    if (imageObserver) imageObserver.disconnect();
    imageObserver = null;
    image = next;
    if (!image) return;
    image.addEventListener("load", requestSolve);
    imageObserver = new MutationObserver(requestSolve);
    imageObserver.observe(image, {
      attributes: true,
      attributeFilter: ["src", "srcset"],
    });
  }

  function bindInput(next) {
    if (input) {
      input.removeEventListener("input", onEdit);
      input.removeEventListener("change", onEdit);
    }
    input = next;
    lastWritten = null;
    if (!input) return;
    input.addEventListener("input", onEdit);
    input.addEventListener("change", onEdit);
  }

  function onEdit() {
    if (input && input.value !== lastWritten) status.hide();
  }

  function refresh() {
    const nextImage = findFirst(IMAGE_SELECTORS, imageUsable);
    const nextInput = findFirst(INPUT_SELECTORS, inputUsable);
    const changed = nextImage !== image || nextInput !== input;
    if (nextImage !== image) bindImage(nextImage);
    if (nextInput !== input) bindInput(nextInput);
    if (!image || !input) status.hide();
    if (changed) requestSolve();
    status.place();
    watchRejection();
  }

  // ---- Status label ----
  // Lives in a shadow root on <html>, so it never alters the site's own form.
  const status = (() => {
    const root = document.documentElement;
    if (!root || typeof root.appendChild !== "function") {
      return { show() {}, hide() {}, place() {}, active: false };
    }
    const STATES = {
      reading: ["Reading", "#14213D", "#FFFFFF"],
      unsure: ["Type this one", "#D9E650", "#14213D"],
      rejected: ["Click image for a new code", "#A3243B", "#FFFFFF"],
      failed: ["Reader unavailable, type it", "#D9E650", "#14213D"],
    };
    let label = null;
    let visible = false;

    function build() {
      const host = document.createElement("div");
      host.style.cssText =
        "position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647";
      const shadow = host.attachShadow({ mode: "closed" });
      label = document.createElement("div");
      label.setAttribute("role", "status");
      label.style.cssText =
        "position:fixed;display:none;box-sizing:border-box;padding:4px 9px;" +
        "border-radius:5px;font:600 12px/1.35 system-ui,sans-serif;" +
        "white-space:nowrap;pointer-events:none";
      shadow.appendChild(label);
      root.appendChild(host);
    }

    function place() {
      if (!visible || !label || !input) return;
      const field = input.getBoundingClientRect();
      const own = label.getBoundingClientRect();
      // Sit inside the field, or just above it when the field is narrow.
      const fits = field.width >= own.width + 130;
      label.style.left = Math.max(4, field.right - own.width - 10) + "px";
      label.style.top = fits
        ? field.top + (field.height - own.height) / 2 + "px"
        : field.top - own.height - 4 + "px";
    }

    function show(name) {
      if (!label) build();
      const [text, background, color] = STATES[name];
      label.style.background = background;
      label.style.color = color;
      label.style.display = "block";
      if (label.textContent !== text) label.textContent = text;
      visible = true;
      place();
    }

    function hide() {
      visible = false;
      if (label) label.style.display = "none";
    }

    window.addEventListener("scroll", place, { capture: true, passive: true });
    window.addEventListener("resize", place, { passive: true });
    return { show, hide, place, active: true };
  })();

  // ---- Rejected codes: tell the user, never request a new image ----
  function isReddish(color) {
    const parts = /^rgba?\((\d+)[, ]+(\d+)[, ]+(\d+)/.exec(color || "");
    if (!parts) return false;
    const [r, g, b] = parts.slice(1).map(Number);
    return r > 100 && r > g * 1.6 && r > b * 1.6;
  }

  function looksRejected() {
    if (!input) return false;
    if (input.getAttribute("aria-invalid") === "true") return true;
    return isReddish(window.getComputedStyle(input).borderTopColor);
  }

  let rejectionTimer = 0;
  let checkAgain = false;
  function watchRejection() {
    if (!status.active) return;
    if (rejectionTimer) { // already waiting, so look once more afterwards
      checkAgain = true;
      return;
    }
    // Wait for the site's border colour transition to finish.
    rejectionTimer = setTimeout(() => {
      rejectionTimer = 0;
      if (checkAgain) {
        checkAgain = false;
        watchRejection();
      }
      if (!input || input.value === "") return;
      if (!looksRejected()) rejectionArmed = true;
      else if (rejectionArmed) status.show("rejected");
    }, 350);
  }

  // ---- Model ----
  function checkMetadata(raw) {
    if (!raw || typeof raw !== "object") throw new Error("Invalid model metadata");
    const meta = { ...DEFAULTS, ...raw };
    const size = (n) => Number.isSafeInteger(n) && n >= 1 && n <= 2048;
    const letters = typeof meta.alphabet === "string" ? [...meta.alphabet] : [];
    const valid =
      meta.model_kind === "crnn_ctc" &&
      size(meta.img_w) && size(meta.img_h) &&
      letters.length > 0 && new Set(letters).size === letters.length &&
      Number.isSafeInteger(meta.blank_idx) &&
      meta.blank_idx >= 0 && meta.blank_idx <= letters.length &&
      size(meta.min_length) && size(meta.max_length) &&
      meta.min_length <= meta.max_length &&
      meta.min_confidence >= 0 && meta.min_confidence <= 1;
    if (!valid) throw new Error("Invalid model metadata");
    return { ...meta, letters };
  }

  async function createModel() {
    const response = await fetch(chrome.runtime.getURL("model/crnn.json"));
    if (!response.ok) throw new Error("Model metadata: HTTP " + response.status);
    const meta = checkMetadata(await response.json());

    let canvas;
    if (typeof OffscreenCanvas === "function") {
      canvas = new OffscreenCanvas(meta.img_w, meta.img_h);
    } else {
      canvas = document.createElement("canvas");
      canvas.width = meta.img_w;
      canvas.height = meta.img_h;
    }
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Canvas is unavailable");

    const session = await ort.InferenceSession.create(
      chrome.runtime.getURL("model/crnn.onnx"),
      { executionProviders: ["wasm"] },
    );
    if (session.inputNames.length !== 1 || session.outputNames.length !== 1) {
      if (typeof session.release === "function") await session.release();
      throw new Error("Unexpected model inputs or outputs");
    }
    return { meta, context, session };
  }

  function loadModel() {
    if (!modelPromise) {
      modelPromise = createModel().catch((error) => {
        modelPromise = null;
        loadFailures += 1;
        throw error;
      });
    }
    return modelPromise;
  }

  // The model reads letter shapes from transparency, so colour is ignored.
  function toTensor(source, { meta, context }) {
    const { img_w: width, img_h: height } = meta;
    context.clearRect(0, 0, width, height);
    context.drawImage(source, 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);
    const values = new Float32Array(width * height);
    let low = 255;
    let high = 0;
    for (let i = 0; i < values.length; i += 1) {
      const alpha = data[i * 4 + 3];
      if (alpha < low) low = alpha;
      if (alpha > high) high = alpha;
      values[i] = alpha / 255;
    }
    if (high - low < MIN_ALPHA_RANGE) return null; // opaque or empty image
    return new ort.Tensor("float32", values, [1, 1, height, width]);
  }

  // Greedy CTC. Confidence is that of the least certain letter.
  function decode(output, meta) {
    const classes = meta.letters.length + 1;
    const dims = output && output.dims;
    if (!dims || dims.length !== 3 || dims[0] !== 1 || dims[2] !== classes ||
        output.data.length !== dims[1] * classes) {
      throw new Error("Unexpected model output shape");
    }
    const found = [];
    let previous = meta.blank_idx;
    for (let step = 0; step < dims[1]; step += 1) {
      const row = output.data.slice(step * classes, (step + 1) * classes);
      let best = 0;
      for (let k = 0; k < classes; k += 1) {
        if (!Number.isFinite(row[k])) throw new Error("Model output is not finite");
        if (row[k] > row[best]) best = k;
      }
      if (best !== meta.blank_idx) {
        let total = 0;
        for (let k = 0; k < classes; k += 1) total += Math.exp(row[k] - row[best]);
        const probability = 1 / total;
        if (best !== previous) {
          const letter = meta.letters[best > meta.blank_idx ? best - 1 : best];
          found.push({ letter, probability });
        } else {
          const last = found[found.length - 1];
          last.probability = Math.max(last.probability, probability);
        }
      }
      previous = best;
    }
    return {
      text: found.map((item) => item.letter).join(""),
      confidence: found.reduce((low, item) => Math.min(low, item.probability), 1),
    };
  }

  // ---- Solving: one at a time, newest image wins ----
  function setValue(text) {
    const { set } = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    lastWritten = text;
    set.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function requestSolve() {
    rejectionArmed = false; // a new image starts fresh
    generation += 1;
    pending = true;
    drain();
  }

  async function drain() {
    if (solving) return;
    solving = true;
    try {
      while (pending) {
        pending = false;
        await solve();
      }
    } finally {
      solving = false;
    }
  }

  async function solve() {
    const ready = image && input && image.complete && image.naturalWidth > 0;
    if (!ready || !canWrite(input)) {
      status.hide();
      return;
    }
    if (loadFailures >= MAX_LOAD_FAILURES) {
      status.show("failed");
      return;
    }
    const job = { generation, image, input, source: sourceOf(image) };
    const isCurrent = () => {
      refresh();
      return job.generation === generation && job.image === image &&
        job.input === input && job.source === sourceOf(image) && canWrite(input);
    };

    // Say "Reading" only when it is slow, and never leave it behind.
    let labelled = false;
    const slow = setTimeout(() => status.show("reading"), 600);
    try {
      const model = await loadModel();
      if (!isCurrent()) return;
      const tensor = toTensor(image, model);
      let result = null;
      if (tensor) {
        const { session, meta } = model;
        const outputs = await session.run({ [session.inputNames[0]]: tensor });
        if (!isCurrent()) return;
        const { text, confidence } = decode(outputs[session.outputNames[0]], meta);
        if (text.length >= meta.min_length && text.length <= meta.max_length &&
            confidence >= meta.min_confidence) {
          result = text;
        }
      }
      if (result === null) {
        if (input.value !== "") setValue(""); // remove our stale text
        labelled = true;
        status.show("unsure");
        return;
      }
      rejectionArmed = !looksRejected();
      setValue(result);
      status.hide();
    } catch (error) {
      console.error("[CaptchaFill]", error);
      labelled = true;
      status.show("failed");
    } finally {
      clearTimeout(slow);
      if (!labelled) status.hide();
    }
  }

  // ---- Start ----
  let refreshQueued = false;
  function queueRefresh() {
    if (refreshQueued) return;
    refreshQueued = true;
    const run = () => {
      refreshQueued = false;
      refresh();
    };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(run);
    else run();
  }

  new MutationObserver(queueRefresh).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["id", "name", "type", "placeholder", "disabled",
      "readonly", "hidden", "class", "style", "aria-invalid"],
  });
  refresh();
})();
