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
  // Each letter can look certain while another may be missing, so the whole
  // code needs to be likely too. This only ever leaves more fields blank.
  const MIN_CODE_PROBABILITY = 0.7;
  const MAX_NEW_IMAGES = 3; // in a row, with nothing done by the user
  const WRONG_CODE =
    /(verification code|captcha)\b.{0,40}\b(incorrect|invalid|wrong)|\b(incorrect|invalid|wrong)\b.{0,20}\b(verification code|captcha)/i;

  ort.env.wasm.wasmPaths = chrome.runtime.getURL("lib/");
  ort.env.wasm.numThreads = 1;

  let image = null;
  let input = null;
  let imageObserver = null;
  let generation = 0;
  let pending = false;
  let solving = false;
  let lastWritten = null;
  const written = new WeakMap(); // field -> our text, kept while it is unbound
  let rejectionArmed = false;
  let newImagesAsked = 0;
  let filledSinceAsk = false;
  let filledField = null;
  let filledFrom = ""; // address of the image our code was read from
  let staleTimer = 0;
  let imageSeq = 0; // counts images that loaded or changed address
  let filledSeq = -1;
  let filledImage = null;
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
    if (image) image.removeEventListener("load", newImage);
    if (imageObserver) imageObserver.disconnect();
    imageObserver = null;
    image = next;
    if (!image) return;
    if (image !== filledImage || image.src !== filledFrom) rejectionArmed = false;
    image.addEventListener("load", newImage);
    imageObserver = new MutationObserver(newImage);
    imageObserver.observe(image, {
      attributes: true,
      attributeFilter: ["src", "srcset"],
    });
  }

  // Only a new image wipes the slate. A field that merely comes back does not.
  function newImage() {
    imageSeq += 1;
    rejectionArmed = false;
    requestSolve();
  }

  function bindInput(next) {
    if (input) {
      input.removeEventListener("input", onEdit);
      input.removeEventListener("change", onEdit);
    }
    input = next;
    lastWritten = (input && written.get(input)) ?? null;
    if (!input) return;
    input.addEventListener("input", onEdit);
    input.addEventListener("change", onEdit);
  }

  function onEdit() {
    if (input && input.value !== lastWritten) status.hide();
  }

  // Once a person edits a field, its text is theirs, even if it matches ours.
  window.addEventListener?.("input", (event) => {
    if (!event.isTrusted) return;
    written.delete(event.target);
    if (event.target === input) lastWritten = null;
  }, true);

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
      return { show() {}, hide() {}, place() {} };
    }
    const STATES = {
      reading: ["Reading", "#14213D", "#FFFFFF"],
      unsure: ["Type this one", "#D9E650", "#14213D"],
      failed: ["Reader unavailable, type it", "#D9E650", "#14213D"],
    };
    let label = null;
    let visible = false;
    let follow = 0;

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
      // CSS alone can move the field, which fires no event.
      if (!follow) follow = setInterval(place, 250);
    }

    function hide() {
      visible = false;
      clearInterval(follow);
      follow = 0;
      if (label) label.style.display = "none";
    }

    window.addEventListener("scroll", place, { capture: true, passive: true });
    window.addEventListener("resize", place, { passive: true });
    return { show, hide, place };
  })();

  // ---- Rejected codes: click the image for a new one, never submit ----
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

  // A red field is not enough: the page must also say the code was wrong.
  function isRejected() {
    if (!looksRejected()) return false;
    const scope = input.form || document.body;
    return WRONG_CODE.test((scope && scope.innerText) || "");
  }

  function askForNewImage() {
    // Never for text the user typed, and give up after a few tries.
    if (!image || input.value !== lastWritten || !filledSinceAsk) return;
    if (newImagesAsked >= MAX_NEW_IMAGES) return;
    // Inside a link or submit button, a click would do more than refresh.
    const wrapper = image.closest?.("a[href], button");
    if (wrapper && wrapper.getAttribute("type") !== "button") return;
    newImagesAsked += 1;
    filledSinceAsk = false;
    image.click();
  }

  // The site writing the message again is a new verdict, even if the field
  // never stopped being red.
  // Only looked for while the field holds our code, and only near it.
  function noteNewVerdict(records) {
    if (!input || !lastWritten || input.value !== lastWritten) return;
    const scope = input.form || document.body;
    const wroteIt = records.some((record) =>
      (!record.target || (scope.contains?.(record.target) ?? true)) &&
      [...(record.addedNodes || [])].some((node) => WRONG_CODE.test(node.textContent || "")));
    if (wroteIt) rejectionArmed = true;
  }

  // Only a likely sign-in or refresh allows a fresh run of tries. Plain
  // typing does not, so filling in a password cannot restart the count.
  const startOver = (event) => {
    if (!event.isTrusted) return;
    if (event.type === "keydown" ? event.key === "Enter" :
      event.target === image ||
      event.target.closest?.('button, input[type="submit"], input[type="button"], [role="button"]')) {
      newImagesAsked = 0;
    }
  };
  window.addEventListener?.("keydown", startOver, true);
  window.addEventListener?.("pointerdown", startOver, true);

  let rejectionTimer = 0;
  let checkAgain = false;
  function watchRejection() {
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
      if (!isRejected()) {
        rejectionArmed = true;
      } else if (rejectionArmed) {
        rejectionArmed = false; // once for each rejection
        askForNewImage();
      }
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
      typeof meta.min_confidence === "number" &&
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

  // The chance the model gives this exact code, adding up every way its letters
  // can be spread over the steps (the CTC forward sum).
  function codeProbability(steps, labels, blank) {
    const path = [blank];
    for (const label of labels) path.push(label, blank);
    let reach = [];
    steps.forEach((chance, step) => {
      reach = path.map((symbol, i) => {
        let sum = i < 2 ? 1 : 0;
        if (step > 0) {
          const skip = symbol !== blank && symbol !== path[i - 2];
          sum = reach[i] + (reach[i - 1] || 0) + (skip ? reach[i - 2] || 0 : 0);
        }
        return sum * chance[symbol];
      });
    });
    return (reach[path.length - 1] || 0) + (reach[path.length - 2] || 0);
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
    const steps = [];
    let previous = meta.blank_idx;
    for (let step = 0; step < dims[1]; step += 1) {
      const row = output.data.slice(step * classes, (step + 1) * classes);
      let best = 0;
      for (let k = 0; k < classes; k += 1) {
        if (!Number.isFinite(row[k])) throw new Error("Model output is not finite");
        if (row[k] > row[best]) best = k;
      }
      let total = 0;
      for (let k = 0; k < classes; k += 1) total += Math.exp(row[k] - row[best]);
      const chance = Array.from(row, (score) => Math.exp(score - row[best]) / total);
      steps.push(chance);
      if (best !== meta.blank_idx) {
        const probability = chance[best];
        if (best !== previous) {
          const letter = meta.letters[best > meta.blank_idx ? best - 1 : best];
          found.push({ letter, probability, label: best });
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
      probability: codeProbability(steps, found.map((item) => item.label), meta.blank_idx),
    };
  }

  // ---- Solving: one at a time, newest image wins ----
  function setValue(text) {
    const { set } = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    const field = input;
    lastWritten = text;
    set.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
    // The site's handlers may have rewritten it. Nothing else has run since,
    // so what is there now still counts as ours.
    lastWritten = field.value;
    written.set(field, lastWritten);
    filledField = field;
    filledSinceAsk = lastWritten !== "";
    filledFrom = image ? image.src : "";
    filledImage = image;
    filledSeq = imageSeq;
  }

  // A new image that is slow or broken must not keep the old code beside it.
  // Waiting a moment avoids emptying the field when the new one reads at once.
  function dropStaleSoon() {
    clearTimeout(staleTimer);
    staleTimer = setTimeout(() => {
      if (image && input && input.value !== "" && input.value === lastWritten &&
          image.src !== filledFrom) setValue("");
    }, 600);
  }

  function requestSolve() {
    dropStaleSoon();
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
    // Our code from this very image is still there: nothing to read again.
    if (input.value !== "" && input.value === lastWritten && image === filledImage &&
        image.src === filledFrom && imageSeq === filledSeq) {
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
    const slow = setTimeout(() => {
      if (job.generation === generation && job.input === input &&
          canWrite(input) && inputUsable(input)) status.show("reading");
    }, 600);
    try {
      const model = await loadModel();
      if (!isCurrent()) return;
      const tensor = toTensor(image, model);
      let result = null;
      if (tensor) {
        const { session, meta } = model;
        const outputs = await session.run({ [session.inputNames[0]]: tensor });
        if (!isCurrent()) return;
        const { text, confidence, probability } =
          decode(outputs[session.outputNames[0]], meta);
        if (text.length >= meta.min_length && text.length <= meta.max_length &&
            confidence >= meta.min_confidence &&
            probability >= MIN_CODE_PROBABILITY) {
          result = text;
        }
      }
      if (result === null) {
        if (input.value !== "") setValue(""); // remove our stale text
        labelled = true;
        status.show("unsure");
        return;
      }
      rejectionArmed = !isRejected();
      setValue(result);
      status.hide();
    } catch (error) {
      console.error("[CaptchaFill]", error);
      // Our earlier code no longer belongs to this image.
      if (job.generation === generation && job.image === image &&
          job.input === input && input.value !== "" && input.value === lastWritten) {
        setValue("");
      }
      labelled = true;
      status.show("failed");
    } finally {
      clearTimeout(slow);
      if (!labelled) status.hide();
    }
  }

  // ---- Leaving and coming back ----
  // Back can restore an old code next to a new image, so take ours out on the
  // way out. A submitted form has already collected its data by then.
  window.addEventListener?.("pagehide", () => {
    const text = filledField && written.get(filledField);
    if (text && filledField.value === text) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")
        .set.call(filledField, "");
    }
  });
  window.addEventListener?.("pageshow", (event) => {
    if (!event.persisted) return;
    refresh();
    requestSolve();
  });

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

  new MutationObserver((records) => {
    noteNewVerdict(records);
    queueRefresh();
  }).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["id", "name", "type", "placeholder", "disabled",
      "readonly", "hidden", "class", "style", "aria-invalid", "aria-hidden",
      "open"], // "open" covers dialog.show() and showModal()
  });
  // Other ways of showing a form change none of those attributes: an image
  // that loads late, a finished fade or zoom, or a checkbox that CSS reads.
  for (const type of ["load", "transitionend", "animationend", "change"]) {
    document.addEventListener?.(type, queueRefresh, true);
  }
  refresh();
})();
