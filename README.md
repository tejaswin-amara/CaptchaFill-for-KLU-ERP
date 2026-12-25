![CaptchaFill: crooked letters settle upright on a spirit level](assets/readme-banner.svg)

# CaptchaFill for KLU ERP

[![Checks](https://github.com/tejaswin-amara/klu-erp-autofill/actions/workflows/ci.yml/badge.svg)](https://github.com/tejaswin-amara/klu-erp-autofill/actions/workflows/ci.yml)

CaptchaFill is a free browser extension that autofills the CAPTCHA on the KL University (KLU) ERP login page. It also works on KL Sync. You check the code and sign in yourself.

![A tilted code is typed into the login field, then a label says Check this code](assets/demo.svg)

**Your data stays with you.** The CAPTCHA is read inside your browser. No image, password or code is sent to an outside service.

**It knows when to stop.** If any letter is unclear, the field stays blank for you to fill.

**You stay in control.** It never submits the form, requests a new CAPTCHA, or replaces text you typed.

## Install

1. [Download the ZIP](https://github.com/tejaswin-amara/klu-erp-autofill/archive/refs/heads/main.zip) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Choose **Load unpacked** and select the folder that contains `manifest.json`.
4. Open or reload the login page.

Edge, Brave, Opera and Vivaldi can load the same folder from their own extensions page.

## Labels you will see

| Label | What to do |
| --- | --- |
| Check this code | Compare it with the image, then sign in. |
| Type this one | The image was unclear. Type the code yourself. |
| Click image for a new code | The site rejected the code. Click the CAPTCHA. |
| Reader unavailable, type it | Type the code, or reload the page to try again. |

## Accuracy

| Test on 5,000 generated images | Result |
| --- | --- |
| Read correctly | 4,996 |
| Filled at the 0.9 confidence limit | 4,995 |
| Filled incorrectly at that limit | 3 |

The test images were made in the same style as the training images. Accuracy on the live portals has not been measured. Most mistakes confuse `i` and `l`.

## Where it runs

- `https://newerp.kluniversity.in/`
- `https://klhb.vercel.app/` (KL Sync, an independent project by this maintainer)

It asks for no other browser permissions. CaptchaFill is not an official KLU product. Use it only where KLU's rules allow.

<details>
<summary><strong>How it works</strong></summary>

1. `content.js` finds the CAPTCHA image and its field.
2. The image's transparency becomes a 120 by 50 grid of letter shapes.
3. A small CRNN model reads the shapes with ONNX Runtime Web 1.16.3.
4. The code is filled only if every letter reaches the limit in `model/crnn.json`.

The model was trained from scratch on synthetic images.

</details>

<details>
<summary><strong>Development</strong></summary>

You need Node.js 20 or newer and Python 3.10 or newer. There is nothing to build.

```bash
npm run check
python scripts/package_extension.py --output dist/klu-erp-autofill.zip
```

Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

</details>

## Help and policies

[Get support](SUPPORT.md), [report a vulnerability](SECURITY.md), read the [privacy notes](docs/PRIVACY.md), or see [what changed](CHANGELOG.md).

Original code is under [Apache 2.0](LICENSE). Bundled components are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
