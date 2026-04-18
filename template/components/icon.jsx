// Icon — lazy-loads SVG from /icons/<name>.svg and renders as React path elements.
// Usage: <Icon name="heart" size={32} color="#FF5E7E" />
// Drop SVG files into ./icons/. For single- or multi-path icons, paths inherit `color` via `currentColor`.

(function () {
  const cache = new Map(); // name -> Promise<ParsedIcon | null>

  function parseSvg(text) {
    try {
      const doc = new DOMParser().parseFromString(text, "image/svg+xml");
      const root = doc.querySelector("svg");
      if (!root) return null;
      const viewBox = root.getAttribute("viewBox") || "0 0 24 24";
      const shapes = [];
      root.querySelectorAll("path, circle, rect, line, polyline, polygon").forEach((node) => {
        const attrs = {};
        for (const a of Array.from(node.attributes)) {
          // Skip fill colors that hard-code; we want currentColor.
          if (a.name === "fill" && a.value !== "none") continue;
          attrs[a.name] = a.value;
        }
        shapes.push({ tag: node.tagName.toLowerCase(), attrs });
      });
      return { viewBox, shapes };
    } catch (e) {
      return null;
    }
  }

  function fetchIcon(name) {
    if (!cache.has(name)) {
      cache.set(
        name,
        fetch(`/icons/${encodeURIComponent(name)}.svg`)
          .then((r) => (r.ok ? r.text() : Promise.reject(new Error("missing"))))
          .then(parseSvg)
          .catch(() => null),
      );
    }
    return cache.get(name);
  }

  function Icon({ name, size = 24, color, weight = "regular" }) {
    const [icon, setIcon] = React.useState(null);
    React.useEffect(() => {
      let alive = true;
      fetchIcon(name).then((res) => {
        if (alive) setIcon(res);
      });
      return () => {
        alive = false;
      };
    }, [name]);

    const wrapStyle = {
      display: "inline-flex",
      width: size,
      height: size,
      color: color ?? "currentColor",
      alignItems: "center",
      justifyContent: "center",
      fontWeight: weight === "semibold" ? 600 : weight === "bold" ? 700 : 400,
    };

    if (!icon) {
      return (
        <span
          style={{
            ...wrapStyle,
            border: "1px dashed rgba(0,0,0,0.2)",
            borderRadius: 4,
            fontSize: size * 0.4,
            color: "rgba(0,0,0,0.3)",
          }}
          title={`icon: ${name}`}
        >
          ?
        </span>
      );
    }

    return (
      <span style={wrapStyle} aria-hidden="true">
        <svg width={size} height={size} viewBox={icon.viewBox} fill="currentColor">
          {icon.shapes.map((s, i) => React.createElement(s.tag, { key: i, ...s.attrs }))}
        </svg>
      </span>
    );
  }

  window.Icon = Icon;
})();
