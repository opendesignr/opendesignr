// OpenDesignr default primitives — Box, Card, Text, Button, Stack.
// Each is exposed on window.* so boards can pick them up without imports.

function Box({ top, left, right, bottom, width, height, bg, radius, shadow, padding, children, style }) {
  const T = window.TOKENS;
  const base = {
    position: top != null || left != null || right != null || bottom != null ? "absolute" : "relative",
    top, left, right, bottom, width, height,
    background: bg ?? "transparent",
    borderRadius: radius ?? 0,
    boxShadow: shadow ?? "none",
    padding,
    boxSizing: "border-box",
    fontFamily: T.font.family,
  };
  return <div style={{ ...base, ...(style || {}) }}>{children}</div>;
}

function Card({ top, left, width, padding, children, style }) {
  const T = window.TOKENS;
  return (
    <Box
      top={top}
      left={left}
      width={width}
      bg={T.color.white}
      radius={T.radius.xl}
      shadow={T.shadow.md}
      padding={padding ?? T.space[5]}
      style={style}
    >
      {children}
    </Box>
  );
}

function Text({ size = 24, weight = 500, color, letterSpacing = -0.2, lineHeight = 1.2, children, style }) {
  const T = window.TOKENS;
  return (
    <div
      style={{
        fontFamily: T.font.family,
        fontSize: size,
        fontWeight: weight,
        color: color ?? T.color.ink,
        letterSpacing,
        lineHeight,
        ...(style || {}),
      }}
    >
      {children}
    </div>
  );
}

function Button({ label, variant = "primary", size = 24, onClick, style }) {
  const T = window.TOKENS;
  const styles = variant === "primary"
    ? { background: T.color.brand, color: T.color.white }
    : { background: T.color.white, color: T.color.ink, border: `1px solid ${T.color.ink}` };
  return (
    <button
      onClick={onClick}
      style={{
        fontFamily: T.font.family,
        fontSize: size,
        fontWeight: 700,
        padding: `${T.space[3]}px ${T.space[5]}px`,
        borderRadius: T.radius.lg,
        border: "none",
        cursor: "pointer",
        letterSpacing: -0.2,
        ...styles,
        ...(style || {}),
      }}
    >
      {label}
    </button>
  );
}

function Stack({ direction = "column", gap = 16, align = "stretch", justify = "flex-start", children, style }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: direction,
        gap,
        alignItems: align,
        justifyContent: justify,
        ...(style || {}),
      }}
    >
      {children}
    </div>
  );
}

window.Box = Box;
window.Card = Card;
window.Text = Text;
window.Button = Button;
window.Stack = Stack;
