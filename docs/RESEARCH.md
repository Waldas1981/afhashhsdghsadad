# Research: a no-install anime editor on GitHub

## Requirements and scope

- End users must not install an application, an editor or a Python environment. A static site runs directly in a browser; the browser may fetch model/runtime assets from the same site the first time.
- Support anime edits of existing media: real anime style transfer for stills, and practical cinematic grading/overlays for short video clips. Do not imply a chatbot, generative video model or cloud backend exists when it does not.
- Keep media local, expose failures honestly and avoid paid services/API keys in the default workflow.

## Findings

| Option | Finding | Decision |
| --- | --- | --- |
| [AnimeGANv2 PyTorch implementation](https://github.com/bryandlee/animegan2-pytorch) | The author publishes several pretrained generators and describes Face Portrait v2 as trained on 512×512 faces; the implementation is MIT-licensed. | Use the face portrait model for optional browser-based still-image style transfer; distinguish its license from other checkpoints. |
| [AnimeGANv2 browser conversion](https://github.com/josephrocca/anime-gan-v2-web) | Includes an ONNX conversion of Face Portrait v2 and a working WASM browser example; reports WebGL issues with that conversion. | Investigate single-threaded ONNX Runtime Web WASM, which avoids cross-origin-isolation headers on GitHub Pages. |
| [Mediabunny](https://github.com/Vanilagy/mediabunny) | A browser media toolkit that supports WebCodecs encoding and reading/writing video formats; native codec support varies. | Consider for video export only if a robust browser fallback is provided. |
| [ffmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm) | Runs FFmpeg in the browser; the multithreaded core needs `SharedArrayBuffer` and cross-origin isolation. | Not necessary for a first static-site implementation. |
| [ControlNet](https://github.com/lllyasviel/ControlNet) | Supports conditioning image generation on edges or depth; pretrained deployment requires additional model weights and a Python/GPU environment. | Not used in the static MVP; it could power a future optional cloud workflow. |

## Proposed architecture

1. GitHub Pages hosts a static browser editor and any model/runtime assets that can be redistributed under their licenses.
2. Canvas handles image/video previews and deterministic color effects. ONNX Runtime Web handles optional neural image inference in the browser.
3. The editor exposes a clear status while loading a model and a fallback if the model fails. Original media is never uploaded by default.
4. GitHub Actions runs tests and deploys static artifacts. GPU generation, arbitrary text-to-video and paid API services are not part of the default workflow.

## Quality and safety

- Use an adjustable blend with the original to retain facial detail; do not claim a model can generate arbitrary scenes or preserve all details.
- Keep preview and export at predictable resolutions and show progress and error states for long operations.
- Provide original/edited comparison and let users choose their own media. Users are responsible for rights to clips, music and artwork.
- Verify third-party model and software licenses separately; do not assume that a style name implies affiliation or permission to use copyrighted material.
