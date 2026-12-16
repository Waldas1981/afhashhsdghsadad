# Kira — browser-based anime editor

Kira is a no-install anime editor for GitHub Pages. Open the site in a modern browser, choose a photo or short video, and export your edit. There is no account, API key, backend, watermark or media upload.

## Features

- **Real on-device Anime AI:** optional pretrained AnimeGANv2 Face Portrait v2 style transfer for still photos, with adjustable blending. It runs in WebAssembly; it works best on clear portraits and may change fine details.
- **Cinematic video editing:** six looks, intensity, color boost, contrast, film grain, vignette, letterbox, aspect ratio and trimming up to 60 seconds. These effects are deterministic, not generative video AI.
- **Original/edited/split comparison**, PNG image export, and browser-supported WebM or MP4 video export. Optional music can be mixed into video; original audio is included when available.
- **Private by default:** media stays in the browser. The model and runtime are fetched from the same site only when Anime AI is first used. No software installation is required.
- **GitHub Actions:** tests and builds the static site, then deploys to GitHub Pages when changes reach `main`.

## Use it

1. Open the hosted site (after Pages is deployed), or use the Arena live preview.
2. Upload a JPG, PNG, WebP, MP4 or WebM file, or try the included original demo scene.
3. Pick a look. For photos, optionally click **Apply anime AI**; the first run fetches about 20 MB of model/runtime assets and may take a while on slower devices.
4. Use **Split** to compare, then click **Export edit**. Video exports run in real time; keep the tab open. Chrome or Edge is recommended for video export.

The static site is deployed from `main` by GitHub Actions. The expected Pages URL for this repository is `https://waldas1981.github.io/afhashhsdghsadad/` once Pages is enabled and the workflow has run. The pull request itself does not publish to Pages.

## Development

Requires Node.js 22+ and npm for contributors only; end users need neither.

```sh
npm ci
npm run dev       # prepares model/runtime assets and starts Vite
npm test          # unit tests
npm run test:e2e  # Chromium browser tests, including real model inference and video export
npm run build     # static output in dist/
```

The model is pinned to a GitHub blob and verified by SHA-256 at build time; it is deliberately not checked into Git. Runtime WASM assets are copied from the pinned npm dependency. The build needs internet access to fetch the model once; subsequent builds reuse the verified local copy. The demo artwork is an original generated illustration included for demonstration.

See [research and architecture](docs/RESEARCH.md) and [third-party notices](public/THIRD_PARTY_NOTICES.txt). Only edit media and music you own or have permission to use.
