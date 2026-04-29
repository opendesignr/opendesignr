// OpenDesignr motion primitives — Motion and Lottie.
// Exposed on window.* so boards can use them without imports.

(function () {
  const DOTLOTTIE_SRC = "https://esm.sh/@lottiefiles/dotlottie-web?bundle";
  const React = window.React;
  const { useEffect, useMemo, useRef } = React;

  const registry = window.__bwMotion || createRegistry();
  window.__bwMotion = registry;

  function createRegistry() {
    const items = new Map();
    return {
      register(item) {
        items.set(item.id, item);
        return () => items.delete(item.id);
      },
      duration() {
        let max = 0;
        items.forEach((item) => {
          max = Math.max(max, Number(item.durationMs) || 0);
        });
        return max;
      },
      snapshot() {
        return Array.from(items.values()).map((item) => ({
          id: item.id,
          type: item.type,
          durationMs: Number(item.durationMs) || 0,
        }));
      },
      async ready() {
        await Promise.all(Array.from(items.values()).map((item) => {
          return typeof item.ready === "function" ? item.ready() : undefined;
        }));
      },
      async seek(time) {
        await this.ready();
        const max = this.duration();
        const ms = time === "start" ? 0 : time === "end" ? max : Number(time) || 0;
        await Promise.all(Array.from(items.values()).map((item) => {
          return typeof item.seek === "function" ? item.seek(ms) : undefined;
        }));
      },
    };
  }

  function loadDotLottieModule() {
    if (!window.__bwDotLottieModule) {
      window.__bwDotLottieModule = import(DOTLOTTIE_SRC);
    }
    return window.__bwDotLottieModule;
  }

  function Motion({
    as = "div",
    id,
    from = {},
    to = {},
    keyframes,
    duration = 600,
    delay = 0,
    ease = "ease",
    loop = false,
    direction = "normal",
    autoplay = true,
    style,
    children,
    ...rest
  }) {
    const ref = useRef(null);
    const motionId = useMemo(() => id || `motion-${Math.random().toString(36).slice(2)}`, [id]);
    const frames = keyframes || [from, to];
    const durationMs = Math.max(1, Number(duration) + Number(delay || 0));

    useEffect(() => {
      const el = ref.current;
      if (!el || typeof el.animate !== "function") return undefined;
      const animation = el.animate(frames, {
        duration: Number(duration),
        delay: Number(delay) || 0,
        easing: ease,
        iterations: loop ? Infinity : 1,
        direction,
        fill: "both",
      });
      if (autoplay) animation.play();
      else animation.pause();

      const unregister = registry.register({
        id: motionId,
        type: "native",
        durationMs,
        ready: () => animation.ready.catch(() => undefined),
        seek: async (ms) => {
          await animation.ready.catch(() => undefined);
          animation.pause();
          animation.currentTime = Math.max(0, Math.min(durationMs, ms));
        },
      });

      return () => {
        unregister();
        animation.cancel();
      };
    }, [motionId, JSON.stringify(frames), duration, delay, ease, loop, direction, autoplay]);

    return React.createElement(as, { ...rest, ref, style }, children);
  }

  function Lottie({
    id,
    src,
    width = "100%",
    height = "100%",
    loop = false,
    autoplay = true,
    speed = 1,
    duration = 1000,
    animationId,
    themeId,
    useFrameInterpolation = true,
    style,
    ...rest
  }) {
    const ref = useRef(null);
    const dotLottieRef = useRef(null);
    const motionId = useMemo(() => id || `lottie-${Math.random().toString(36).slice(2)}`, [id]);
    const durationMs = Math.max(1, Number(duration) || 1000);

    useEffect(() => {
      let disposed = false;
      let unregister = () => {};
      let readyResolve;
      const ready = new Promise((resolve) => {
        readyResolve = resolve;
        setTimeout(resolve, 4000);
      });

      loadDotLottieModule()
        .then((mod) => {
          if (disposed || !ref.current) return;
          const DotLottie = mod.DotLottie;
          if (!DotLottie) throw new Error("DotLottie export not found");

          const canvas = document.createElement("canvas");
          canvas.style.width = typeof width === "number" ? `${width}px` : width;
          canvas.style.height = typeof height === "number" ? `${height}px` : height;
          canvas.style.display = "block";
          ref.current.replaceChildren(canvas);

          const dotLottie = new DotLottie({
            canvas,
            src,
            autoplay,
            loop,
            speed,
            animationId,
            themeId,
            useFrameInterpolation,
            renderConfig: {
              autoResize: true,
              freezeOnOffscreen: false,
              devicePixelRatio: window.devicePixelRatio,
            },
          });
          dotLottieRef.current = dotLottie;
          dotLottie.addEventListener("load", readyResolve);
          dotLottie.addEventListener("loadError", readyResolve);

          unregister = registry.register({
            id: motionId,
            type: "lottie",
            durationMs,
            ready: () => ready,
            seek: async (ms) => {
              await ready;
              const dotLottie = dotLottieRef.current;
              if (!dotLottie) return;
              if (typeof dotLottie.pause === "function") dotLottie.pause();
              const totalFrames = Number(dotLottie.totalFrames) || 60;
              const frame = Math.round((Math.max(0, Math.min(durationMs, ms)) / durationMs) * totalFrames);
              if (typeof dotLottie.setFrame === "function") {
                dotLottie.setFrame(frame);
              }
            },
          });
        })
        .catch((err) => {
          console.warn("[boardwright] Lottie load failed:", err);
          readyResolve();
        });

      return () => {
        disposed = true;
        unregister();
        if (dotLottieRef.current && typeof dotLottieRef.current.destroy === "function") {
          dotLottieRef.current.destroy();
        }
        dotLottieRef.current = null;
      };
    }, [motionId, src, width, height, loop, autoplay, speed, durationMs, animationId, themeId, useFrameInterpolation]);

    return <div {...rest} ref={ref} style={{ width, height, lineHeight: 0, ...(style || {}) }} />;
  }

  window.Motion = Motion;
  window.Lottie = Lottie;
})();
