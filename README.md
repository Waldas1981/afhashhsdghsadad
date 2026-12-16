# Kira — browser-based anime editor and scene studio

Kira is a no-install anime editor for GitHub Pages. Edit your own anime clips, or create a scene and then edit it in the same browser workspace. There is no account, watermark or default media upload. The UI runs on static GitHub Pages; real model generation is available through an optional hosted ComfyUI endpoint.

## Two workflows

### 1. Edit existing anime clips

- Add up to eight videos to a sequence, select or remove clips, and trim each clip. The full rendered sequence is capped at 60 seconds.
- Six looks, intensity, color boost, contrast, film grain, vignette, letterbox, speed (0.5×–2×), impact flash/fade transitions and speed lines.
- Optional music mixing and local audio beat detection; detected beats can pulse the video. Original clip audio is included when available.
- Original/edited/split comparison, PNG still export, and WebM or MP4 video export depending on browser support. Chrome or Edge is recommended for video; keep the tab open while it exports in real time.
- Optional **Anime AI** for still photos: real, on-device AnimeGANv2 Face Portrait v2 style transfer, with adjustable blending. It is not used to generate scenes or edit video frames.

### 2. Generate anime scenes

- **Local scene builder (works immediately):** choose from four original anime illustrations (neon city, sunset rooftop, forest shrine, action sky). Prompt keywords select a scene; you can override it. Pan, zoom, pulse or static camera; seeded rain, sparks, snow or fireflies; generate a still or a 3–8 second video. This is procedural animation of included artwork, **not a diffusion model** and not arbitrary prompt-to-image generation.
- **Hosted ComfyUI (optional):** enter your HTTPS/CORS-enabled endpoint and model checkpoint name, or upload a ComfyUI **API-format** workflow. The default workflow generates a still image; an appropriately configured custom workflow can return MP4/WebM video. The browser submits the prompt, polls job history and loads the result into the editor. No endpoint, GPU, model weights or API key is provisioned by Kira; prompts are sent to the endpoint you choose. [Example workflow](public/workflows/anime-image.json).
- Generated stills/videos enter the editor just like uploaded media and can be graded, compared and exported. This is distinct from photo style transfer.

## Use it

1. Open the hosted site after Pages is deployed, or use the Arena live preview.
2. For an existing edit, upload JPG, PNG, WebP, MP4 or WebM, or use the included original demo. In video mode, use **Add another clip to the sequence** for multiple clips.
3. For new scenes, select **Generate scenes**, choose a local scene or a hosted ComfyUI engine, enter a prompt and generate. The local builder is immediately available without a server.
4. Pick a look, compare, and click **Export edit**. No software installation is needed. The optional photo model fetches approximately 20 MB of model/runtime assets from the same site on first use; this is a browser download, not an application installation.

The GitHub Pages URL is `https://waldas1981.github.io/afhashhsdghsadad/`. GitHub Actions publishes from `main` and from this active working branch while the pull request remains open; opening a pull request alone does not publish. The protected `github-pages` environment remains reserved for `main`; the working branch uses `kira-pages-feature`. Only edit media and music you own or have permission to use.

## Development

Requires Node.js 22+ and npm for contributors only; end users need neither.

```sh
npm ci
npm run dev       # prepares model/runtime assets and starts Vite
npm test          # unit tests
npm run test:e2e  # Chromium browser tests, including real model inference and video export
npm run build     # static output in dist/
```

The photo model is pinned to a GitHub blob and verified by SHA-256 at build time; it is deliberately not checked into Git. Runtime WASM assets are copied from the pinned npm dependency. The build needs internet access to fetch the model once; subsequent builds reuse the verified local copy. The demo artwork is original generated illustration included for demonstration.

See [research and architecture](docs/RESEARCH.md) and [third-party notices](public/THIRD_PARTY_NOTICES.txt).
