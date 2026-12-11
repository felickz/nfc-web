# NFC Web

Read and write NFC Data Exchange Format (NDEF) tags in your browser. NFC Web can write links and plain text and display the records it reads. Tag data stays in the page. The site has no backend or runtime dependencies.

**Live site** · [felickz.github.io/nfc-web](https://felickz.github.io/nfc-web/)

## Try it on a phone

Open the site in Chrome on an NFC-enabled Android phone. Turn on NFC in Android settings and keep the phone unlocked.

1. Open **Write**, choose **Link** or **Text**, and enter a value.
2. Tap **Write to tag**, grant NFC access if prompted, and hold a writable NDEF tag against the back of the phone until the site confirms the write. This replaces the tag’s existing contents.
3. Move the tag away, switch to **Read**, tap **Start scanning**, and bring the tag back to see the saved record.

## Develop locally

From the repository root, run `python3 -m http.server 8765 --directory docs` and open `http://localhost:8765` to check the interface. Physical NFC testing requires a compatible phone and the HTTPS site.

Run `node --test` with Node.js 22 or newer to check record creation, validation, and decoding. The GitHub Actions workflow runs the tests and deploys `docs/` to GitHub Pages on pushes to `main`.

## License and security

NFC Web is available under the [MIT License](LICENSE). To report a vulnerability privately, see [SECURITY.md](SECURITY.md).
