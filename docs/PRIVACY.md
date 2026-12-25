# Privacy notes

CaptchaFill reads CAPTCHA images inside your browser. It does not send them, your password or the code to an outside service.

## What it uses

- the CAPTCHA image, to read its letters
- the CAPTCHA field, to check whether it is empty and to fill it
- the field's appearance and the text around it (its form, or the whole login page if there is no form), to tell when the site rejects a code. This text is not stored or sent
- a click on the CAPTCHA image, so the site sends a new one after a rejection

## What it does not do

- read, store or send usernames, passwords, cookies or student records
- submit the login form
- keep CAPTCHA images or codes
- use analytics or tracking

## Where it runs

It runs only on `https://newerp.kluniversity.in/` and `https://klhb.vercel.app/`. The model and its software load from the extension itself. Those sites still communicate with your browser as usual, under their own privacy policies.

## Error messages

If something fails, an error is written to your browser's console. The recognised code is not included, and the message stays on your device unless you share it.

## Check it yourself

`manifest.json` lists the sites, and `content.js` contains the extension's own code. These notes describe the extension and are not legal advice.
