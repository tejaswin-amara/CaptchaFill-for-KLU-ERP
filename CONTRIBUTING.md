# Contributing

Bug reports, fixes, tests and clearer documentation are all welcome. Read the [README](README.md) first, and open an issue before starting a large change.

## Limits

Please do not add:

- automatic form submission
- new CAPTCHA requests beyond the capped click after a rejection
- collection of passwords, codes or student data
- tracking, remote recognition or other network calls
- extra sites or browser permissions without a clear reason
- claims of guaranteed accuracy or official KLU approval

## Set up

You need Node.js 20 or newer and Python 3.10 or newer. There is nothing to build.

1. Fork the repository and create a branch from `main`.
2. Load the folder at `chrome://extensions` with **Load unpacked**.
3. Make your change, and add a test if behaviour changes.

## Before you open a pull request

```bash
npm run check
python scripts/package_extension.py --output dist/captchafill-for-klu-erp.zip
```

- Check that a code is filled, and that an unclear image leaves the field blank.
- Check that text you typed is never replaced.
- Update the README and [changelog](CHANGELOG.md) if users will notice the change.
- Say which browser you tested, or that you could not test in one.
- Remove personal data and codes from screenshots.

## Changing the model

- Use only training images you have the right to use, and never scrape the live portal.
- Keep the input at `[batch, 1, 50, 120]` and the output at `[batch, 30, 27]`.
- Report accuracy with the number and type of test images.
- Record where the model came from in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Contributions are accepted under the [Apache 2.0 licence](LICENSE).
