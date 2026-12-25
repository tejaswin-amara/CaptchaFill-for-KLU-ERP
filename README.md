<div align="center">

<img src="icons/icon128.png" width="88" alt="">

<h1>CaptchaFill for KLU ERP</h1>

<p>A free browser extension that fills the CAPTCHA on the KL University (KLU) ERP login page.<br>You check the code and sign in.</p>

<a href="https://github.com/tejaswin-amara/CaptchaFill-for-KLU-ERP/archive/refs/heads/main.zip"><img src="assets/download.svg" height="46" alt="Download ZIP"></a>

<p><a href="#install">Install</a> &nbsp;&nbsp; <a href="#what-the-labels-mean">Labels</a> &nbsp;&nbsp; <a href="#accuracy">Accuracy</a> &nbsp;&nbsp; <a href="#questions">Questions</a> &nbsp;&nbsp; <a href="CHANGELOG.md">Changelog</a></p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme-banner-dark.svg">
  <img src="assets/readme-banner.svg" width="100%" alt="Illustration: a tilted CAPTCHA is read, its code is typed into a sign-in form, and a label says Check this code">
</picture>

</div>

## Why use it

- **Private.** The CAPTCHA is read inside your browser. No image, password or code goes to an outside service.
- **Careful.** If any letter is unclear, the field stays blank for you to fill.
- **Yours to control.** It never submits the form, requests a new CAPTCHA, or replaces text you typed.

## Install

1. [Download the ZIP](https://github.com/tejaswin-amara/CaptchaFill-for-KLU-ERP/archive/refs/heads/main.zip) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Choose **Load unpacked** and select the folder that contains `manifest.json`.
4. Open or reload the login page.

Edge, Brave, Opera and Vivaldi can load the same folder from their own extensions page.

> [!NOTE]
> This is an independent project, not an official KLU product. Use it only where KLU's rules allow.

## What the labels mean

| In the field | What to do |
| --- | --- |
| **Check this code** | Compare it with the image, then sign in. |
| **Type this one** | The image was unclear. Type the code yourself. |
| **Click image for a new code** | The site rejected the code. Click the CAPTCHA. |
| **Reader unavailable, type it** | Type the code, or reload the page to try again. |

## Accuracy

On 5,000 generated test images, the model read **4,996** correctly. At its normal confidence limit it filled 4,995 codes, and 3 were wrong.

Those images match the style the model was trained on. Accuracy on the live portals has not been measured, so always check the code.

## Questions

**Does it sign me in?**
No. It fills only the CAPTCHA field.

**Can it see my password?**
It does not read, store or send your username or password.

**Which sites does it run on?**
Only `newerp.kluniversity.in` and `klhb.vercel.app` (KL Sync, another project by this maintainer).

**Does it work in Firefox or on a phone?**
Neither has been tested yet.

**It filled the wrong code. What now?**
Click the CAPTCHA for a new one, then [report which letters were confused](https://github.com/tejaswin-amara/CaptchaFill-for-KLU-ERP/issues/new). The most common mix-up is `i` and `l`.

<details>
<summary><b>How it works</b></summary>
<br>

1. `content.js` finds the CAPTCHA image and its field.
2. The image's transparency becomes a 120 by 50 grid of letter shapes.
3. A small CRNN model reads the shapes with ONNX Runtime Web 1.16.3.
4. The code is filled only if every letter reaches the limit in `model/crnn.json`.

The model was trained from scratch on synthetic images.

</details>

<details>
<summary><b>Development</b></summary>
<br>

You need Node.js 20 or newer and Python 3.10 or newer. There is nothing to build.

```bash
npm run check
python scripts/package_extension.py --output dist/klu-erp-autofill.zip
```

</details>

## More

[Contributing](CONTRIBUTING.md), [support](SUPPORT.md), [security](SECURITY.md) and [privacy](docs/PRIVACY.md).

Original code is licensed under [Apache 2.0](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md) for bundled components.
