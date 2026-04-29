// Default board for `opendesignr init`. Uses primitives + tokens exposed on window.
// Edit this file → save → tab auto-reloads.

const { Box, Card, Text, Stack } = window;
const T = window.TOKENS;

function Hello() {
  return (
    <Box width={1320} height={2868} bg={T.color.cream}>
      <Stack direction="column" gap={T.space[6]} style={{ padding: `${T.space[8] * 2}px ${T.space[7]}px` }}>
        <Text size={96} weight={800} color={T.color.brand} letterSpacing={-2.2}>
          Hello, OpenDesignr
        </Text>
        <Text size={40} weight={500} color={T.color.inkSoft} letterSpacing={-0.4}>
          Edit · Save · Watch the browser reload.
        </Text>

        <Box height={T.space[6]} />

        <Card padding={T.space[6]}>
          <Stack direction="column" gap={T.space[4]}>
            <Text size={32} weight={700} color={T.color.ink} style={{ textTransform: "uppercase", letterSpacing: 2 }}>
              Next steps
            </Text>
            <Text size={28} color={T.color.inkSoft} lineHeight={1.5}>
              1. Open boards/hello.jsx in your editor.
            </Text>
            <Text size={28} color={T.color.inkSoft} lineHeight={1.5}>
              2. Tweak any Text, Box, or Card above.
            </Text>
            <Text size={28} color={T.color.inkSoft} lineHeight={1.5}>
              3. Save — this page refreshes within ~100 ms.
            </Text>
            <Text size={28} color={T.color.inkSoft} lineHeight={1.5}>
              4. When ready: `opendesignr render` to export PNGs.
            </Text>
          </Stack>
        </Card>

        <Card padding={T.space[6]} style={{ background: T.color.coralSoft }}>
          <Stack direction="column" gap={T.space[3]}>
            <Text size={28} weight={700} color={T.color.brand} style={{ textTransform: "uppercase", letterSpacing: 2 }}>
              Add a new board
            </Text>
            <Text size={26} color={T.color.ink} lineHeight={1.5}>
              Drop a JSX file under <code>boards/</code>, register it in
              <code> opendesignr.config.js</code>, then visit
              <code> /?board=your-name</code>.
            </Text>
          </Stack>
        </Card>
      </Stack>
    </Box>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<Hello />);
