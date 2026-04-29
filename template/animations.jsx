// OpenDesignr animation framework — Stage, Sprite, easings, helpers.
// Loaded only for video compositions (not for regular boards).
//
// Registers a single timeline with window.__bwMotion so `opendesignr export
// --format mp4|gif|frames` can seek the composition frame-by-frame and
// Playwright can screenshot each frame deterministically.
//
// Usage in a composition entry (videos/<name>.jsx):
//
//   function MyVideo() {
//     return <Stage width={1920} height={1080} duration={8}>
//       <Sprite start={0} end={3}><Scene1 /></Sprite>
//       <Sprite start={3} end={8}><Scene2 /></Sprite>
//     </Stage>;
//   }
//   ReactDOM.createRoot(document.getElementById("root")).render(<MyVideo />);

(function () {
  const React = window.React;
  const { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } = React;

  // ── Motion registry bootstrap ───────────────────────────────────────────
  // Stage registers itself with window.__bwMotion so emit-motion.ts can
  // frame-step the composition (`bw.seek(ms)` / `bw.duration()`). The
  // registry is normally created by components/motion.jsx, but that file
  // only ships with the board primitives — a project that scaffolds a video
  // BEFORE using any <Motion>/<Lottie> may not have it. Install a fallback
  // registry here so Stage always has something to plug into.
  //
  // Idempotent: if components/motion.jsx loads later (or already loaded)
  // its `window.__bwMotion || createRegistry()` pattern picks up ours and
  // everyone shares the same Map.
  if (!window.__bwMotion) {
    const items = new Map();
    window.__bwMotion = {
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
        await Promise.all(Array.from(items.values()).map((item) =>
          typeof item.ready === "function" ? item.ready() : undefined,
        ));
      },
      async seek(time) {
        await this.ready();
        const max = this.duration();
        const ms = time === "start" ? 0 : time === "end" ? max : Number(time) || 0;
        await Promise.all(Array.from(items.values()).map((item) =>
          typeof item.seek === "function" ? item.seek(ms) : undefined,
        ));
      },
    };
  }

  // ── Easings ──────────────────────────────────────────────────────────────
  const Easing = {
    linear: (t) => t,
    easeInQuad:    (t) => t * t,
    easeOutQuad:   (t) => t * (2 - t),
    easeInOutQuad: (t) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
    easeInCubic:    (t) => t * t * t,
    easeOutCubic:   (t) => (--t) * t * t + 1,
    easeInOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : (t - 1) * (2 * t - 2) * (2 * t - 2) + 1),
    easeInQuart:    (t) => t * t * t * t,
    easeOutQuart:   (t) => 1 - (--t) * t * t * t,
    easeInOutQuart: (t) => (t < 0.5 ? 8 * t * t * t * t : 1 - 8 * (--t) * t * t * t),
    easeInExpo:  (t) => (t === 0 ? 0 : Math.pow(2, 10 * (t - 1))),
    easeOutExpo: (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t)),
    easeInOutExpo: (t) => {
      if (t === 0) return 0;
      if (t === 1) return 1;
      if (t < 0.5) return 0.5 * Math.pow(2, 20 * t - 10);
      return 1 - 0.5 * Math.pow(2, -20 * t + 10);
    },
    easeInSine:    (t) => 1 - Math.cos((t * Math.PI) / 2),
    easeOutSine:   (t) => Math.sin((t * Math.PI) / 2),
    easeInOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
    easeOutBack: (t) => {
      const c1 = 1.70158, c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    },
    easeInBack: (t) => {
      const c1 = 1.70158, c3 = c1 + 1;
      return c3 * t * t * t - c1 * t * t;
    },
    easeInOutBack: (t) => {
      const c1 = 1.70158, c2 = c1 * 1.525;
      return t < 0.5
        ? (Math.pow(2 * t, 2) * ((c2 + 1) * 2 * t - c2)) / 2
        : (Math.pow(2 * t - 2, 2) * ((c2 + 1) * (t * 2 - 2) + c2) + 2) / 2;
    },
    easeOutElastic: (t) => {
      const c4 = (2 * Math.PI) / 3;
      if (t === 0) return 0;
      if (t === 1) return 1;
      return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
    },
  };

  // ── Helpers ──────────────────────────────────────────────────────────────
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const lerp  = (a, b, t) => a + (b - a) * t;

  // interpolate([t0, t1, ...], [v0, v1, ...], ease?) → (t) => value
  // Maps t across keyframes, with optional per-segment easing.
  function interpolate(input, output, ease = Easing.linear) {
    return (t) => {
      if (t <= input[0]) return output[0];
      const last = input.length - 1;
      if (t >= input[last]) return output[last];
      for (let i = 0; i < last; i++) {
        if (t >= input[i] && t <= input[i + 1]) {
          const span = input[i + 1] - input[i];
          const local = span === 0 ? 0 : (t - input[i]) / span;
          const easeFn = Array.isArray(ease) ? (ease[i] || Easing.linear) : ease;
          return lerp(output[i], output[i + 1], easeFn(local));
        }
      }
      return output[last];
    };
  }

  // animate({from, to, start, end, ease}) → (t) => value
  function animate({ from = 0, to = 1, start = 0, end = 1, ease = Easing.easeInOutCubic }) {
    return (t) => {
      if (t <= start) return from;
      if (t >= end) return to;
      const local = (t - start) / (end - start);
      return from + (to - from) * ease(local);
    };
  }

  // ── Timeline & Sprite contexts ───────────────────────────────────────────
  const TimelineContext = createContext({ time: 0, duration: 10, playing: false });
  const SpriteContext   = createContext({ localTime: 0, progress: 0, duration: 0, visible: false });
  const useTime     = () => useContext(TimelineContext).time;
  const useTimeline = () => useContext(TimelineContext);
  const useSprite   = () => useContext(SpriteContext);

  // ── <Sprite start end keepMounted> ───────────────────────────────────────
  // Only renders children while the playhead is inside [start, end].
  // Children receive { localTime, progress, duration, visible } via useSprite().
  function Sprite({ start = 0, end = Infinity, keepMounted = false, children }) {
    const { time } = useTimeline();
    const visible = time >= start && time <= end;
    if (!visible && !keepMounted) return null;

    const duration = end - start;
    const localTime = Math.max(0, time - start);
    const progress = duration > 0 && isFinite(duration)
      ? clamp(localTime / duration, 0, 1)
      : 0;
    const value = { localTime, progress, duration, visible };

    return React.createElement(
      SpriteContext.Provider,
      { value },
      typeof children === "function" ? children(value) : children,
    );
  }

  // ── <TextSprite> — fade + rise on entry, fade + drift on exit ────────────
  function TextSprite({
    text,
    x = 0, y = 0,
    size = 48,
    color = "#111",
    font = 'Inter, system-ui, sans-serif',
    weight = 600,
    entryDur = 0.45,
    exitDur = 0.35,
    entryEase = Easing.easeOutBack,
    exitEase = Easing.easeInCubic,
    align = "left",
    letterSpacing = "-0.01em",
  }) {
    const { localTime, duration } = useSprite();
    const exitStart = Math.max(0, duration - exitDur);

    let opacity = 1, ty = 0;
    if (localTime < entryDur) {
      const t = entryEase(clamp(localTime / entryDur, 0, 1));
      opacity = t;
      ty = (1 - t) * 16;
    } else if (localTime > exitStart && isFinite(duration)) {
      const t = exitEase(clamp((localTime - exitStart) / exitDur, 0, 1));
      opacity = 1 - t;
      ty = -t * 8;
    }

    const translateX = align === "center" ? "-50%" : align === "right" ? "-100%" : "0";
    return (
      <div style={{
        position: "absolute", left: x, top: y,
        transform: `translate(${translateX}, ${ty}px)`,
        opacity,
        fontFamily: font, fontSize: size, fontWeight: weight, color, letterSpacing,
        whiteSpace: "pre", lineHeight: 1.1,
        willChange: "transform, opacity",
      }}>
        {text}
      </div>
    );
  }

  // ── <ImageSprite> — scale+fade entry, optional Ken Burns drift on hold ──
  function ImageSprite({
    src,
    x = 0, y = 0, width = 400, height = 300,
    entryDur = 0.6,
    exitDur = 0.4,
    kenBurns = false,
    kenBurnsScale = 1.08,
    radius = 12,
    fit = "cover",
    placeholder = null,
  }) {
    const { localTime, duration } = useSprite();
    const exitStart = Math.max(0, duration - exitDur);

    let opacity = 1, scale = 1;
    if (localTime < entryDur) {
      const t = Easing.easeOutCubic(clamp(localTime / entryDur, 0, 1));
      opacity = t;
      scale = 0.96 + 0.04 * t;
    } else if (localTime > exitStart && isFinite(duration)) {
      const t = Easing.easeInCubic(clamp((localTime - exitStart) / exitDur, 0, 1));
      opacity = 1 - t;
      scale = (kenBurns ? kenBurnsScale : 1) + 0.02 * t;
    } else if (kenBurns) {
      const holdSpan = exitStart - entryDur;
      const holdT = holdSpan > 0 ? (localTime - entryDur) / holdSpan : 0;
      scale = 1 + (kenBurnsScale - 1) * clamp(holdT, 0, 1);
    }

    const content = placeholder ? (
      <div style={{
        width: "100%", height: "100%",
        display: "flex", alignItems: "center", justifyContent: "center",
        background: "repeating-linear-gradient(135deg, #e9e6df 0 10px, #dcd8cf 10px 20px)",
        color: "#6b6458",
        fontFamily: "JetBrains Mono, ui-monospace, monospace",
        fontSize: 13, letterSpacing: "0.04em", textTransform: "uppercase",
      }}>
        {placeholder.label || "image"}
      </div>
    ) : (
      <img src={src} alt="" style={{ width: "100%", height: "100%", objectFit: fit, display: "block" }} />
    );

    return (
      <div style={{
        position: "absolute", left: x, top: y, width, height,
        opacity, transform: `scale(${scale})`, transformOrigin: "center",
        borderRadius: radius, overflow: "hidden",
        willChange: "transform, opacity",
      }}>
        {content}
      </div>
    );
  }

  // ── <RectSprite> — primitive rectangle with scale-in entry ──────────────
  function RectSprite({
    x = 0, y = 0, width = 100, height = 100,
    color = "#111", radius = 8,
    entryDur = 0.4, exitDur = 0.3,
    render,
  }) {
    const ctx = useSprite();
    const { localTime, duration } = ctx;
    const exitStart = Math.max(0, duration - exitDur);

    let opacity = 1, scale = 1;
    if (localTime < entryDur) {
      const t = Easing.easeOutBack(clamp(localTime / entryDur, 0, 1));
      opacity = clamp(localTime / entryDur, 0, 1);
      scale = 0.4 + 0.6 * t;
    } else if (localTime > exitStart && isFinite(duration)) {
      const t = Easing.easeInQuad(clamp((localTime - exitStart) / exitDur, 0, 1));
      opacity = 1 - t;
      scale = 1 - 0.15 * t;
    }

    const overrides = render ? render(ctx) : {};
    return (
      <div style={{
        position: "absolute", left: x, top: y, width, height,
        background: color, borderRadius: radius,
        opacity, transform: `scale(${scale})`, transformOrigin: "center",
        willChange: "transform, opacity",
        ...overrides,
      }} />
    );
  }

  // ── <Stage> — root timeline container ─────────────────────────────────────
  // Drives the rAF playback loop, auto-fits the canvas to the viewport, wires
  // up keyboard shortcuts, persists the playhead to localStorage, and
  // registers with window.__bwMotion so the export pipeline can seek it.
  function Stage({
    width = 1920,
    height = 1080,
    duration = 10,
    background = "#ffffff",
    loop = true,
    autoplay = true,
    persistKey = "bw-stage",
    controls = true,
    children,
  }) {
    const embedded = typeof window !== "undefined" && window.self !== window.top;
    const isRender = typeof document !== "undefined" && !!document.querySelector('meta[name="opendesignr:render"]');
    const showControls = controls && !embedded && !isRender;

    const [time, setTime] = useState(() => {
      try {
        const v = parseFloat(localStorage.getItem(persistKey + ":t") || "0");
        return isFinite(v) ? clamp(v, 0, duration) : 0;
      } catch { return 0; }
    });
    const [playing, setPlaying] = useState(autoplay && !isRender);
    const [hoverTime, setHoverTime] = useState(null);
    const [scale, setScale] = useState(1);

    const stageRef = useRef(null);
    const rafRef = useRef(null);
    const lastTsRef = useRef(null);

    // Persist playhead
    useEffect(() => {
      try { localStorage.setItem(persistKey + ":t", String(time)); } catch {}
    }, [time, persistKey]);

    // Auto-fit to viewport (skip if embedded in an iframe — parent handles it)
    useEffect(() => {
      if (embedded || isRender) { setScale(1); return; }
      const el = stageRef.current;
      if (!el) return;
      const barH = showControls ? 52 : 0;
      const measure = () => {
        const s = Math.min(
          el.clientWidth / width,
          (el.clientHeight - barH) / height,
          1,
        );
        setScale(Math.max(0.05, s));
      };
      measure();
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      window.addEventListener("resize", measure);
      return () => {
        ro.disconnect();
        window.removeEventListener("resize", measure);
      };
    }, [width, height, embedded, isRender, showControls]);

    // rAF playback
    useEffect(() => {
      if (!playing) { lastTsRef.current = null; return; }
      const step = (ts) => {
        if (lastTsRef.current == null) lastTsRef.current = ts;
        const dt = (ts - lastTsRef.current) / 1000;
        lastTsRef.current = ts;
        setTime((t) => {
          let next = t + dt;
          if (next >= duration) {
            if (loop) next = next % duration;
            else { next = duration; setPlaying(false); }
          }
          return next;
        });
        rafRef.current = requestAnimationFrame(step);
      };
      rafRef.current = requestAnimationFrame(step);
      return () => {
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        lastTsRef.current = null;
      };
    }, [playing, duration, loop]);

    // Keyboard: space = play/pause, ←/→ = seek, Home = reset
    useEffect(() => {
      if (!showControls) return;
      const onKey = (e) => {
        const tag = e.target && e.target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA") return;
        if (e.code === "Space") {
          e.preventDefault();
          setPlaying((p) => !p);
        } else if (e.code === "ArrowLeft") {
          setTime((t) => clamp(t - (e.shiftKey ? 1 : 0.1), 0, duration));
        } else if (e.code === "ArrowRight") {
          setTime((t) => clamp(t + (e.shiftKey ? 1 : 0.1), 0, duration));
        } else if (e.key === "0" || e.code === "Home") {
          setTime(0);
        }
      };
      window.addEventListener("keydown", onKey);
      return () => window.removeEventListener("keydown", onKey);
    }, [duration, showControls]);

    // Register with window.__bwMotion so emit-motion.ts can drive the export.
    // seek() resolves after 2 rAFs regardless of whether `time` actually
    // changed — React bails out of setTime(x) when x === current, so we
    // can't rely on a [time]-dependent useEffect (e.g. seek(0) while time=0).
    useEffect(() => {
      const registry = window.__bwMotion;
      if (!registry || typeof registry.register !== "function") return;
      const durationMs = duration * 1000;
      const unregister = registry.register({
        id: "bw-stage",
        type: "stage",
        durationMs,
        ready: () => Promise.resolve(),
        seek: (ms) => new Promise((resolve) => {
          setPlaying(false);
          setTime(clamp(Number(ms) / 1000, 0, duration));
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
      });
      return () => { unregister(); };
    }, [duration]);

    const displayTime = hoverTime != null ? hoverTime : time;
    const ctxValue = useMemo(
      () => ({ time: displayTime, duration, playing, setTime, setPlaying }),
      [displayTime, duration, playing],
    );

    // Render mode: canvas only, no chrome, no transform. Playwright captures
    // the #root element; Stage sizes #root to (width x height) via style.
    if (isRender) {
      return (
        <div style={{ width, height, background, position: "relative", overflow: "hidden" }}>
          <TimelineContext.Provider value={ctxValue}>{children}</TimelineContext.Provider>
        </div>
      );
    }

    return (
      <div
        ref={stageRef}
        style={{
          position: "absolute", inset: 0,
          display: "flex", flexDirection: "column",
          alignItems: "center",
          background: embedded ? "#ffffff" : "#0a0a0a",
          fontFamily: "Inter, system-ui, sans-serif",
        }}
      >
        <div style={{
          flex: 1, width: "100%",
          display: "flex", alignItems: "center", justifyContent: "center",
          overflow: "hidden", minHeight: 0,
        }}>
          <div
            style={{
              width, height, background,
              position: "relative",
              transform: `scale(${scale})`,
              transformOrigin: "center",
              flexShrink: 0,
              boxShadow: embedded ? "none" : "0 20px 60px rgba(0,0,0,0.4)",
              overflow: "hidden",
            }}
          >
            <TimelineContext.Provider value={ctxValue}>{children}</TimelineContext.Provider>
          </div>
        </div>

        {showControls ? (
          <PlaybackBar
            time={displayTime}
            duration={duration}
            playing={playing}
            onPlayPause={() => setPlaying((p) => !p)}
            onReset={() => setTime(0)}
            onSeek={(t) => setTime(t)}
            onHover={(t) => setHoverTime(t)}
          />
        ) : null}
      </div>
    );
  }

  // ── <PlaybackBar> — play/pause, scrub, hover preview, reset ──────────────
  function PlaybackBar({ time, duration, playing, onPlayPause, onReset, onSeek, onHover }) {
    const trackRef = useRef(null);
    const [dragging, setDragging] = useState(false);

    const timeFromEvent = useCallback((e) => {
      const rect = trackRef.current.getBoundingClientRect();
      const x = clamp((e.clientX - rect.left) / rect.width, 0, 1);
      return x * duration;
    }, [duration]);

    const onTrackMove = (e) => {
      if (!trackRef.current) return;
      const t = timeFromEvent(e);
      if (dragging) onSeek(t);
      else onHover(t);
    };
    const onTrackLeave = () => { if (!dragging) onHover(null); };
    const onTrackDown = (e) => {
      setDragging(true);
      const t = timeFromEvent(e);
      onSeek(t);
      onHover(null);
    };

    useEffect(() => {
      if (!dragging) return;
      const onUp = () => setDragging(false);
      const onMove = (e) => {
        if (!trackRef.current) return;
        onSeek(timeFromEvent(e));
      };
      window.addEventListener("mouseup", onUp);
      window.addEventListener("mousemove", onMove);
      return () => {
        window.removeEventListener("mouseup", onUp);
        window.removeEventListener("mousemove", onMove);
      };
    }, [dragging, timeFromEvent, onSeek]);

    const pct = duration > 0 ? (time / duration) * 100 : 0;
    const fmt = (t) => {
      const total = Math.max(0, t);
      const m = Math.floor(total / 60);
      const s = Math.floor(total % 60);
      const cs = Math.floor((total * 100) % 100);
      return `${m}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
    };
    const mono = "JetBrains Mono, ui-monospace, SFMono-Regular, monospace";

    return (
      <div style={{
        display: "flex", alignItems: "center", gap: 12,
        padding: "8px 16px", margin: "0 16px 12px",
        background: "rgba(20,20,20,0.92)",
        borderRadius: 10,
        color: "#f6f4ef",
        fontFamily: "Inter, system-ui, sans-serif",
        userSelect: "none", flexShrink: 0,
        width: "calc(100% - 32px)", maxWidth: 680,
        alignSelf: "center",
      }}>
        <IconButton onClick={onReset} title="Return to start (Home / 0)">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
            <path d="M3 2v10M12 2L5 7l7 5V2z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round"/>
          </svg>
        </IconButton>
        <IconButton onClick={onPlayPause} title="Play/pause (space)">
          {playing ? (
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <rect x="3" y="2" width="3" height="10" fill="currentColor"/>
              <rect x="8" y="2" width="3" height="10" fill="currentColor"/>
            </svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M3 2l9 5-9 5V2z" fill="currentColor"/>
            </svg>
          )}
        </IconButton>
        <div style={{
          fontFamily: mono, fontSize: 12, fontVariantNumeric: "tabular-nums",
          width: 64, textAlign: "right", color: "#f6f4ef",
        }}>
          {fmt(time)}
        </div>
        <div
          ref={trackRef}
          onMouseMove={onTrackMove}
          onMouseLeave={onTrackLeave}
          onMouseDown={onTrackDown}
          style={{ flex: 1, height: 22, position: "relative", cursor: "pointer", display: "flex", alignItems: "center" }}
        >
          <div style={{ position: "absolute", left: 0, right: 0, height: 4, background: "rgba(255,255,255,0.12)", borderRadius: 2 }}/>
          <div style={{ position: "absolute", left: 0, width: `${pct}%`, height: 4, background: "oklch(72% 0.12 250)", borderRadius: 2 }}/>
          <div style={{
            position: "absolute", left: `${pct}%`, top: "50%",
            width: 12, height: 12, marginLeft: -6, marginTop: -6,
            background: "#fff", borderRadius: 6,
            boxShadow: "0 2px 4px rgba(0,0,0,0.4)",
          }}/>
        </div>
        <div style={{
          fontFamily: mono, fontSize: 12, fontVariantNumeric: "tabular-nums",
          width: 64, textAlign: "left", color: "rgba(246,244,239,0.55)",
        }}>
          {fmt(duration)}
        </div>
      </div>
    );
  }

  function IconButton({ children, onClick, title }) {
    const [hover, setHover] = useState(false);
    return (
      <button
        onClick={onClick}
        title={title}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        style={{
          width: 28, height: 28,
          display: "flex", alignItems: "center", justifyContent: "center",
          background: hover ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.04)",
          border: "1px solid rgba(255,255,255,0.1)",
          borderRadius: 6, color: "#f6f4ef", cursor: "pointer", padding: 0,
          transition: "background 120ms",
        }}
      >
        {children}
      </button>
    );
  }

  Object.assign(window, {
    Easing, clamp, lerp, interpolate, animate,
    TimelineContext, SpriteContext,
    useTime, useTimeline, useSprite,
    Sprite, TextSprite, ImageSprite, RectSprite,
    Stage, PlaybackBar,
  });
})();
