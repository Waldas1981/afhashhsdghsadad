# Research: a no-install anime editor and scene studio on GitHub

## Requirements and scope

- End users must not install an application, an editor or a Python environment. A static site runs directly in a browser. The optional photo model fetches browser assets on first use.
- Support **both** editing existing anime clips and generating new anime scenes, with distinct labels. Photo style transfer is not a substitute for anime scene generation.
- Keep local media on-device, expose failure and external-service boundaries honestly, and avoid paid services/API keys in the default workflow.

## Findings and implementation decisions

| Option | Finding | Decision |
| --- | --- | --- |
| [AnimeGANv2 PyTorch implementation](https://github.com/bryandlee/animegan2-pytorch) | The author publishes several pretrained generators and describes Face Portrait v2 as trained on 512×512 faces; the implementation is MIT-licensed. | Implemented optional browser-based still-photo style transfer; this is a learned filter, not arbitrary generation. |
| [AnimeGANv2 browser conversion](https://github.com/josephrocca/anime-gan-v2-web) | Includes an ONNX conversion of Face Portrait v2 and a working WASM browser example; reports WebGL issues with that conversion. | Implemented single-threaded ONNX Runtime Web WASM. The original ONNX file is pinned and verified; it avoids cross-origin-isolation headers on GitHub Pages. |
| [ComfyUI API discussion](https://github.com/Comfy-Org/ComfyUI/issues/6607) and [comfyui-kit](https://github.com/WyattAu/comfyui-kit) | Standard APIs include `POST /prompt`, `GET /history/{id}` and `GET /view?filename=…&subfolder=…&type=output`. | Implemented optional hosted generation: API-format workflow, prompt/seed injection, job polling and output retrieval. The endpoint must use HTTPS and allow CORS. No server or checkpoint is provisioned by this project. |
| [AnimateDiff](https://github.com/guoyww/AnimateDiff) and [ComfyUI AnimateDiff](https://github.com/SipherAGI/comfyui-animatediff) | Motion modules and a compatible diffusion checkpoint can generate video; this is GPU-heavy and normally runs server-side. | Supported as an optional user-provided ComfyUI workflow that returns MP4/WebM. The included example generates still images. No AnimateDiff weights are bundled. |
| [Anima WebGPU](https://github.com/joykst96/anima-webgpu) and [Anima Studio](https://github.com/sm079/anima-studio) | Browser-local anime text-to-image is possible, but published browser builds require multiple GB of weights and a capable WebGPU device; official Anima weights are not in the repositories. Anima Studio reports a 2–5 GB first-use download and the weights use a separate noncommercial model license. | Not bundled; the default local scene builder instead uses included artwork and procedural motion. This avoids silently requiring a multi-GB download or presenting an unlicensed model as a default. |
| [Mediabunny](https://github.com/Vanilagy/mediabunny) | Browser media toolkit supporting WebCodecs and reading/writing media; native codec support varies. | Not required for the current editor: native Canvas capture and MediaRecorder provide WebM/MP4 export in supporting browsers. Consider for a future MP4-first upgrade. |
| [ffmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm) | Multithreaded core needs `SharedArrayBuffer` and cross-origin isolation. | Not used; GitHub Pages cannot configure arbitrary response headers. |
| [ControlNet](https://github.com/lllyasviel/ControlNet) | Supports conditioning image generation on edges or depth; pretrained deployment needs model weights and a Python/GPU environment. | Not used by default; can be part of an optional hosted workflow. |

## Architecture

1. GitHub Pages hosts a static Vite-built editor, four original anime scene illustrations, a pinned ONNX photo model and the single-threaded WASM runtime. Photo model/runtime assets are fetched from the same origin on demand.
2. Canvas handles image/video previews, deterministic color effects and procedural scene animation. The local scene builder uses prompt keywords to select artwork, seeded particles, pan/zoom/pulse motion and MediaRecorder; it is not a learned generator.
3. The editor can submit an API-format workflow to a user-provided HTTPS/CORS-enabled ComfyUI endpoint, poll for completion and load the generated media. The standard default workflow uses `CheckpointLoaderSimple`, `CLIPTextEncode`, `EmptyLatentImage`, `KSampler`, `VAEDecode` and `SaveImage`; the checkpoint name must match what is installed on that endpoint. Custom workflows retain their checkpoint; standard text nodes and `KSampler` seeds are updated from the UI. Custom video nodes must output MP4/WebM for browser playback.
4. The timeline supports up to eight clips, per-clip trimming and a 60-second rendered aggregate; speed, transitions, speed lines and beat pulses are applied to preview and export. Audio beat detection uses a local Web Audio energy-peak heuristic, not a trained beat model.
5. GitHub Actions runs unit and real-browser tests and deploys static artifacts from `main` and the active working branch while its pull request remains open. No hosted inference service is provisioned.

## Quality and safety

- The UI explicitly distinguishes still-photo AI, procedural local artwork animation and hosted model generation. Local editing stays in the browser; hosted generation sends prompts to the endpoint selected by the user.
- Preview and export are capped predictably; 60-second aggregate export protects browser memory. Export runs in real time and preserves available audio; optional music can be mixed.
- Original/edited/split comparison is available. Users choose their own media and are responsible for rights to clips, music and artwork.
- The photo model is pinned to Git blob `6eac40035d84611c5262e4a1dd3edb39aab74670` and SHA-256 `d389e9ceddeca2a81aa6c6283c90a919a478f0c81762d3387261ec666a65ae61`. The conversion and upstream implementation are MIT-licensed; see [third-party notices](../public/THIRD_PARTY_NOTICES.txt).
