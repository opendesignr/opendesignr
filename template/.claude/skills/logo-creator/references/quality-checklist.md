# Quality Checklist

Run this checklist against every SVG before returning it as the final output. If any item fails, fix it and re-check from the top. This list catches the most common failure modes — the things that turn a good logo into a "looks AI-generated" logo.

The checklist is in priority order: items at the top are deal-breakers; items at the bottom are polish.

## Critical (deal-breakers)

These mean the logo is not production-grade. Fix before output.

### 1. viewBox is correct
- [ ] Root `<svg>` has a `viewBox` attribute
- [ ] viewBox starts at `0 0` (not negative origins)
- [ ] viewBox dimensions are `100 100` for symbols/monograms or proportional `W 100` for wordmarks
- [ ] No `width=` or `height=` on the root svg (let the host app size it)

### 2. Layered structure
- [ ] Symbol and wordmark are in **separate `<g>` groups** with `id` attributes
- [ ] If there's a frame/container, it's in its own group
- [ ] No flattened single-path output that combines mark and wordmark

### 3. No raster, no editor cruft
- [ ] No `<image>` tags (must be all vector)
- [ ] No `xmlns:inkscape`, `sodipodi:`, `xmlns:dc`, or other editor namespaces
- [ ] No `<metadata>` block
- [ ] No `<title>` or `<desc>` unless intentional for accessibility
- [ ] No comments inside the SVG (other than rule comments for dynamic marks)

### 4. Coordinates are precise
- [ ] Bezier control points for circles use `0.5523` ratio (or scaled equivalent), not `0.5` or `0.55`
- [ ] No coordinates rounded to integers where geometry demands a decimal
- [ ] Triangle apex offsets use `0.866` (or scaled equivalent) where applicable
- [ ] Optical correction shifts (3% for triangles, 1.5% for round-bottom letters, etc.) are applied

### 5. Color is in fill attributes
- [ ] Colors are on `fill=` attributes, not `style=`
- [ ] No `fill="black"` or `fill="white"` — use hex (`#000`/`#000000` and `#FFF`/`#FFFFFF`)
- [ ] No CSS `<style>` blocks unless absolutely necessary for the design

### 6. No filters, no unwarranted effects
- [ ] No `<filter>` elements (no drop shadows, blurs, glows)
- [ ] No `<mask>` elements unless the design legitimately requires masking (negative-space marks)
- [ ] No `<defs>` with reusable elements unless the logo legitimately reuses them
- [ ] No gradients unless the brief or direction explicitly called for one

## Important (production polish)

### 7. Path discipline
- [ ] Each path uses `H` and `V` commands instead of `L x,y` where x or y is unchanged
- [ ] Paths end with `Z` for closed shapes (not with another `L` back to start)
- [ ] No redundant `M` commands within a single path
- [ ] Curves use `C` (cubic), not `Q` (quadratic), for consistency

### 8. Anchor point count
- [ ] No path has more than ~30 anchor points unless the design legitimately requires it (custom letterforms)
- [ ] No straight lines composed of multiple `L` commands when one would do
- [ ] No quarter-circles approximated with multiple line segments instead of one cubic bezier

### 9. Dimensional consistency
- [ ] Stroke widths (if any) are the same value across the whole logo, OR in a documented ratio
- [ ] If using strokes: `stroke-linecap="round"` and `stroke-linejoin="round"` set (unless square ends are intentional)
- [ ] No mixed stroke and fill on the same shape (pick one)

### 10. Negative space integrity
- [ ] If the logo uses negative space (counter, cutout), the negative space remains visible at small sizes
- [ ] Negative space cutouts use `fill-rule="evenodd"` on a compound path, OR are achieved via masks/clip-paths if that won't work

### 11. Optical balance check
- [ ] Mentally test: does the logo look balanced if you cover one half? If the visual weight is asymmetric without intent, fix it.
- [ ] If the mark sits next to a wordmark, do they look balanced? (Mark height should be ~110-120% of cap height)
- [ ] If the logo is in a frame, is the contents at ~65-75% of frame area (not larger, not smaller)?

## Scale tests (mental checks)

### 12. The 16px favicon test
- [ ] Imagine the logo at 16x16. Is anything below 1px wide? If so, that detail will disappear at favicon size — either remove it or thicken it.
- [ ] At 16px, would the wordmark be legible? If not, the metadata should specify "icon-only variant for sizes below 32px".

### 13. The black-and-white test
- [ ] Mentally remove all color and replace with solid black. Does the logo still work?
- [ ] If the logo only reads in color, color is doing the work the construction should be doing — the construction is too weak.

### 14. The mirror test
- [ ] If the logo is symmetric, is the symmetry exact (within decimal precision)?
- [ ] If asymmetric, is the asymmetry intentional (it has a directional meaning) rather than accidental (sloppy coordinates)?

## Metadata completeness

### 15. Metadata block is complete
- [ ] Primary color is named and hex-coded
- [ ] Recommended typeface (if wordmark) is specifically named with weight
- [ ] Clear space rule is specified (e.g., "equal to height of the mark on all sides")
- [ ] Minimum size is specified (the px below which the logo loses legibility)
- [ ] Variants are listed (mono white-on-dark, icon-only, lockup variations)

### 16. Letterform modifications are documented
- [ ] If the wordmark uses custom letterform mods, they are described in metadata
- [ ] If colors are custom-named (e.g., "OpenDesignr Indigo"), the name is in metadata

## Final review (one pass)

### 17. Read the SVG aloud
- [ ] Read through the SVG path data slowly. Do the coordinates make sense? Are there any obvious typos (a `5` where you meant `50`, a missing decimal point)?
- [ ] Do the IDs match what's in the metadata?

### 18. Compare to direction name
- [ ] Re-read the direction name you committed to in Phase 2. Does the final logo express that idea?
- [ ] If it's drifted (you said "Modular Grid" but the result is freeform), either fix the result or rename the direction.

### 19. The "is this the AI default?" test
- [ ] Is this a circle with a letter inside it? (The AI logo cliché.) If yes, only ship if the brief actively demanded it.
- [ ] Is this a swoosh? (The 1990s logo cliché.) If yes, only ship if the brand is athletic or motion-related.
- [ ] Is this a hexagon? (The Web 3.0 cliché.) If yes, only ship if the brand is crypto/blockchain and demands it.
- [ ] Does the logo look like it could belong to any tech company? If yes, push for one more round of distinctiveness.

## What this checklist does not cover

- **Subjective beauty.** A logo can pass this checklist and still not be the right logo for the brand. The user's judgment in Phase 2 (picking a direction) and the iteration loop (refining colors, sizing) handles this.
- **Trademark conflicts.** This skill cannot check whether a logo conflicts with existing trademarks. Note this in output if relevant.
- **Cultural sensitivity.** The skill assumes the user knows their target market. If a request involves cultural symbols, defer to the user's stated context.

## When you find a failure

Fix and re-check from the top. **Do not return a logo with known checklist failures and a note that says "consider fixing X."** The whole point of the checklist is that production output passes it. If you can't fix an item, either:

1. Reduce the design (remove the failing element), or
2. Return to Phase 2 with a different direction that doesn't have this problem
