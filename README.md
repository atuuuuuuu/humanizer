# Humanizer

Paste text, see which sentences read machine-made and why, then have Claude rewrite only those sentences. Facts, numbers and tone stay the same.

## Run

```sh
npm install
cp .env.example .env   # optional: ANTHROPIC_API_KEY; without it, rewrite runs `claude -p` on your Claude subscription
npm start              # http://localhost:5177
npm test
```

## How it works

- `public/detector.js` runs in the browser. It flags stock AI wording, formulaic openers, "not just X but Y", trailing "-ing" commentary, lists of three, em dashes and repeated openers. It also measures sentence-length variety (burstiness). The 0-100 score is a hand-tuned blend of these signals. It is a style check, not proof of authorship, and it does not measure perplexity.
- `server.js` sends the flagged sentences, with the full text as context, to `claude-opus-5-5`. It uses structured output and server-side refusal fallbacks. Only the indexes it asked for are accepted back.
- The review screen shows before and after for each sentence. A rewrite that drops a number starts unchecked.

## More by atu

- [Convrt](https://github.com/atuuuuuuu/Convrt): hold Shift while dragging a file to convert it (HEIC to JPG, MOV to MP4, images to PDF). macOS.
- [Wheelie](https://github.com/atuuuuuuu/Wheelie): reverse your mouse wheel and keep your trackpad natural. macOS.
- [Ejectr](https://github.com/atuuuuuuu/Ejectr): tells you which app is stopping a drive from ejecting. macOS.
- [Crispwall](https://github.com/atuuuuuuu/crispwall): make any picture a sharp wallpaper for your exact screen.
- [Hookline](https://github.com/atuuuuuuu/hookline): see the parts of every song on Spotify's progress bar and loop any part.
- [Unpacked](https://github.com/atuuuuuuu/unpacked): explore your Spotify, Instagram and YouTube data exports in the browser.
