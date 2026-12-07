# Mirror challenge: can the phone judge a photo with private on-device AI?

Answer: no, not reliably, inside a small PWA on iPhone Safari. CHAD v13 uses a measured "Shot score" instead.

## Why not on-device AI

- Safari has no built-in model API. There is no Prompt API, no on-device LLM and no WebNN that a PWA can count on.
- TF.js or ONNX Runtime Web would have to ship the model with the app. Useful vision models (pose, aesthetics, CLIP-class) are 5 MB to 350 MB. That breaks the app's load budget and offline cache.
- iOS kills tabs that use too much memory. WebGL/WebGPU backends on iPhone are uneven across iOS versions. Results would differ between devices, so a fair crew contest is not possible.
- "Creativity", "pose" or "gym energy" have no ground truth. A model would give confident numbers with no basis. A body or pose judgement also risks body ranking, which CHAD does not do.
- Sending the photo to a cloud model breaks the privacy rule: the photo stays on the phone.

## What CHAD does instead: Shot score, method `craft-1`

Deterministic maths on a 256 px downscale of the photo, on the phone:

| Part | Measure | Points |
|---|---|---|
| Light | Mean brightness near mid-grey, less clipping | 0-25 |
| Contrast | Standard deviation of brightness | 0-25 |
| Sharpness | Variance of the Laplacian | 0-25 |
| Colour | Hasler-Susstrunk colourfulness | 0-25 |

- Total 0-100. The same code runs on every phone, so the same photo gets the same score.
- Label in the app: "Shot score · light, sharpness, colour. Measured on your phone." It is never called AI.
- The award category is the top part: best light, sharpest shot, boldest contrast or best colour.
- Only `{status, score, method, category}` can sync. The image never leaves the device (IndexedDB `chad-mirror13`).
- Photos earn no fitness points.

## Limits

- The score measures photo craft, not effort, fitness or looks. Captions joke about the shot only.
- A future on-device model can replace `craft-1` with a new method id. Scores of different methods must not be compared.
