# Kira — browser-based anime editor

A no-install anime editor for GitHub Pages. The goal is to make existing photos and short clips look like anime edits, not to generate new footage from a prompt. The editor is being built as a static site so end users need only a modern browser.

## What is being built

- Real on-device anime-style transfer for images using a pretrained model; processing stays in the browser.
- Fast, controllable color grading, film grain, vignette and cinematic overlays for images and short video clips.
- Before/after preview, downloadable image output and browser video export; no accounts or API keys.
- GitHub Actions for tests and deployment to GitHub Pages; GitHub is not used as a GPU inference service.

See [research and architecture](docs/RESEARCH.md) for sources, trade-offs and limitations. No commercial or end-user quality claim is made about a model without checking its license and output.
