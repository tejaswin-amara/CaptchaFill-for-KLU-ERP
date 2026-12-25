<div align="center">

<img src="icons/icon128.png" width="88" alt="">

<h1>CaptchaFill for KLU ERP</h1>

<p>A free browser extension that fills the CAPTCHA on the KL University (KLU) ERP login page.<br>You check the code and sign in.</p>

<a href="https://github.com/tejaswin-amara/CaptchaFill-for-KLU-ERP/archive/refs/heads/main.zip"><img src="assets/download.svg" height="46" alt="Download ZIP"></a>

<p><a href="https://tejaswin-amara.github.io/CaptchaFill-for-KLU-ERP/">Website</a> &nbsp;&nbsp; <a href="#install">Install</a> &nbsp;&nbsp; <a href="#what-the-labels-mean">Labels</a> &nbsp;&nbsp; <a href="#accuracy">Accuracy</a> &nbsp;&nbsp; <a href="#questions">Questions</a> &nbsp;&nbsp; <a href="CHANGELOG.md">Changelog</a></p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme-banner-dark.svg">
  <img src="assets/readme-banner.svg" width="100%" alt="Illustration: a tilted CAPTCHA is read and its code is typed into a sign-in form">
</picture>

</div>

## Why use it

- **Private.** The CAPTCHA is read inside your browser. No image, password or code goes to an outside service.
- **Careful.** If any letter is unclear, the field stays blank for you to fill.
- **Yours to control.** It never submits the form or replaces text you typed.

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
| **Reading** | Wait a moment. It shows only when reading is slow. |
| **Type this one** | The image was unclear. Type the code yourself. |
| **Reader unavailable, type it** | Type the code, or reload the page to try again. |

If the page says a filled code is wrong, CaptchaFill clicks the CAPTCHA and reads the new one. It stops after 3 tries in a row, until you press Enter, a button or the CAPTCHA.

## Accuracy

On 5,000 generated test images, the model read **4,996** correctly. With the per-letter confidence limit alone, it filled 4,995 codes and 3 were wrong. Those two figures were measured before the extension also began checking the code as a whole, which leaves a few more fields blank. They have not been measured again.

Those images match the style the model was trained on. Accuracy on the live portals has not been measured, so always check the code.

## Questions

**Does it sign me in?**
No. It fills the CAPTCHA field, and clicks the CAPTCHA if its code is rejected.

**Can it see my password?**
It does not read, store or send your username or password.

**Which sites does it run on?**
Only `newerp.kluniversity.in` and `klhb.vercel.app` (KL Sync, another project by this maintainer).

**Does it work in Firefox or on a phone?**
Neither has been tested yet.

**It filled the wrong code. What now?**
If the page says so, CaptchaFill clicks the CAPTCHA for you; otherwise click it yourself. Then [report which letters were confused](https://github.com/tejaswin-amara/CaptchaFill-for-KLU-ERP/issues/new). The most common mix-up is `i` and `l`.

<details>
<summary><b>How it works</b></summary>
<br>

1. `content.js` finds the CAPTCHA image and its field.
2. The image's transparency becomes a 120 by 50 grid of letter shapes.
3. A small CRNN model reads the shapes with ONNX Runtime Web 1.16.3.
4. The code is filled only if every letter reaches the limit in `model/crnn.json` and the code as a whole is likely enough.

The model was trained from scratch on synthetic images.

</details>

<details>
<summary><b>Development</b></summary>
<br>

You need Node.js 20 or newer and Python 3.10 or newer. There is nothing to build.

```bash
npm run check
python scripts/package_extension.py --output dist/captchafill-for-klu-erp.zip
```

</details>

## More

[Contributing](CONTRIBUTING.md), [support](SUPPORT.md), [security](SECURITY.md) and [privacy](docs/PRIVACY.md).

Original code is licensed under [Apache 2.0](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md) for bundled components.
