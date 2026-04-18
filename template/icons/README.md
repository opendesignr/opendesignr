# Icons

Drop SVG files here, named `<slug>.svg`.

In boards:

```jsx
<Icon name="heart" size={48} color={T.color.brand} />
```

Rules:
- Use `fill="currentColor"` (or omit `fill`) so paths inherit the `color` prop.
- Keep `viewBox` set. Dimensions can be anything.
- Name matches filename: `icons/bolt.fill.svg` → `<Icon name="bolt.fill" />`.

Missing icons render a dashed placeholder so you can see what's missing at a glance.
