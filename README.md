# When Words Are Enough

**Valentine 2027 · An interactive rose made entirely of type.**

A seed starts as a jumble of characters. Plant it and it grows into a rose made from little ways to say *I love you*. Once it blooms, turn it around, find a language, or lift a phrase off a petal to read it.

## Run it locally

You’ll need Node.js 22 or newer. There’s nothing to install from npm.

```sh
npm test
npm run dev
```

Open the address printed by the preview server (normally `http://127.0.0.1:4173/`). The app loads animation data over HTTP, so opening the HTML through `file://` won’t work. `npm run build` writes a self-contained static site to `dist/`.

## The experience

- Drag to turn the seed or the finished rose. Scroll or pinch to zoom once it’s bloomed. The arrow keys rotate when the canvas has focus.
- **Plant the seed** starts both the growth and the original score. Pause pauses both. Skip goes to the final bloom.
- **Read** lifts one phrase at a time off a petal. **Find a language** browses or searches the full list. Click away from a close-up or select **Overview** to return to the whole rose.
- **Replay** resets to the seed. Reduced-motion settings skip the main camera transitions.

## How it works

Blender growth is sampled into **65 poses across 384 source frames**. The browser interpolates those samples to attach actual glyphs to the growing plant. Neither renderer paints a solid stem, leaf, or petal behind the text. A depth field estimated from the ink itself softens the letters behind foreground layers as the rose turns. The same poses and lettering drive the Three.js/WebGL view and the Canvas fallback.

The count is **32,800 phrase placements**, not 32,800 translations. The editable list has **149 language entries and 146 distinct written phrases**: some languages share a written form. The seed separately uses **1,136 jumbled character placements**. The original score is bundled locally; there are no streaming embeds, API keys, or runtime service dependencies.

| Where | What |
| --- | --- |
| `v3/phrases.tsv` | Editable language names, ISO codes, phrases, and usage notes |
| `v3/rose.js`, `v3/paper.js` | Animation, camera, WebGL, and Canvas rendering |
| `v3/ink-depth.js`, `v3/pose-codec.js` | View-dependent ink shading and lossless pose decoding |
| `v3/assets/` | Baked poses, shaped text atlas, and the score |
| `v3/ink.py`, `v3/export_plant.py`, `v3/score.py` | Optional tools for regenerating assets |
| `scripts/verify.mjs` | Pose integrity, phrase counts, search, and animation checks |

The bundled assets are enough to run and deploy the site; the editable Blender scene is not part of this web export. To rebuild the atlas after editing the TSV, run `python ink.py` from `v3/` with Noto fonts, Pillow with RAQM, fontTools, and fontconfig installed. To regenerate the score, `python v3/score.py` uses NumPy, SciPy, and FFmpeg.

## Publish

Push the source to an empty GitHub repository. For an optional public demo, set **Settings → Pages → Source → GitHub Actions** (where your plan and repository visibility support it). Then manually run **Deploy rose to GitHub Pages** on `main` from the Actions tab. Nothing deploys just because you push. All app URLs are relative so a GitHub Pages repository subpath works.

The only bundled third-party runtime is Three.js. Its [MIT notice](v3/vendor/THREE-LICENSE.txt) stays with the distribution. The text atlas is rasterized from Noto fonts; no font binaries are bundled.
