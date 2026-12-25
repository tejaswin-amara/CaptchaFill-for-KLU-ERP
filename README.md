# KLU ERP Auto-Fill

![Tilted CAPTCHA letters become typed text in a login field](assets/readme-banner.svg)

Reads the CAPTCHA on the KLU ERP and KL Sync login pages and types it for you. You check the code and sign in yourself.

Everything runs inside your browser. No image, password or code is sent to an outside service.

## Install

1. Download this repository as a ZIP and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Choose **Load unpacked** and select the folder that contains `manifest.json`.
4. Open or reload the login page.

Edge, Brave, Opera and Vivaldi can load the same folder from their own extensions page.

## What you will see

| Label in the field | What it means |
| --- | --- |
| Check this code | A code was filled. Compare it with the image before you sign in. |
| Type this one | The image was unclear, so the field was left blank. |
| Click image for a new code | The site rejected the code. |
| Reader unavailable, type it | The reader could not start. Reload the page to try again. |

The extension never submits the form, requests a new CAPTCHA, or replaces text you typed.

## Where it works

It runs only on these two sites and asks for no other browser permissions:

- `https://newerp.kluniversity.in/`
- `https://klhb.vercel.app/` (KL Sync, an independent project by this maintainer and not an official KLU site)

Use it only where KLU's rules allow. This project is not an official KLU product.

## Accuracy

The model read 4,996 of 5,000 generated test images correctly. With the 0.9 confidence limit it filled 4,995 codes, and 3 of those were wrong. Most mistakes confuse `i` and `l`.

These images were generated in the same style as the training data. Accuracy on the live portals has not been measured.

## How it works

1. `content.js` finds the CAPTCHA image and its field.
2. The image's transparency becomes a 120 by 50 grid of letter shapes.
3. A small CRNN model reads the shapes with ONNX Runtime Web 1.16.3.
4. The code is filled only if every letter reaches the confidence limit in `model/crnn.json`.

## Development

You need Node.js 20 or newer and Python 3.10 or newer. There is nothing to build.

```bash
npm run check
python scripts/package_extension.py --output dist/klu-erp-autofill.zip
```

See [CONTRIBUTING.md](CONTRIBUTING.md) to help, [SUPPORT.md](SUPPORT.md) for questions, and [SECURITY.md](SECURITY.md) to report a vulnerability.

## Privacy and licence

Read the [privacy notes](docs/PRIVACY.md) and [changelog](CHANGELOG.md). Original code is under [Apache 2.0](LICENSE). Bundled components are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
