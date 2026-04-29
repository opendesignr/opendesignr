---
name: dotlottie-web
description: Implement Lottie animations in OpenDesignr using the official LottieFiles dotLottie runtime. Invoke when adding, debugging, optimizing, exporting, or handing off Lottie or .lottie animations.
license: MIT
metadata:
  author: lottiefiles
  source: https://github.com/LottieFiles/dotlottie-web
---

# dotLottie in OpenDesignr

Use the official LottieFiles `@lottiefiles/dotlottie-web` runtime for Lottie work in OpenDesignr.

## Runtime choice

- Prefer `.lottie` over `.json` when available: smaller files, embedded assets, multiple animations, themes, slots, and state machines.
- Use `DotLottie`, not `DotLottieWorker`, for OpenDesignr capture/export flows because OpenDesignr needs deterministic frame seeking via `setFrame`.
- Use worker-based playback only for production handoff when the target app does not need synchronous frame capture.

## OpenDesignr component

OpenDesignr exposes `window.Lottie` from `components/motion.jsx`.

```jsx
const { Box, Lottie } = window;
const T = window.TOKENS;

function LoadingCard() {
  return (
    <Box width={640} height={360} bg={T.color.cream}>
      <Lottie
        src="/boards/assets/spinner.lottie"
        width={180}
        height={180}
        loop
        autoplay
        duration={1200}
        style={{ position: "absolute", left: 230, top: 72 }}
      />
    </Box>
  );
}
```

Use `duration` to tell OpenDesignr how long the animation timeline is for `frames`, `gif`, and `mp4` export. If the file contains multiple animations or themes, pass `animationId` and `themeId`.

## Capture and export

- Static exports seek motion before capture:
  - `opendesignr render --board hero --motion-at start`
  - `opendesignr export hero --format png --motion-at end`
  - `opendesignr export hero --format png --motion-at 450`
- Animated exports:
  - `opendesignr export hero --format frames --motion-duration 1200 --motion-fps 30`
  - `opendesignr export hero --format gif --motion-duration 1200 --motion-fps 24`
  - `opendesignr export hero --format mp4 --motion-duration 1200 --motion-fps 30`

GIF and MP4 require `ffmpeg`; use `frames` when ffmpeg is unavailable.

## dotLottie APIs to prefer

For direct runtime work, follow the official project pattern:

```js
import { DotLottie } from "@lottiefiles/dotlottie-web";

const dotLottie = new DotLottie({
  canvas,
  src: "/boards/assets/hero.lottie",
  autoplay: true,
  loop: true,
  renderConfig: {
    autoResize: true,
    freezeOnOffscreen: false,
    devicePixelRatio: window.devicePixelRatio,
  },
});

dotLottie.addEventListener("load", () => {
  dotLottie.pause();
  dotLottie.setFrame(0);
});
```

Clean up direct instances with `dotLottie.destroy()` when unmounting.

## Interactivity and customization

- State machines: use `.lottie` files with embedded state machines, then call `stateMachineFireEvent` or set state machine inputs.
- Themes: use `themeId` for embedded themes; use theme data only when the target app needs dynamic runtime theming.
- Slots: use slot APIs for brand colors, text, images, and scalar/vector overrides instead of editing the animation file manually.

Source: https://github.com/LottieFiles/dotlottie-web
