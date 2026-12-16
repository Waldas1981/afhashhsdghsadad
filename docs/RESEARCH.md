# Research: a no-install anime editor on GitHub

## Requirements and scope

- End users must not install an application, an editor or a Python environment. A static site runs directly in a browser; the browser may fetch model/runtime assets from the same site the first time.
- Support anime edits of existing media: real anime style transfer for stills, and practical cinematic grading/overlays for short video clips. No chatbot, generative video model or cloud backend is implied.
- Keep media local, expose failures honestly and avoid paid services/API keys in the default workflow.

## Findings and implementation decisions

| Option | Finding | Decision |
| --- | --- | --- |
| [AnimeGANv2 PyTorch implementation](https://github.com/bryandlee/animegan2-pytorch) | The author publishes several pretrained generators and describes Face Portrait v2 as trained on 512×512 faces; the implementation is MIT-licensed. | Implemented the face portrait model for optional browser-based still-image style transfer. It is a learned style transfer, not an arbitrary prompt-to-image model. |
| [AnimeGANv2 browser conversion](https://github.com/josephrocca/anime-gan-v2-web) | Includes an ONNX conversion of Face Portrait v2 and a working WASM browser example; reports WebGL issues with that conversion. | Implemented single-threaded ONNX Runtime Web WASM. The original (not int32-converted) ONNX file is pinned and verified; this avoids cross-origin-isolation headers on GitHub Pages. |
| [Mediabunny](https://github.com/Vanilagy/mediabunny) | A browser media toolkit supporting WebCodecs and reading/writing media; native codec support varies. | Not required for the MVP: native Canvas capture and MediaRecorder provide WebM/MP4 export in supporting browsers. Consider for a future MP4-first or offline encoding upgrade. |
| [ffmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm) | Runs FFmpeg in the browser; its multithreaded core needs `SharedArrayBuffer` and cross-origin isolation. | Not used; GitHub Pages cannot configure arbitrary response headers and no extra runtime dependency is needed for the MVP. |
| [ControlNet](https://github.com/lllyasviel/ControlNet) | Supports conditioning image generation on edges or depth; pretrained deployment requires additional model weights and a Python/GPU environment. | Not used in the static MVP; it could power a future optional cloud workflow. |

## Architecture

1. GitHub Pages hosts a static Vite-built browser editor, a pinned ONNX model and the single-threaded WASM runtime. The model and runtime are fetched from the same origin on demand.
2. Canvas handles image/video previews and deterministic color effects. ONNX Runtime Web handles optional neural image inference in the browser. The model input is 512×512 with aspect-preserving padding; output is blended with the original and capped at 2K for memory safety.
3. The editor exposes loading progress, a clear failure message and a fallback to deterministic effects. Original media is never uploaded by default.
4. GitHub Actions runs unit and real-browser tests and deploys static artifacts after changes reach `main`. GPU generation, arbitrary text-to-video and paid API services are not part of the default workflow.

## Quality and safety

- An adjustable blend with the original retains detail; the model can still change faces or fine features. The UI labels this as still-image AI, not generative video.
- Preview and export are capped predictably, and video exports are limited to 60-second segments to protect browser memory. Export runs in real time and preserves available audio; optional music can be mixed.
- Original/edited/split comparison is available. Users choose their own media and are responsible for rights to clips, music and artwork.
- The model is pinned to Git blob `6eac40035d84611c5262e4a1dd3edb39aab74670` and SHA-256 `d389e9ceddeca2a81aa6c6283c90a919a478f0c81762d3387261ec666a65ae61`. The conversion and upstream implementation are MIT-licensed; see [third-party notices](../public/THIRD_PARTY_NOTICES.txt).
