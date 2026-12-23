# Roblox UI Layout & Structure Preferences

**Audience:** anyone — human or agent — building Roblox UI for this developer.

**Scope:** project-independent. This describes how UI should be *structured and sized*, not how it should look.

**One sentence:** *Layout flows like CSS flexbox; content determines size; the screen fits the composition — fixed pixels are an explicit, named exception, never the default.*

---

## 0. Rules for agents (read first)

1. **Do not build a page, panel, or HUD strip out of pixel offsets and manual positions.** Use layout objects (`UIListLayout`, `UIGridLayout`), scale units, `AutomaticSize`, and `UIFlexItem`.
2. **Every container must have an explicit sizing authority on each axis.** For width and height independently, exactly one of these owns the size:
   - **fill** — scale to the parent (`UDim.new(1, …)`),
   - **hug** — fit its content (`AutomaticSize` with the axis starting at `0`),
   - **flex** — take the remaining space (`UIFlexItem.FlexMode = Fill`),
   - **token** — a named fixed size for an atom or a deliberate design dimension.

   If an axis has no authority, you are guessing; if it has two, they will fight.
3. **`UDim2.fromOffset(...)` / `UDim.new(0, …)` on a container is a red flag.** It is allowed only for the cases in §7. If you cannot name which atom, token, or uniformly-scaled design size the number is, you are using a fixed size to avoid doing layout.
4. **Manual `Position` is for anchoring a composition root, not for arranging content.** Inside a flow container, children get `LayoutOrder`; the layout positions them. Never place siblings by hand to "make it look right".
5. **Do not choose a different composition by device or screen size.** The same design is drawn on every screen: flow where the layout naturally reflows, and uniform `UIScale` where a designed composition must fit smaller. No device branches, no ad-hoc breakpoints.
6. **Never use `UISizeConstraint` to fit a whole panel/composition.** It clamps layout size and squashes the design. Use uniform `UIScale` for fitting a composition; constraints are for bounding a single element.
7. **Every raw number lives in a named constant or shared scale token**, with a short reason if it is fixed. Use spacing/typography/theme tokens, not per-call-site literals.
8. **Before finishing, run the checklist in §9.** If you add a fixed dimension, your explanation must survive that checklist.
9. **Design for mouse, touch, and gamepad from the start** — use `GuiButton.Activated`, keep controls selectable with predictable gamepad navigation, and respect touch-target and text minimums (§6.1).
10. **Keep layout stable through motion, visibility, and performance choices** — animate render properties (`UIScale`, transparency), hide closed UI with `Visible`/`Enabled`, and avoid per-frame property writes (§6.2).

> In the examples below, names such as `SPACE.sm`, `TYPE.body`, `DESIGN_WIDTH`, `CARD_WIDTH` and `HEADER_HEIGHT` stand for your project's own tokens/constants. The rule is that numbers are named tokens with a reason — not bare literals inline.

---

## 1. The mental model (coming from CSS)

Roblox's layout objects are closer to flexbox than to absolute positioning. Roblox also has engine-level **StyleSheets** for reusable visual styling and tokens (§2.3), but they do not replace layout objects: arrangement still comes from `UIListLayout` / `UIGridLayout`. Translate your instincts like this:

- **`display: flex; flex-direction: column; gap: 8px`** → a transparent container with a vertical `UIListLayout` and layout `Padding`.
- **`flex: 1`** → a child with `UIFlexItem` in `Fill` mode inside a `UIListLayout`, or the layout's `HorizontalFlex` / `VerticalFlex = Fill` when every sibling should share space equally.
- **`flex-wrap: wrap`** → `UIListLayout.Wraps = true`, or `UIGridLayout` when a uniform 2D grid is wanted.
- **`width: fit-content`** → the relevant `Size` component starts at `0` and `AutomaticSize` is set on that axis.
- **`width: 100%`** → `UDim.new(1, 0)` on that axis.
- **`position: absolute; inset: 0`** → `Size = UDim2.fromScale(1, 1)`, `Position = UDim2.fromScale(0, 0)`.
- **`top: 50%; left: 50%; transform: translate(-50%, -50%)`** → `AnchorPoint = (0.5, 0.5)`, `Position = UDim2.fromScale(0.5, 0.5)`.
- **`padding`** → `UIPadding` on the container. **Roblox has no CSS `margin`** — outer spacing is the parent's padding or the layout's gap.
- **`overflow-y: auto`** → a `ScrollingFrame` with a bounded height and `AutomaticCanvasSize`.
- **`transform: scale()`** → `UIScale` (affects rendering, not layout — use it only at a composition root, §5).
- **`@media` / device checks** → normally **none**. See §5.

The core idea is the same as a flexbox layout you would write on the web:

> Containers own the arrangement. Children only declare how they want to be sized. The leaf content determines the minimum useful size of the whole.

---

## 2. CSS → Roblox property map

| CSS intent | Roblox object / property | Notes |
|---|---|---|
| `display: flex` | `UIListLayout` on the container | Children are positioned and sized by the layout. Do not position them manually. |
| `flex-direction: row` / `column` | `UIListLayout.FillDirection = Horizontal` / `Vertical` | |
| `order` | `LayoutOrder` on each child + `SortOrder = LayoutOrder` | Set it explicitly on every child; do not rely on creation order. |
| `gap` | `UIListLayout.Padding = new UDim(0, token)` | One gap applies between siblings. |
| `align-items: center` / cross-axis alignment | `HorizontalAlignment` / `VerticalAlignment` on the layout | Whichever axis is *not* the fill direction. |
| Main-axis distribution (`justify-content: space-between`, `space-around`, `space-evenly`, `flex:1` across all children) | `UIListLayout.HorizontalFlex` / `VerticalFlex = Enum.UIFlexAlignment.SpaceBetween` / `SpaceAround` / `SpaceEvenly` / `Fill` | Layout-level flex alignment is the direct equivalent. Use a transparent Spacer with `UIFlexItem.FlexMode = Fill` only when one specific child needs to absorb the leftover space (for example, a single right-aligned item). |
| `flex: 1` / `flex-grow` (individual child) | `UIFlexItem.FlexMode = Fill` on the child | Use `UIListLayout.HorizontalFlex` / `VerticalFlex = Fill` when all siblings share equally; use `UIFlexItem` for per-child grow/shrink/ratios. `Grow`, `Shrink`, and `Custom` (`GrowRatio`/`ShrinkRatio`) exist when needed. `UIFlexItem` only works under a `UIListLayout`. |
| `flex-wrap: wrap` | `UIListLayout.Wraps = true` | Siblings wrap onto new lines when they exceed the container. For a uniform 2D grid with equal cells, `UIGridLayout` is still the clearer tool. |
| `width: 100%` | `Size.X = UDim.new(1, 0)` | `UDim2.fromScale(1, ...)` is shorthand. |
| `width: calc(100% - 24px)` | `UDim.new(1, -24)` | Prefer deriving the reserved amount from tokens (`-(iconSize + gap)`), not a bare number. |
| `width: fit-content` | `Size.X = UDim.new(0, 0)` + `AutomaticSize.X` (or `XY`) | Measured from children and padding. For a `TextLabel`, add `UIPadding` if the button/card should grow around the text. |
| `min-width`, `max-width`, `min()/clamp()` on layout | `UISizeConstraint.MinSize` / `MaxSize` | Pixels only — no scale form. Must be recomputed when the viewport changes. Not for fitting a designed composition (§5). |
| `padding` | `UIPadding` on the container | `UDim` per side. Put it on the frame that clips/scrolls, so content is inset inside the clip. |
| `margin` | — | Not a Roblox concept. Use the parent layout's gap or parent `UIPadding`. |
| `overflow: hidden` | `ClipsDescendants = true` | Use deliberately; clipping hides overflow bugs during development. |
| `overflow-y: auto` | `ScrollingFrame` + `AutomaticCanvasSize = Y` + `CanvasSize = (0, 0)` | The `ScrollingFrame` itself must have a bounded height, or it grows forever. |
| `display: grid` with auto-fill columns | `UIGridLayout` inside a `ScrollingFrame` | Fixed cell width gives automatic column count; `CellPadding` is the gap. |
| Carousel / paged view (`scroll-snap`, swipe pages) | `UIPageLayout` inside a container | Positions siblings as full-size pages, one at a time, with built-in touch, scroll-wheel, and gamepad navigation options. |
| `aspect-ratio: 1` | `UIAspectRatioConstraint` | For squares/circles that must stay proportional without two independent fixed sizes. |
| `transform: scale()` | `UIScale` | Render-time only. Use on one composition root; never on a child inside a layout to "fit text". |
| `box-shadow` | `UIShadow` modifier child on the shadowed `GuiObject` (follows its size, rotation, and `UICorner`; not a `GuiObject`, so it has no layout impact) | Attach through a shared elevation helper rather than hand-creating shadows; an ancestor `ClipsDescendants` clips shadows that extend outside its bounds, while `UIListLayout`/`UIGridLayout`/`AutomaticSize` ignore them. |
| `text-wrap: wrap` | `TextWrapped = true` | Pair with `AutomaticSize.Y` if the label should grow taller instead of clipping. |
| `font-size` / responsive type | Type-scale tokens, `TextWrapped` | If you truly need engine auto-type, `TextScaled` **must** be paired with a `UITextSizeConstraint` (§6). |
| `safe-area-inset-*` | `ScreenGui.ScreenInsets` | Choose `CoreUISafeInsets`, `DeviceSafeInsets`, or `None` by what the layer is for, not by device type (§5.4). |

**Layout-level flex first, per-child flex second.** `UIListLayout.HorizontalFlex` and `VerticalFlex` control how extra space along each axis is distributed: `None`, `Fill` (siblings resize to fill the container), `SpaceAround`, `SpaceBetween`, or `SpaceEvenly`. Use these for equal shares and `justify-content`-style distribution; reach for `UIFlexItem` when an individual child needs its own grow/shrink behavior or ratio.

`UIFlexItem` modes, briefly:

- `Fill` — grow **and** shrink to fill available space (`1:1`). The default choice for "take the rest" when only some children should flex.
- `Grow` — only grows, never shrinks below its basis size; content can overflow a small parent.
- `Shrink` — only shrinks, never grows; leaves empty space in a large parent.
- `Custom` — explicit `GrowRatio` / `ShrinkRatio` compared with other custom items.
- `None` — not a flex item; normal size rules apply.

> Roblox UI is client-only: build it in `ScreenGui`s under `StarterGui`, or create it from a client controller and parent it to `PlayerGui`. The server should not touch `PlayerGui` in a normal design.

---

## 2.1 Good CSS conventions → Roblox translation

Standard responsive CSS guidance boils down to: **let normal flow do the layout first; use Flexbox for one dimension and Grid for two; reserve `position: absolute` for deliberate layering; let content size itself; bound anything that can overflow; use design tokens and safe-area insets; test across viewport sizes.** Most of these have a Roblox counterpart, but Roblox's defaults are different.

> **The key difference:** on the web, normal flow is the default and `position: absolute` is opt-in. In Roblox, every `GuiObject` is absolutely positioned by default — **flow is opt-in** through `UIListLayout` / `UIGridLayout`. That is exactly why agents fall into pixel coordinates so easily here.

| CSS convention | Roblox translation | Where it is not 1:1 |
|---|---|---|
| **Normal flow first** — block elements stack, inline elements flow; avoid taking things out of flow | Layout objects on transparent container frames: `UIListLayout` for rows/columns, `UIGridLayout` for 2D | There is no normal flow or inline/block formatting in Roblox. Un-laid-out `GuiObject`s overlap by default. Every flow must be declared explicitly. |
| **Flexbox for one-dimensional layout** — rows/columns, `flex:1`, alignment, gap, wrap | Horizontal/vertical `UIListLayout` with `HorizontalFlex`/`VerticalFlex` (`Fill`, `SpaceAround`, `SpaceBetween`, `SpaceEvenly`), `UIFlexItem` for per-child fill/shrink/grow, `Padding`, and `Wraps = true` for wrapping | Ordering is `LayoutOrder`, not DOM order. A `UIListLayout` has one gap value, not separate row/column gaps. `Wraps` handles wrapping rows, but `UIGridLayout` remains clearer for a uniform 2D grid. |
| **Grid for two-dimensional layout** — e.g. `grid-template-columns: repeat(auto-fit, minmax(180px, 1fr))` | `UIGridLayout` with a fixed cell size inside a fluid container; column count derives from available width and wraps automatically | No `minmax()` or `fr` tracks. A fixed cell width is like `auto-fill`; cells do not stretch to use leftover space like `1fr`. For equal fluid columns, compute `UDim.new(1 / n, -gap * (n - 1) / n)`. |
| **`flex: 1`, `flex-grow`, `min-width: 0`** — let items share space and shrink instead of overflowing | `UIListLayout.HorizontalFlex` / `VerticalFlex = Fill` for equal shares across all siblings; `UIFlexItem.FlexMode = Fill` (grow + shrink), `Grow`, `Shrink`, or `Custom` for individual children; `AutomaticSize` for content-sized children | Layout-level flex fills the parent's extra space along that axis; no `min-width: 0`. `UIFlexItem` only works on children of a `UIListLayout`, and `Fill` needs a bounded main-axis parent to have leftover space. For overflowing children use a bounded `ScrollingFrame`. |
| **Intrinsic sizing + limits** — `width: fit-content`, `max-width`, `min()`, `clamp()` | `AutomaticSize` for hug; `UDim.new(scale, offset)` for `calc()`-style linear reserve; `UISizeConstraint` for pixel min/max; uniform `UIScale` for a designed composition | No CSS `calc()`, `min()`, `max()`, or `clamp()` functions. `UDim` only combines scale + offset. `UISizeConstraint` takes fixed pixels and must be recomputed on viewport changes. `UIScale` is render-only and does not change layout. |
| **`position: absolute` only for overlays/layering**, never for page layout | `Position` + `AnchorPoint` only on a composition root, or for a deliberate overlay (dim backdrop, badge positioned over an icon inside a known box) | Roblox has no containing-block concept tied to normal flow. Every `GuiObject` has a `Position`; layouts ignore it for their children. `fromOffset` is relative to the parent, not automatically to the viewport, and does not flex with viewport changes. |
| **Gaps and padding instead of margins and magic offsets** | `UIListLayout.Padding`, `UIGridLayout.CellPadding`, `UIPadding` | No CSS `margin`, no margin collapse. `UIListLayout` has one gap value for both axes; `UIGridLayout.CellPadding` can differ per axis. Put padding on the clipping/scrolling frame. |
| **`aspect-ratio` / preserve shape** | `UIAspectRatioConstraint`, with one axis defined (token or fill) and the other derived | `UDim2.fromScale(x, y)` scales X and Y against different parent dimensions; equal scale values do not preserve shape on non-square parents. |
| **Controlled overflow** — `overflow: auto` plus `min-height: 0` on flex children; bounded scroll regions | `ScrollingFrame` + `AutomaticCanvasSize.Y` + `CanvasSize = (0, 0)`; bound its height with `UIFlexItem.Fill` inside a defined-height parent, or a clamped viewport-derived height | There is no `min-height: 0`. A `ScrollingFrame` under an auto-height parent grows to its full canvas and never scrolls. A `ScrollingFrame` must have a bounded height before scrolling works. |
| **Design tokens** via CSS custom properties (`--space-2`, `--colour-accent`) and stylesheets | Engine `StyleSheet` / `StyleRule` with token attributes and derived themes (§2.3), and/or shared theme/scale module constants for spacing, type, colour, radius, stroke | Roblox StyleSheets apply styled *properties*, not layout flow. There is no arbitrary CSS variable syntax in layout math. Choose one token source; do not scatter literals or run competing token systems. |
| **Safe areas** via `env(safe-area-inset-*)` and a viewport meta tag | `ScreenGui.ScreenInsets`: `CoreUISafeInsets`, `DeviceSafeInsets`, or `None`, chosen once per layer by the layer's purpose | Roblox has no `env()` or viewport meta tag. Interactive HUD needs core-UI clearance; full-bleed strips use device insets only; dims/transitions use none. Never branch on device type. |
| **Responsive breakpoints / container queries only when intrinsic layout is not enough** — mobile-first, content-driven breakpoints | Prefer intrinsic flow: scale units, `AutomaticSize`, `Wraps`, wrapping grids, flex; for a designed composition that must fit smaller, one uniform root `UIScale`. Engine Style queries (`@Name`) can switch presentation for viewport/input/accessibility conditions | There are no general CSS media/container queries over layout. Use Style queries for style variants, not to build a second pixel composition. Subscribe to `ViewportSize` only for fit math and bounded scrollers, keep it in one function, and clean it up. |
| **Test responsive layouts and content extremes** — different viewports, long text, empty and overflowing content | Same checklist: desktop, phone portrait/landscape, tablet, console 10-foot, 4K, resize/rotate, long labels, empty and many-item states, first-frame layout | Studio's Device Simulator helps, but still verify real resize events and zero-size first frames. Do not trust one Studio viewport as proof. |

---

## 2.2 Bad UI gallery — absolute positioning and fixed-layout failures

These are concrete examples of UI that looks fine at one Studio resolution and breaks everywhere else. Each one shows the bad CSS instinct, its bad Roblox translation, why it fails on another viewport, and the good CSS convention → good Roblox structure.

### How to spot a bad UI quickly

- Most children have raw `Position = UDim2.fromOffset(x, y)` with hand-calculated x/y coordinates.
- Siblings are placed with percentages/offsets instead of a layout; changing a label length or adding an item requires recalculating coordinates.
- Panels/roots have fixed pixel widths or heights; the only way to "fit" is to clamp or hide overflow.
- It works at 1920×1080 in Studio and is clipped, off-centre, or overlapping at 844×390 or 390×844.
- `UIScale` is applied to children to "fix" a small screen, or width checks build a second composition.
- The only content that has been tested is the exact placeholder text and item count it was built with.

### Bad UI #1 — Screen-absolute HUD card

**Bad CSS** — a card placed with viewport pixel coordinates:

```css
.stat-card {
  position: absolute;
  left: 640px;
  top: 120px;
  width: 360px;
  height: 180px;
}
```

**Bad Roblox:**

```ts
// "Looks right in a 1920×1080 Studio viewport"
card.Position = UDim2.fromOffset(640, 120);
card.Size = UDim2.fromOffset(360, 180);
```

**Why it breaks:** at 844×390 the card starts at x=640 and only 204px of its 360px width is visible; on a portrait/phone width of 390px it starts off-screen entirely. The fixed height clips longer text, and changing the card's content means editing coordinates. Nothing here responds to the viewport changing.

**Good CSS** — the full-screen flow container is the only positioned thing; the card is in flow and content-sized:

```css
.hud {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-top: 24px;
  gap: 8px;
}
.stat-card {
  width: fit-content;
  max-width: min(92vw, 360px);
}
```

**Good Roblox** — full-screen HUD root fills the `ScreenGui`; a vertical layout owns placement; the card hugs its content:

```ts
const hud = new Instance("Frame");
hud.Size = UDim2.fromScale(1, 1);
hud.BackgroundTransparency = 1;
hud.Parent = screenGui;

const column = new Instance("UIListLayout");
column.FillDirection = Enum.FillDirection.Vertical;
column.HorizontalAlignment = Enum.HorizontalAlignment.Center;
column.SortOrder = Enum.SortOrder.LayoutOrder;
column.Padding = new UDim(0, SPACE.sm);
column.Parent = hud;

const topInset = new Instance("UIPadding");
topInset.PaddingTop = new UDim(0, SPACE.xl); // replaces the magic top:120px
topInset.Parent = hud;

const card = new Instance("Frame");
card.Size = new UDim2(0, 0, 0, 0);
card.AutomaticSize = Enum.AutomaticSize.XY; // grows with content
card.LayoutOrder = 1;
card.Parent = hud;
// Inside card: UIPadding + UIListLayout; no Position anywhere.
// If the card is a tuned multi-element composition, centre a design-size root and apply §5.1's uniform fit.
```

For a floating card whose content could grow wider than a phone, bound it with a single `UISizeConstraint` whose `MaxSize` is derived from the live viewport and updated on resize (§5.3) — never a raw `640, 120` screen coordinate.

### Bad UI #2 — Four bottom buttons placed by hand

**Bad CSS** — each button pinned to its own coordinates:

```css
.actions button:nth-child(1) { position: absolute; left: 40px;  bottom: 24px; width: 160px; height: 56px; }
.actions button:nth-child(2) { position: absolute; left: 216px; bottom: 24px; width: 160px; height: 56px; }
.actions button:nth-child(3) { position: absolute; left: 392px; bottom: 24px; width: 160px; height: 56px; }
.actions button:nth-child(4) { position: absolute; left: 568px; bottom: 24px; width: 160px; height: 56px; }
```

**Bad Roblox:**

```ts
button.Position = UDim2.fromOffset(BAR_LEFT + i * (BUTTON_WIDTH + GAP), viewport.Y - BAR_BOTTOM - BUTTON_HEIGHT);
button.Size = UDim2.fromOffset(BUTTON_WIDTH, BUTTON_HEIGHT);
```

**Why it breaks:** the row is 688px wide plus a 40px left margin; on a 390px phone most of it is off-screen. `viewport.Y` is read once and goes stale on resize unless a listener repositions every button. A longer label clips or overlaps; adding a fifth button or changing the gap requires recalculating every position. There is no wrap, no shrink, no shared gap.

**Good CSS** — one full-bleed bottom bar in flow, buttons sharing space or wrapping:

```css
.actions {
  position: absolute;
  inset: auto 0 24px 0; /* the bar is anchored; the buttons are in flow */
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  padding: 0 16px;
}
.actions button {
  flex: 1 1 140px; /* grow, shrink, basis; wraps if needed */
  min-width: 0;
}
```

**Good Roblox** — anchor only the bottom bar, then use a horizontal layout. Equal-share buttons use layout-level `HorizontalFlex = Fill`; content-sized buttons hug their text instead:

```ts
bar.AnchorPoint = new Vector2(0.5, 1);
bar.Position = new UDim2(0.5, 0, 1, -SPACE.xl); // only the bar is positioned
bar.Size = new UDim2(1, -SPACE.xl * 2, 0, ACTION_BAR_HEIGHT); // full available width minus side inset
bar.BackgroundTransparency = 1;

const actions = new Instance("UIListLayout");
actions.FillDirection = Enum.FillDirection.Horizontal;
actions.HorizontalFlex = Enum.UIFlexAlignment.Fill; // siblings share width equally
actions.SortOrder = Enum.SortOrder.LayoutOrder;
actions.VerticalAlignment = Enum.VerticalAlignment.Center;
actions.Padding = new UDim(0, SPACE.sm);
actions.Parent = bar;

// Equal-share buttons: the layout Fill controls width; height fills the bar.
button.Size = UDim2.fromScale(0, 1);
button.LayoutOrder = i + 1;

// Content-sized buttons instead: set HorizontalFlex = None, then AutomaticSize.X + UIPadding on each button.
// For buttons/cards that must wrap onto new rows, use UIListLayout.Wraps = true or UIGridLayout (see §4.3).
```

### Bad UI #3 — Centred modal with fixed pixels and negative margins

**Bad CSS** — fixed width/height plus the classic negative-margin centring trick:

```css
.modal {
  position: fixed;
  top: 50%;
  left: 50%;
  width: 880px;
  height: 620px;
  margin: -310px 0 0 -440px;
}
```

**Bad Roblox:**

```ts
// Centred at the 1920×1080 design resolution — and nowhere else
modal.AnchorPoint = new Vector2(0.5, 0.5);
modal.Position = UDim2.fromOffset(960, 540);
modal.Size = UDim2.fromOffset(880, 620);
```

(Another common bug is `Position = UDim2.fromScale(0.5, 0.5)` **without** `AnchorPoint(0.5, 0.5)`: the modal's top-left goes to the centre and the rest extends off bottom/right.)

**Why it breaks:** 880×620 cannot fit an 844×390 landscape phone at all. 960,540 is only the centre of a 1920×1080 viewport; any window change moves it off-centre. A fixed height either leaves empty space when content is short or clips content when it is tall.

**Good CSS** — centre with a layout, constrain to the viewport, scroll if content exceeds it:

```css
.overlay { position: fixed; inset: 0; display: grid; place-items: center; }
.modal {
  width: min(92vw, 880px);
  max-height: 90dvh;
  overflow: auto;
}
/* Alternative for one tuned desktop composition: transform: scale(fit) on the modal root. */
```

**Good Roblox** — anchor + scale-based position to centre, auto-height by content, and one uniform fit scale on the whole composition:

```ts
modal.AnchorPoint = new Vector2(0.5, 0.5);
modal.Position = UDim2.fromScale(0.5, 0.5); // stays centred in whatever parent it is in
modal.Size = UDim2.fromOffset(DESIGN_WIDTH, 0); // design width; height hugs content
modal.AutomaticSize = Enum.AutomaticSize.Y;
// Apply the uniform fit from §5.1 to the modal root — not UISizeConstraint, and not per-child UIScale.
// If content can be taller than any screen, give the inner scrolling region a bounded height (§4.4).
```

### Bad UI #4 — Percentage-positioned label/value columns

**Bad CSS** — magic left percentages instead of a row layout:

```css
.row { position: relative; height: 32px; }
.row .name  { position: absolute; left: 4%; }
.row .value { position: absolute; left: 76%; }
```

**Bad Roblox:**

```ts
name.Position = UDim2.fromScale(0.04, 0.5);
name.AnchorPoint = new Vector2(0, 0.5);
value.Position = UDim2.fromScale(0.76, 0.5);
value.AnchorPoint = new Vector2(1, 0.5);
```

**Why it breaks:** the gap between a label and its value is a fixed 28% of whatever width exists. A longer or localized label overlaps the value; a shorter one leaves a hole. A fixed 32px row height clips wrapped text. Adding a third column means inventing more percentages. This still fails to flex even though it uses scale units — **percentages are not flow.**

**Good CSS** — flex row, label grows/shrinks and wraps, value hugs and never overlaps:

```css
.row { display: flex; align-items: center; gap: 12px; min-height: 32px; }
.row .name  { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.row .value { flex: 0 0 auto; white-space: nowrap; }
```

**Good Roblox:**

```ts
const row = new Instance("Frame");
row.Size = new UDim2(1, 0, 0, 0);
row.AutomaticSize = Enum.AutomaticSize.Y; // grows if wrapped text needs more height
row.BackgroundTransparency = 1;

const rowLayout = new Instance("UIListLayout");
rowLayout.FillDirection = Enum.FillDirection.Horizontal;
rowLayout.SortOrder = Enum.SortOrder.LayoutOrder;
rowLayout.VerticalAlignment = Enum.VerticalAlignment.Center;
rowLayout.Padding = new UDim(0, SPACE.md);
rowLayout.Parent = row;

// Label: takes the remaining width, wraps, and lets the row grow tall.
name.Size = new UDim2(0, 0, 1, 0);
name.AutomaticSize = Enum.AutomaticSize.Y;
name.TextWrapped = true;
name.LayoutOrder = 1;
const nameFlex = new Instance("UIFlexItem");
nameFlex.FlexMode = Enum.UIFlexMode.Fill;
nameFlex.Parent = name;

// Value: hugs its own text; never positioned over the label.
value.Size = new UDim2(0, 0, 1, 0);
value.AutomaticSize = Enum.AutomaticSize.X;
value.LayoutOrder = 2;
```

For the reverse arrangement (label hugs, value pushed to the far right), put a transparent Spacer with `UIFlexItem.Fill` between them.

### Bad UI #5 — Manually computed grid columns

**Bad CSS** — JavaScript computes absolute coordinates and assumes four columns:

```css
.card { position: absolute; width: 180px; height: 220px; }
/* JS: left = (i % 4) * 188px; top = floor(i / 4) * 228px; */
```

**Bad Roblox:**

```ts
const columns = 4;
card.Position = UDim2.fromOffset(
	(i % columns) * (CARD_WIDTH + GAP),
	math.floor(i / columns) * (CARD_HEIGHT + GAP),
);
card.Size = UDim2.fromOffset(CARD_WIDTH, CARD_HEIGHT);
```

**Why it breaks:** four columns is a desktop assumption. At 390px wide, columns 3 and 4 are off-screen. Resizing the panel, changing the card count, or adjusting card width silently breaks the arithmetic. There is no wrapping, no bounded scrolling canvas, and every card is individually positioned.

**Good CSS** — a responsive auto-fill grid, no manual coordinates:

```css
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 8px;
}
```

**Good Roblox** — a fluid grid container derives the column count from its width; the grid owns cell positions and sizes:

```ts
// scroller: bounded ScrollingFrame (see §4.4), AutomaticCanvasSize = Y, CanvasSize = (0, 0)
const grid = new Instance("UIGridLayout");
grid.CellSize = UDim2.fromOffset(CARD_WIDTH, CARD_HEIGHT); // fixed cell => auto column count + wrap
grid.CellPadding = UDim2.fromOffset(SPACE.sm, SPACE.sm);
grid.SortOrder = Enum.SortOrder.LayoutOrder;
grid.Parent = scroller;

// Cards are parented to scroller with NO Position and NO Size override; the grid gives them their cell.
// A 390px container naturally shows fewer columns than an 880px one — no breakpoint, no column formula.
```

Not 1:1: Roblox doesn't have `minmax(180px, 1fr)`; fixed cells behave like `auto-fill` and may leave space at the right. If cards must stretch to fill each row, compute equal fluid column widths or put a filling layout inside each card; do not go back to absolute coordinates.

### Bad UI #6 — Independent X/Y scale that distorts squares

**Bad CSS** — sizing X and Y against different viewport axes guarantees a non-square shape on most screens:

```css
.icon { width: 10vw; height: 10vh; } /* ellipse/rectangle unless viewport is square */
```

**Bad Roblox:**

```ts
icon.Size = UDim2.fromScale(0.1, 0.1); // 10% of parent width by 10% of parent height
```

**Why it breaks:** `UDim2` scale factors use the parent's width for X and height for Y independently. On a wide desktop panel or a narrow landscape phone, the icon stretches into an ellipse/rectangle; the same mistake on a card stretches proportions. It also has no relationship to a readable minimum size.

**Good CSS** — one bounded dimension plus `aspect-ratio`:

```css
.icon { width: clamp(32px, 6vw, 64px); aspect-ratio: 1; max-width: 100%; }
```

**Good Roblox** — define an atom size token (or one fill/flex axis) and let `UIAspectRatioConstraint` derive the other axis:

```ts
icon.Size = UDim2.fromOffset(ICON_SIZE, ICON_SIZE); // token; names why this atom is this size
const aspect = new Instance("UIAspectRatioConstraint");
aspect.AspectRatio = 1;
aspect.Parent = icon;

// Or: fill one axis from the cell and let the constraint derive the other — never independent fromScale X/Y for a shape.
// If a whole tuned composition must keep its proportions across screens, uniform-scale the root (§5.1).
```

### Bad UI #7 — Per-child `UIScale` or device branches as a "responsive" fix

**Bad CSS** — scaling individual children inside flex/grid, or maintaining a second fixed layout per breakpoint:

```css
@media (max-width: 700px) {
  .title { transform: scale(0.7); } /* old layout box is still reserved */
  .card  { width: 300px; height: 180px; }
}
```

**Bad Roblox:**

```ts
if (viewport.X < 700) {
  title.UIScale.Scale = 0.7; // layout still reserves the unscaled box
  card.Size = UDim2.fromOffset(300, 180); // a second hard-coded composition to maintain
}
```

**Why it breaks:** a `UIScale` on a child inside a layout does not change the layout's reserved box, so neighbours overlap or leave gaps. Each breakpoint duplicates the whole layout in pixel values and drifts from the other; the viewport check only runs once unless subscribed; and every new width needs another branch. This is the opposite of letting content and one fit rule handle all screens.

**Good CSS** — intrinsic flow first; if a fixed design must shrink as a unit, scale the whole composition container, not its children:

```css
.stage { transform: scale(var(--fit-scale)); transform-origin: center; }
/* or, better, use flex/grid/auto sizing so content reflows without transforms. */
```

**Good Roblox** — keep flow for HUD/content; for a designed modal/picker/toast composition, apply **one** `UIScale` to its root using the viewport/design fit in §5.1. No per-device branches, no per-child scaling, no second composition.

> **Exception:** a brief hover/press `UIScale` on a single control is fine — it is transient feedback that deliberately does not reflow neighbours. It is not a screen-fitting strategy.

### Fixing an existing bad screen — order of operations

1. **List the content groups** (HUD card → row; modal → header, rows, grid, footer) and draw the container tree.
2. **Delete sibling `Position` lines.** Add transparent containers with `UIListLayout` / `UIGridLayout`; assign `LayoutOrder`; replace gaps with `Padding`.
3. **Replace fixed child sizes with intent:** `UDim.new(1, reserve)` for cross-axis fill, `UIFlexItem.Fill` for remaining main-axis space, `AutomaticSize` for content-hugging labels/cards/buttons, scale widths for equal columns.
4. **Replace screen-coordinate roots:** each `ScreenGui` has a full-screen HUD root (`1,1`) or a centred composition root (`AnchorPoint(0.5,0.5)`, `Position.fromScale(0.5,0.5)`). A designed overlay gets one uniform fit scale; a HUD uses flow/anchors.
5. **Bound every scroll area** (flex slot in a defined-height parent, or clamped viewport-derived height) and put `UIPadding` on the clipping/scrolling frame.
6. **Resize and stress test:** desktop, landscape phone, portrait/tiny, long labels, empty and overflowing lists; search the diff for remaining `fromOffset`, `UDim.new(0`, and literal `Position` lines and justify each one.

---

## 2.3 Engine StyleSheets, tokens, and themes — the CSS-like styling layer

Roblox has engine-level styling that is genuinely CSS-like. Use it for reusable visual properties and tokens, while keeping layout in layout objects.

- **`StyleSheet` + `StyleRule`:** A rule has a `Selector` that can target a class (`"TextButton"`), a tag/class (`".Primary"`), a name (`"#Close"`), a state (`"TextButton:Hover"`), or a modifier pseudo-instance (`"::UICorner"`). `StyleRule:SetProperties({...})` sets the styled properties; `Priority` resolves overlapping rules.
- **Tokens:** Store reusable values as attributes on a token sheet (`$Primary`, `$Radius`) and reference them from rules. This is Roblox's counterpart to CSS custom properties for visual values — still name tokens by role, not by the one widget that first used them.
- **Themes:** `StyleDerive` lets one sheet inherit rules and token definitions from another. Swap a theme by retargeting the derive (light/dark, variant skins) without editing layout code.
- **Apply per tree:** Parent a `StyleLink` under a `ScreenGui` (or subtree root) to apply a sheet to that tree. Keep the link at the tree root so styling has one scope and does not leak across independent GUI layers.
- **Style queries (`@Name`):** Rules can activate for conditions such as viewport/screen size, preferred input type, or accessibility settings. Use these for **presentation variants** (e.g. gamepad prompt emphasis, high-contrast text), not for rebuilding a second composition with different pixel positions. Layout should still survive through flow and uniform fit.
- **Edit visually in Studio's Style Editor** where helpful, but treat the sheet/token structure as source of truth for agent-generated UI.
- **What is still not CSS:** Style rules style properties; they do not supply flexbox, grid flow, `calc()`, margins, or CSS box model. You still add `UIListLayout` / `UIGridLayout`, use `UDim`/`AutomaticSize`/flex, and keep geometry rules in one place. If a project does not use engine StyleSheets, a module theme/token table is the valid equivalent — do not operate two competing token systems for the same concern.

---

## 3. Sizing primitives in priority order

When deciding a child's size inside a flow container, try these in order:

1. **Fill the parent's available space** — scale (`UDim.new(1, reserve)`) for cross-axis fill, layout-level `HorizontalFlex` / `VerticalFlex = Fill` when all siblings share, or `UIFlexItem.Fill` when one child takes the rest.
2. **Hug the content** — `AutomaticSize.X`, `.Y`, or `.XY`, with the initial size on that axis set to `0`. This is what makes buttons fit their labels, tabs form a centered row, cards fit their text, and panels fit their sections.
3. **Share space equally** — `HorizontalFlex` / `VerticalFlex = Fill` on the layout; or `UDim.new(1 / n, -gap * (n - 1) / n)` / `UIFlexItem.Custom` ratios when different proportions or reservation is needed.
4. **Fixed token** — only for an atom or a deliberate structural dimension; see §7.

### Worked example: vertical panel structure

```
ScreenGui                         layer + ScreenInsets + DisplayOrder, centralised
└─ Root                           fills the gui, or is the centred design-size composition
   └─ Panel / Surface             one face; its width is design or fill, its height hugs content
      ├─ Header                   horizontal UIListLayout, fixed token height
      │  ├─ Title                 UIFlexItem.Fill   → takes all leftover width
      │  └─ Close button          fixed square atom
      ├─ Content                  vertical UIListLayout; hugs or fills
      │  ├─ Section title         width = 1, height = token
      │  ├─ Row                   horizontal UIListLayout; auto or token height
      │  └─ Grid                  scrolling region, bounded height, UIGridLayout
      └─ Footer                   width = 1, height = token
```

Each level is a real container with a real layout. Do not flatten a nested design into one frame and position every label/card by hand — that is the source of "it looked fine on my screen" bugs.

### The layout authority rules

- **A frame that has children to arrange gets a `UIListLayout` or `UIGridLayout`.** Transparent container frames are free; use them to provide flow.
- **Never mix manual positioning with a layout for the same children.** `Position` is ignored by the layout; the manual value just hides the bug until the layout changes.
- **Never let two systems size the same axis.** A parent with `AutomaticSize.Y` measures children; a child with scale `1` height asks the parent for its height. That is circular. See §3.1.
- **A `ScrollingFrame` needs a bounded height before it will scroll.** If its parent auto-sizes and nothing bounds the scroller, the scroller grows with its canvas and never scrolls. Bound it with a flex slot inside a defined-height container, or a clamped viewport-derived height. See §4.4.
- **Reserve room by subtracting from scale, not by overlapping.** A label beside a fixed button uses `Size.X = UDim.new(1, -(buttonSize + gap))`, or better sits in a horizontal `UIListLayout` with `Fill`. Derive the reserved amount from the same token as the atom.
- **For "left group / right group" rows**, use layout-level `HorizontalFlex` / `VerticalFlex = SpaceBetween`, a Spacer with `UIFlexItem.Fill` when content sits between the groups, or `HorizontalAlignment.Right` when the whole group belongs on the right.
- **Prefer layout-level flex for whole-row rhythm, `UIFlexItem` for exceptions.** `HorizontalFlex` / `VerticalFlex` distribute extra space among all siblings (`Fill`, `SpaceAround`, `SpaceBetween`, `SpaceEvenly`); a `UIFlexItem` on one child says "this child grows/shrinks differently from the rest".

### 3.1 Auto-sizing without circular measurement

`AutomaticSize.Y` on a container measures **all visible children**. This is what lets a panel hug its content, but it also means a child that uses scale height (`UDim2.fromScale(1, 1)`) inside the auto-height container has no height to scale to.

- The **container** is auto-height (`AutomaticSize.Y`).
- The **face/content** that it measures is also content-driven on that axis (`Size.Y = 0` + `AutomaticSize.Y`, or a token height), not `1,1`.
- A scale-height child only belongs under a container whose height is already defined (scale, flex slot, or token).
- On the first layout pass an auto-height frame may report `0` for its height. Treat a zero design size as "not measured yet", never divide by it and never collapse the UI permanently. Recompute when `Size` changes.

Example shape (roblox-ts):

```ts
const panel = new Instance("Frame");
panel.AnchorPoint = new Vector2(0.5, 0.5);
panel.Position = UDim2.fromScale(0.5, 0.5);
panel.Size = UDim2.fromOffset(DESIGN_WIDTH, 0); // width is the design width; height comes from content
panel.AutomaticSize = Enum.AutomaticSize.Y;
panel.BackgroundTransparency = 1;

const bands = new Instance("UIListLayout");
bands.FillDirection = Enum.FillDirection.Vertical;
bands.SortOrder = Enum.SortOrder.LayoutOrder;
bands.Padding = new UDim(0, SPACE.sm);
bands.Parent = panel;

const surface = new Instance("Frame");
surface.Size = new UDim2(1, 0, 0, 0);
surface.AutomaticSize = Enum.AutomaticSize.Y; // the measured child reports its own height
surface.LayoutOrder = 1;
surface.Parent = panel;
```

The `DESIGN_WIDTH` here is valid only because the whole composition is drawn through the uniform fit scale in §5.1.

---

## 4. Recurring structures

### 4.1 A row that fills remaining width

Use a horizontal `UIListLayout`. The main content takes `Fill`; trailing atoms keep their fixed token size. This is the header pattern: title left, close button right.

```ts
const header = new Instance("Frame");
header.Size = new UDim2(1, 0, 0, HEADER_HEIGHT);
header.BackgroundTransparency = 1;
header.LayoutOrder = 1;

const row = new Instance("UIListLayout");
row.FillDirection = Enum.FillDirection.Horizontal;
row.SortOrder = Enum.SortOrder.LayoutOrder;
row.VerticalAlignment = Enum.VerticalAlignment.Center;
row.Padding = new UDim(0, SPACE.sm);
row.Parent = header;

const title = new Instance("TextLabel");
title.Size = new UDim2(0, 0, 1, 0); // flex decides the width; the row decides the height
title.LayoutOrder = 1;
title.Parent = header;

const titleFlex = new Instance("UIFlexItem");
titleFlex.FlexMode = Enum.UIFlexMode.Fill;
titleFlex.Parent = title;

const close = new Instance("TextButton");
close.Size = UDim2.fromOffset(CLOSE_BUTTON_SIZE, CLOSE_BUTTON_SIZE); // atom
close.LayoutOrder = 2;
close.Parent = header;
```

For a row of equal columns (two sections side by side), either set `row.HorizontalFlex = Enum.UIFlexAlignment.Fill` so siblings share width equally, or give each child `new UDim2(1 / n, -(gap * (n - 1)) / n, 0, 0)` when you need explicit reserved gaps. Do not hard-code a pixel width per column.

```ts
// Equal-width toolbar buttons: one rule on the layout instead of a UIFlexItem on every child
toolbarLayout.HorizontalFlex = Enum.UIFlexAlignment.Fill; // siblings share width equally
button.Size = UDim2.fromScale(0, 1); // layout Fill overrides width; height fills the row
```

### 4.2 A centered row of content-sized controls (tabs, chips, filter buttons)

The row hugs its children; the row itself is centered by anchoring; each child hugs its label and reserves its padding with `UIPadding`.

```ts
const strip = new Instance("Frame");
strip.Size = new UDim2(1, 0, 0, TAB_STRIP_HEIGHT);
strip.BackgroundTransparency = 1;

const row = new Instance("Frame");
row.AnchorPoint = new Vector2(0.5, 0);
row.Position = UDim2.fromScale(0.5, 0); // the one place anchoring is allowed: placing the group
row.Size = new UDim2(0, 0, 1, 0);
row.AutomaticSize = Enum.AutomaticSize.X;
row.BackgroundTransparency = 1;
row.Parent = strip;

const rowLayout = new Instance("UIListLayout");
rowLayout.FillDirection = Enum.FillDirection.Horizontal;
rowLayout.SortOrder = Enum.SortOrder.LayoutOrder;
rowLayout.VerticalAlignment = Enum.VerticalAlignment.Center;
rowLayout.Padding = new UDim(0, SPACE.xs);
rowLayout.Parent = row;

// For each tab:
const tab = new Instance("TextButton");
tab.Size = new UDim2(0, 0, 1, 0);
tab.AutomaticSize = Enum.AutomaticSize.X; // width follows label + padding
tab.LayoutOrder = i + 1;
tab.Parent = row;

const padding = new Instance("UIPadding");
padding.PaddingLeft = new UDim(0, SPACE.md);
padding.PaddingRight = new UDim(0, SPACE.md);
padding.Parent = tab;
```

When the set of items needs to wrap onto a new line, set `UIListLayout.Wraps = true` on a bounded-width layout, or use `UIGridLayout` when a uniform 2D grid is wanted. When the whole row should fill the width equally (segmented control), set `rowLayout.HorizontalFlex = Enum.UIFlexAlignment.Fill` (or equal scale widths) rather than auto width.

### 4.3 A wrapping grid whose column count is automatic

A grid cell may legitimately be a fixed size: the grid uses that cell width to decide how many columns fit, so a phone naturally gets fewer columns with no breakpoint. This is a responsive answer, not a fixed-layout one — **the container is still fluid**.

```ts
const scroller = new Instance("ScrollingFrame");
scroller.Size = new UDim2(1, 0, 0, GRID_VIEWPORT_HEIGHT); // bounded, see 4.4
scroller.AutomaticCanvasSize = Enum.AutomaticSize.Y;
scroller.CanvasSize = UDim2.fromOffset(0, 0);
scroller.ScrollingDirection = Enum.ScrollingDirection.Y;
scroller.ElasticBehavior = Enum.ElasticBehavior.Never;

const grid = new Instance("UIGridLayout");
grid.CellSize = UDim2.fromOffset(CARD_WIDTH, CARD_HEIGHT);
grid.CellPadding = UDim2.fromOffset(SPACE.xs, SPACE.xs);
grid.SortOrder = Enum.SortOrder.LayoutOrder;
grid.Parent = scroller;

const padding = new Instance("UIPadding");
padding.PaddingTop = new UDim(0, SPACE.sm);
padding.PaddingBottom = new UDim(0, SPACE.sm);
padding.PaddingLeft = new UDim(0, SPACE.sm);
padding.PaddingRight = new UDim(0, SPACE.sm);
padding.Parent = scroller; // same frame as the grid and the clip
```

The number of columns is a consequence of `CARD_WIDTH` and the container width. Do not compute columns or inject rows manually. The cards themselves fill their cell (`Size = UDim2.fromScale(1, 1)`) and arrange their own internals with a layout. If the padding and grid are split across different frames, the cells lose the inset or collapse — keep them on the frame the items are parented to.

### 4.4 Scrolling inside a panel

A `ScrollingFrame` scrolls only when its own height is bounded. Two valid shapes:

- **Defined-height composition** (e.g. a sheet with a designed height): header and footer take token heights; the scrolling region has `Size.Y = 0` + `UIFlexItem.Fill`, so it takes exactly the space the bands leave. This is the simplest flexbox `flex:1` scroll pattern.
- **Auto-height sheet**: the sheet hugs its content, so an unbounded grid would grow the sheet forever. Give the scrolling region its own bounded height derived from the viewport with a clamp, and recompute it on `ViewportSize` changes:

```ts
const height = math.clamp(viewport.Y * SCROLL_FRACTION, MIN_SCROLL_HEIGHT, MAX_SCROLL_HEIGHT);
scroller.Size = new UDim2(1, 0, 0, height);
```

Never leave a `ScrollingFrame` under an `AutomaticSize.Y` parent without one of those bounds: it will grow to fit its entire canvas and appear not to scroll. A scrolling child in flex also needs a bounded parent (the flexbox "min-height: 0" lesson).

### 4.5 Full-screen HUD elements

- A HUD root fills its `ScreenGui`: `Size = UDim2.fromScale(1, 1)`. Do not give a HUD root a designed pixel width.
- Pin immediate children by intent: top-center = `AnchorPoint(0.5, 0)` + `Position.fromScale(0.5, 0)`; top-left = defaults; bottom-center = `AnchorPoint(0.5, 1)` + `Position.fromScale(0.5, 1)`.
- A full-width strip uses `Size = new UDim2(1, 0, 0, tokenHeight)`, never a fixed pixel width.
- A floating card/panel uses its auto/design content size, anchored at its intended screen point. If it is a designed composition, apply the uniform fit scale from §5.1 only if it can outgrow the viewport; small HUD atoms that already fit do not need a fit scale.
- HUD elements do not rearrange per device. If they are flow-sized, wrapping/grids may naturally change columns; that is the layout doing its job, not a device branch.

### 4.6 Paged views and carousels

For swipeable/scrollable full-page content (onboarding pages, item detail carousels), use `UIPageLayout` inside the bounded page container instead of hand-animating positions. It positions siblings as full-size pages, one at a time, with built-in touch, scroll-wheel, and gamepad input support.

```ts
const pages = new Instance("UIPageLayout");
pages.Animated = true;
pages.Circular = false;
pages.TouchInputEnabled = true;
pages.GamepadInputEnabled = true;
pages.ScrollWheelInputEnabled = true;
pages.Parent = pageContainer;

// Each page is a child with Size = UDim2.fromScale(1, 1); UIPageLayout owns its position.
page.Size = UDim2.fromScale(1, 1);
page.LayoutOrder = index;
```

Reach for `UIPageLayout` only for true pagination; a scrolling list of cards is still a `ScrollingFrame` + layout.

---

## 5. Fitting different screens

There are **two different problems**, and they use different tools:

1. **Flow layout adapts the arrangement** — scale units, `AutomaticSize`, flex fills, wrapping grids. This is for HUD and panels whose dimensions genuinely follow their parent/content.
2. **A designed composition is drawn smaller as a whole** — a uniform `UIScale` computed from the viewport and the composition's design size. This is for modal panels/sheets/toasts/pickers that have one tuned desktop composition and must look identical everywhere.

They do not fight because a designed composition uses the second; a full-screen HUD uses the first. Do not mix `UISizeConstraint` clamping into a composition that is uniformly scaled.

### 5.1 Uniform composition fit (for overlay panels)

The rule:

> **One multiplier for both axes, chosen so the whole panel fits the screen, never above `1`.**

```
scale = min(
  (viewport.X * MAX_WIDTH_FRACTION) / design.X,
  (viewport.Y * MAX_HEIGHT_FRACTION) / design.Y,
  1
)
scale = clamp(scale, MIN_LEGIBLE_SCALE, 1)
```

Why each part matters:

- **Uniform (one number)** — width, height, gaps, type, corners and strokes all scale together. Scaling axes separately squashes the panel and reflows every band.
- **The smaller axis wins** — a landscape phone is wide and short; fitting width alone drops the bottom off-screen. `min` puts the whole composition on screen in every orientation.
- **Never enlarges above `1`** — a 4K monitor should show the designed panel, not invent a second larger design.
- **Zero is "not measured yet"** — a minimised viewport reports `0` and an auto-height sheet reports `0` height before layout resolves. Skip any zero axis; if both are invalid, return `1`. Never divide by zero and never collapse the panel on frame one.
- **Legibility floor** — very small windows clamp to a named minimum (for example `0.45`). Going below makes text unreadable; a visible clip is more honest and reportable. The floor is a tunable token, not an accident.
- **Design size stays on the root** — `UIScale` multiplies rendering and does **not** change `Size`. Read the design dimensions from `root.Size.X.Offset` / `root.Size.Y.Offset`, including the resolved height of an auto-height root after layout writes it back. The root's `Size` is therefore the same reference pixels on every screen.
- **Recompute on change** — subscribe to `Workspace.CurrentCamera`'s `ViewportSize` and to the root's `Size` (for auto-height resolution). Apply the same `UIScale` instance rather than stacking new ones. Disconnect on `Destroying`; panels and toasts may be rebuilt often.
- **Keep the math pure** — a function like `fitScaleFor(viewport, design): number` is testable against literals; a separate function applies it to the instance. Do not bury the arithmetic in camera callbacks.

Minimal pure function:

```ts
const MAX_FRACTION = new Vector2(0.92, 0.9); // placeholders, tune by design
const MIN_LEGIBLE_SCALE = 0.45;

export function fitScaleFor(viewport: Vector2, design: Vector2): number {
	let smallest = math.huge;

	if (viewport.X > 0 && design.X > 0) {
		smallest = math.min(smallest, (viewport.X * MAX_FRACTION.X) / design.X);
	}
	if (viewport.Y > 0 && design.Y > 0) {
		smallest = math.min(smallest, (viewport.Y * MAX_FRACTION.Y) / design.Y);
	}

	if (smallest === math.huge) {
		return 1; // nothing measured yet
	}

	return math.clamp(smallest, MIN_LEGIBLE_SCALE, 1);
}
```

Apply it to the composition root:

```ts
// root stays at its design size, centred in the ScreenGui
root.AnchorPoint = new Vector2(0.5, 0.5);
root.Position = UDim2.fromScale(0.5, 0.5);
// root.Size is DESIGN_WIDTH x content height, or DESIGN_WIDTH x DESIGN_HEIGHT

const fit = new Instance("UIScale");
fit.Name = "FitScale";
fit.Parent = root;

const recompute = () => {
	const camera = Workspace.CurrentCamera;
	const viewport = camera !== undefined ? camera.ViewportSize : new Vector2(0, 0);
	const design = new Vector2(root.Size.X.Offset, root.Size.Y.Offset);
	fit.Scale = fitScaleFor(viewport, design);
};

const camera = Workspace.CurrentCamera;
const sizeChanged = root.GetPropertyChangedSignal("Size").Connect(recompute);
const viewportChanged = camera?.GetPropertyChangedSignal("ViewportSize").Connect(recompute);

root.Destroying.Connect(() => {
	sizeChanged.Disconnect();
	viewportChanged?.Disconnect();
});
recompute();
```

Do not add a `UISizeConstraint` clamp on top of a uniform-scaled composition. A constraint changes layout width while leaving internal bands at design proportions — it squashes the design instead of scaling it. Pick one mechanism.

### 5.2 Fixed-size elements inside a scaled composition

Inside the root, fixed pixel atoms and design sizes are fine and expected — they are all multiplied visually by the one `UIScale`. A close button, a header height, spacing padding and a design width belong to the *design coordinate space*; the viewport never sees them raw. The rule against fixed pixels applies to things **not** inside a uniformly scaled composition or to dimensions that should follow parent/content but were hard-coded instead.

### 5.3 Bounding a single floating element

For a non-composition element that must stay inside the viewport (a toast, a tooltip, a notice card), a `UISizeConstraint` with `MaxSize = viewport * fraction` is acceptable — but it takes pixels, so:

- compute it from `Workspace.CurrentCamera.ViewportSize`, not from a hard-coded screen size;
- recompute it on `ViewportSize` changes (a phone rotated, a desktop window dragged narrower, split view);
- guard a missing camera or zero viewport by keeping the existing size;
- never put this on a composition that uses uniform fit.

### 5.4 Safe areas, layers, and `ScreenGui` baseline

UI lives in a `ScreenGui` (in `StarterGui` or created by a client controller and parented to the player's `PlayerGui`). UI code is client-only; the server does not touch `PlayerGui` in normal designs.

Set these deliberately on every persistent HUD/menu `ScreenGui`:

- **`ResetOnSpawn = false`** — keep HUD/menu state across the player's death/respawn, unless the UI is explicitly round-local.
- **`ZIndexBehavior = Enum.ZIndexBehavior.Sibling`** — a consistent, explicit draw-order model; keep layer `DisplayOrder` centralised rather than relying on sibling accident.
- **`ScreenInsets`** — the safe-area mechanism; choose once per layer by purpose:
  - **`CoreUISafeInsets`** — interactive HUD controls that must clear hardware notches and the Roblox top bar/chat controls.
  - **`DeviceSafeInsets`** — full-bleed status strips/backgrounds that should span the full screen width and only avoid hardware notches; each tenant owns any vertical offset below the top bar.
  - **`None`** — full-screen backdrops, dims, transitions, and edge-pinned effects that must reach the physical screen edges.
- **`IgnoreGuiInset`** — only as a deliberate design choice for full-bleed/custom-chrome UI; do not mix it haphazardly with `ScreenInsets`.
- **Parent last** — build/style the tree before assigning it to `PlayerGui` (or the parent root) where practical; this avoids a flicker/incomplete first layout pass.

Elements choose a layer; devices do not. Do not create a new `ScreenGui` per controller with its own display order/inset, and do not branch on device type. Centralise layer constructors and display order in one place.

---

## 6. Text and content edges

- **Use a closed type scale.** Never invent `TextSize = 18` at a call site. When a panel needs type one step larger, derive/change the scale table, so row heights derived from line heights stay in step.
- **Text labels fill the available width or hug as intended.** A multiline label that must grow vertically uses `TextWrapped = true` + `AutomaticSize.Y`. A label in a horizontal row that takes leftover width uses `UIFlexItem.Fill` or `Size.X = 1` minus reserved space.
- **`TextScaled` is only safe with `UITextSizeConstraint`.** Without a max the engine can shrink a long label to a smear or blow a short one up to container width; without a min it can become unreadable. Cap at what the longest label in the set can reach so short labels don't outgrow their neighbours. Prefer type tokens + wrapping for normal copy; reserve auto-type for badges/short marks.
- **Test empty, one-item, and many-item states** as well as long names. Layouts must survive zero visible children without leaving orphaned gaps; grids must scroll rather than grow the panel past the viewport; long labels must wrap/ellipsis rather than overflow.
- **Hidden children** should be removed from layout flow or ordered consistently; don't leave phantom gaps from manual offsets.
- **RichText and escaping:** `RichText = true` enables inline markup (`<b>`, `<i>`, `<font>`, `<stroke>`, etc.). Escape or strip any user-supplied text before putting it into rich markup.
- **Filter player-authored text shown to other players:** any text one player can write and another can see (names, signs, guild names, trade notes) must be filtered with `TextService:FilterStringAsync` on the server — UI code should not render unfiltered cross-player text.
- **Fonts and weights:** prefer `FontFace = Font.new("rbxasset://fonts/families/GothamSSm.json", Enum.FontWeight.Bold)` (or the project's chosen font asset) so weights come from one family/style token instead of mixing legacy font enums.
- **Localization:** use `LocalizationTable`s/auto-translation for player-facing copy and avoid baking text into images. Localized strings can be much longer than English placeholders — that is another reason labels wrap and rows auto-height.
- **Contrast and readability:** phone-readable text is roughly ≥ 14 px. For text over variable backgrounds, use `bg:GetContrastingColor()` to choose black/white (or the best candidate) and check `foreground:GetContrastRatio(background)` — aim for at least 4.5:1 on body text.

### 6.1 Cross-platform input, focus, and accessibility

- **Use `GuiButton.Activated` for actions.** It works for mouse, touch, and gamepad; `MouseButton1Click` is mouse-only and should not be the action path for a cross-platform UI.
- **Detect input mode properly.** Read `UserInputService.PreferredInput` (`KeyboardAndMouse`, `Touch`, `Gamepad`) and listen to `UserInputService:GetPropertyChangedSignal("PreferredInput")` when swapping button prompts or input hints. Do not infer platform from `TouchEnabled`/`KeyboardEnabled` alone, and never rebuild the whole layout per platform.
- **Gamepad/console:** every interactive element should be reachable: set `Selectable` appropriately, set `GuiService.SelectedObject` when a menu opens, group controls with `SelectionGroup` / `NextSelection*` properties for predictable D-pad navigation, and support the back/close button (`ButtonB`) to dismiss menus. `SelectionGained`/`SelectionLost` expose an `inputDirection` (`Enum.GuiNavigationDirection`) when you need directional focus behavior.
- **Input Action System:** on-screen buttons can trigger the same actions as device inputs through `InputBinding.UIButton`; keep one action path instead of duplicating button-specific logic.
- **Touch ergonomics:** minimum touch target ≈ 44×44 px (our atom/touch-target exception in §7 is there for this) and phone-readable text ≥ 14 px. Do not rely on hover-only affordances to explain functionality.
- **Visual accessibility:** contrast ratio ≥ 4.5:1 for body text (see §6); use Style queries for presentation variants like high-contrast or gamepad prompt emphasis, not for a second layout composition.

### 6.2 Motion, drag, visibility, and performance

- **Put UI creation on the client.** Controllers own state; the UI layer renders it. Never update `PlayerGui` from the server in a normal design.
- **Tween render properties, not layout sizes.** Animate `UIScale.Scale` for pop/press/hover feedback and transparency for fades. Tweening `Size` reflows every sibling (and is what makes grids jump under a click).
- **`CanvasGroup`** fades or transforms an entire subtree via `GroupTransparency`, which is handy for fading whole panels. It renders the subtree to a texture, so use it for transitional panels rather than large always-visible UI, and watch memory/quality cost.
- **Drag-and-drop:** use `UIDragDetector`; the old `GuiObject.Draggable` path is deprecated for new work. Make drag handles big enough for touch and keep drop state accessible to gamepad/keyboard too.
- **Hide closed menus; do not destroy/recreate them every time.** Toggle `Visible = false` on the panel or `Enabled = false` on its `ScreenGui`. Only rebuild when content genuinely changes, and build large lists lazily or virtualize them.
- **Do not set properties every frame** when values have not changed; unnecessary property writes and per-frame text updates cost frame time.
- **Watch effect cost:** many `UIGradient`, `CanvasGroup`, or `UIStroke` instances on dynamic UI can be expensive — check the MicroProfiler if a busy screen drops frames.
- **Framework note:** use the project's existing framework (React-lua/React, Fusion, Vide, or plain instances) consistently; these layout rules apply regardless. Keep game state in controllers, UI as a pure renderer of state that emits user intents.

### 6.3 World-space UI

- **`BillboardGui`** faces the camera for names/health bars/overhead labels; set `MaxDistance` and `AlwaysOnTop` sparingly, size with scale so it behaves with distance, and account for parts streaming out (it stops rendering when its part is gone).
- **`SurfaceGui`** puts UI on a screen/sign on a part; prefer `Adornee` + keeping the gui in `PlayerGui` when the UI is per-player. Some screen-space effects do not work in world-space gui containers (engine blur, for example), so verify the visual result in place.
- **`ProximityPrompt`** gives cross-platform interaction UI for free; still validate the interaction on the server.
- World-space UI has no `ScreenGui` safe-area contract — test it at distance, in bright/dark scenes, and with parts streaming in/out.

---

## 7. Fixed pixels: the explicit exception policy

Fixed pixels are **not banned** — they are required for atoms and design tokens. They are banned as a substitute for layout. A fixed value is acceptable only if all of these are true:

1. **It is a named constant or shared token**, not a raw literal buried in a builder.
2. **It belongs to one of these categories:**
   - **Type/space/stroke/corner tokens** — e.g. `SPACE.sm`, `TYPE.body.size`, hairline stroke.
   - **An atom** — close button, icon, swatch, avatar ball, coin, checkbox, badge mark; its size is intrinsic to the object and must stay square/recognisable (`UIAspectRatioConstraint` or one token side).
   - **A structural band height** — header/footer/tab-strip height kept constant so the content below doesn't shift; the band's **width** is still `1` or flex.
   - **A grid cell size** — where column count is meant to derive from available width and wrap. The grid container remains fluid.
   - **The design width/reference size of a uniformly-scaled composition** — valid only together with a uniform fit scale; never raw on an unscaled screen.
   - **A bounded scroller height** — derived from viewport/clamp or a flex slot, not an arbitrary guessed value at the call site.
   - **A minimum touch target / legibility floor** — e.g. a control's minimum usable height, with a reason.
3. **It cannot break when the screen shrinks**, because the thing it lives in is either fluid, wrapping, or uniformly scaled.
4. **It has a comment saying why fixed is the responsive answer.**

### Red flags (agent should stop and fix)

- `UDim2.fromOffset(400, 300)` for a panel, screen root, HUD strip, row, or card that should fill/hug.
- A label or button placed with `Position = UDim2.fromOffset(x, y)` inside a list/grid container.
- A full-screen root whose `Size` is a pixel width/height.
- Manually summing band heights (`44 + 36 + 76 + …`) to set a panel height instead of auto-height or flex.
- A `UIScale` added to an individual child inside a `UIListLayout` to make it bigger/smaller for the screen; the layout still reserves its unscaled box, so it overlaps its neighbours. (Hover/press feedback is the one legitimate per-control `UIScale`: a brief render-only tween that intentionally does not reflow neighbours.)
- `if (device === "Phone")` or `if (viewport.X < 600)` creating a second composition. Natural reflow via wrapping grid/flow is fine; a hand-written breakpoint is not.
- Copying the same pixel literal into several files or call sites instead of exporting a token.
- Fixing overflow by shrinking `TextSize` or clamping `UISizeConstraint` on a designed composition. Find the sizing authority that is wrong.

---

## 8. Failure modes → cause → fix

| Symptom | Likely cause | Correct fix |
|---|---|---|
| Panel is wider/taller than a phone and cut off | Root/panel uses fixed pixel size with no fit | Design size + uniform `UIScale` fit (§5.1); no `UISizeConstraint` clamp on a composition |
| Panel squashed, bands compressed, shapes distorted | `UISizeConstraint` MaxSize clamping layout width/height | Remove constraint; uniform `UIScale` after layout |
| Bottom of modal off-screen in landscape | Scaling by width only | Fit scale uses `min` of both axes |
| Empty panel huge on tall monitor | Height set to a screen fraction (`fromScale(1, 1)`) instead of content | Auto-height panel / content-driven face; design width + fit scale |
| Button labels overlap or row drifts on resize | Manual `Position` offsets, or hard-coded widths that ignore label length | `UIListLayout` + `HorizontalFlex = Fill`/`SpaceBetween` or per-child `UIFlexItem`; or `AutomaticSize.X` + `UIPadding` |
| Tabs spread to fill the whole sheet | Row uses `Size.X = 1` instead of hugging | Centered row with `AutomaticSize.X`; children auto-width |
| Panel first frame collapses to 0 or jumps | Auto-height not resolved; scale arithmetic divided by zero design | Skip zero axes; return `1`; listen for root `Size` changes |
| Purchase buttons clipped at bottom of auto-height sheet | Parent auto-height + child `fromScale(1, 1)` circular measurement | Container auto-height + content-measured face; avoid scale height inside auto parent |
| Window resize doesn't re-fit panel | Viewport read once at mount; no `ViewportSize` subscription | Recompute fit on camera `ViewportSize` and root `Size`; disconnect on destroy |
| Scrolling frame grows and never scrolls | Unbounded height under auto-height parent | Bound the scroller (flex slot in fixed-height composition, or clamped viewport-derived height) |
| Grid shows a fixed number of columns or overflows on phone | Manually placed cards or computed columns | `UIGridLayout` with cell width; let columns derive from width; grid in bounded scroller |
| UI behaves inconsistently across devices | Per-device branches / per-controller ScreenGui insets | One composition, centralised layers/insets, uniform fit or natural flow |
| Labels render at wildly different sizes | `TextScaled` without a constraint, or per-call-site `TextSize` | Type-scale tokens + wrap; if auto-type, `UITextSizeConstraint` |
| One child recoloured/relaid and neighbours shift | Sizing by content changes on state change without reserving space; or manual offsets | Layout + fill; reserve fixed atom space with tokens; use hover `UIScale` only for feedback |

---

## 9. Implementation checklist (structure)

Before writing UI code:

- [ ] Draw the container tree (even as a comment): which frame owns which layout?
- [ ] For every container, name the width authority and height authority (§0.2).
- [ ] For every child in a flow, decide: Fill / Hug / Equal share / Atom token.
- [ ] Decide whether this is a **flow HUD** or a **designed composition** (uniform fit), not both.
- [ ] Decide the `ScreenGui` baseline: `ResetOnSpawn = false` (unless round-local), `ZIndexBehavior = Sibling`, layer/inset contract centralised.
- [ ] Decide token/style source: engine StyleSheets (tokens + themes) and/or shared module tokens; one source, no duplicates.
- [ ] Identify input modes and gamepad focus path, not just mouse clicks.

While writing:

- [ ] Transparent containers for flow; no visible boxes used as spacer hacks (use transparent Spacer + `UIFlexItem.Fill`).
- [ ] `LayoutOrder` explicit and ordered.
- [ ] `UIListLayout.Padding` or `UIPadding` using spacing tokens; no invented margins.
- [ ] Use layout-level `HorizontalFlex` / `VerticalFlex` (`Fill`, `SpaceBetween`, `SpaceAround`, `SpaceEvenly`) for shared distribution; `UIFlexItem` only for individual child exceptions; `Wraps = true` or `UIGridLayout` for wrap.
- [ ] Vertical flow list on panel surfaces; nested rows/grids inside.
- [ ] Buttons/controls: hit area is the button itself; its size comes from auto/fill or atom token; labels are children arranged by layout if multiple lines.
- [ ] Interactive controls use `Activated`, are `Selectable`, have a sensible open focus (`GuiService.SelectedObject`), D-pad navigation group, and a back/close path; touch targets ≈44×44 px, phone text ≥14 px.
- [ ] Scroll areas bounded; grid wrapped in scroller with `AutomaticCanvasSize`; pages use `UIPageLayout` only for true pagination.
- [ ] Full-screen roots sized `1,1`; strips width `1`; no hard-coded screen dimensions.
- [ ] Designed overlays centred with `AnchorPoint(0.5,0.5)`, design width + auto-height or design height, uniform fit, and no constraint fighting it.
- [ ] Type from tokens; line heights used for band sizing where relevant; contrast checked for text on variable backgrounds; player-authored cross-player text filtered server-side; rich text escaped.
- [ ] Motion uses render properties (`UIScale`, transparency, `CanvasGroup` for panels) not layout sizes; closed panels hidden with `Visible`/`Enabled`, not rebuilt needlessly; no per-frame unchanged property writes.
- [ ] All connections (viewport, size, `PreferredInput`, selection) cleaned up on `Destroying`.

Before finishing — verify against these cases:

- [ ] Desktop 1920×1080 shows the design at scale `1` and nothing moved unexpectedly.
- [ ] Small landscape phone (e.g. 844×390) shows the whole composition; auto-height panel fits by the binding axis.
- [ ] Portrait/tiny window (e.g. 390×844, 200×200) clamps/floors deliberately; nothing vanishes or divides by zero.
- [ ] Tablet, console 10-foot, and 4K layouts tested in Device Simulator; touch targets/text remain usable.
- [ ] Resizing or rotating the window updates fit scale and any viewport-derived bounds.
- [ ] Mouse, touch, and gamepad all activate controls; gamepad can focus/select/navigate/close menus predictably.
- [ ] Long label and localized string, empty list, many items/grid overflow all remain inside the panel and scroll where intended.
- [ ] Search the diff for `fromOffset`, `UDim.new(0`, and literal `Position` assignments. Every remaining one is an atom/token/design size with a stated reason — none is a container sized by guesswork.

---

## 10. roblox-test visual identity: Chunky Arcade hybrid (project-specific)

Sections 0-9 are project-independent layout and structure rules. This section is the project-specific visual language layered on top. It is intentionally a hybrid: the dark, structured **Chunky UI** kit is the foundation for every controller, while the HUD keeps the colourful arcade energy of the DontSpillIt theme as controlled accent colour. Neither style replaces the other; do not drift back to either the old purple/brown glossy cartoon surfaces or flat grey rectangles.

### 10.1 Single source of truth

- **Palette, surfaces and semantic accents:** `src/shared/ui/theme.ts` (`chunkyDarkTheme()`). Use its `paint.surface/panel/card/trough` ladder and `colors.textPrimary/textSecondary/textDisabled/border/outline/accent/success/warning/error/coin/premium/red/blue/green/gold/orange/violet/cyan/rarity` fields. Add or retune colours here first, never in a controller.
- **Structural and pressable primitives:** `src/shared/ui/chunky-panel.ts` (`buildChunkyPanel`), `shared/ui/chunky-chrome.ts` (`applyChunkyChrome`, `shadowOf`, `addChunkyRing`, `dimChunkyChrome`), `shared/ui/chunky-button.ts` (`buildChunkyButton` for rail poster cards), `shared/ui/panel.ts` (`PanelHeader`, `PanelFooter`), `shared/ui/tabs.ts` (`TabStrip`), `shared/ui/text.ts` (`createLabel`, `outlineText`, `addTextSizeConstraint`), `shared/ui/press.ts` (`attachPressFeedback`), `shared/ui/shadow.ts` (`applyElevation`), `shared/ui/swatches.ts` (power/coin tokens) and `shared/ui/scale.ts` (`FONT`, `RAIL_FONT`, `TYPOGRAPHY`, `PANEL_TYPE`, `SPACING`).
- **DontSpillIt HUD compatibility layer:** `src/client/dontSpillIt/uiThemeBuilder.ts` exports `Theme` as an adapter over `chunkyDarkTheme()`. HUD, voting, results, winner and Locker code call `Theme.*` rather than defining another palette. Do not add a new local colour constant when a shared token exists; if a new role is needed, add it to `theme.ts` and expose it through `Theme` only if legacy HUD call sites require it.
- **Shared kit owns the look:** Store and Inventory (`src/client/shop/*`), Admin (`src/client/adminPanel.ts`), and HUD/Locker (`src/client/dontSpillIt/uiController.ts`, `lockerUi.ts`) all use this one system. New controllers must follow it; do not create a parallel theme.

### 10.2 Palette and surface rules

- **Surfaces are cool charcoal, not warm plum, brown or cream.** Recessed wells use `paint.surface`; sheets/panels use `paint.panel` with a restrained vertical sheen from panel toward trough; cards/rows use `paint.card`; inputs, grooves and inactive wells use `paint.trough`.
- **One thick black outline per face.** Use `colors.outline` (near-black) at roughly 3-6 px, with `ApplyStrokeMode.Border` and round joins. The warm brown outlines, cream card backgrounds and light lavender panels from the original DontSpillIt UI are retired.
- **Colour is an accent budget, not a surface default.** Saturated `accent`/`red`/`orange`/`green`/`gold`/`violet`/`cyan` fills belong on pressable controls, identity badges, active/selected states and semantic highlights (danger, success, rarity, timer, soup fill). Large panels and rows stay charcoal so these colours read at a glance.
- **Gloss is a button affordance, not a surface finish.** Pressable controls carry the visible top sheen (the shared `Highlight` or `Theme.AddGloss` on legacy HUD/Locker buttons) together with the thick outline and hard shadow; matte surfaces do not. Headings, status pills, timers, vote totals, progress fills and leaderboard rows stay flat dark with coloured text/border when state needs emphasis. Saturated fills and glossy strips on non-interactive labels made them read as buttons while real controls looked flat, so reserve gloss for anything that accepts `Activated`. Do not reintroduce glossy bubble gradients: shared chrome/buttons may use a flat face or restrained two-tone sheen, while full gradients belong to brand/illustration art such as the logo and bowl preview.

### 10.3 Depth, typography and motion

- **Elevation:** use `applyElevation(frame, "overlay" | "control" | "rail")` so every shadow is a native `UIShadow` child. Never create sibling shadow frames. Hover/press feedback uses `attachPressFeedback` (a brief render-only `UIScale` tween); never animate layout `Size` for press feedback.
- **Pressable chrome:** `applyChunkyChrome` / `buildChunkyButton` use a transparent hit area, an inset face with a thick outline, a same-hue shadow from `shadowOf(faceColor)`, and pressed state where the face grows flush and the shadow disables. Use `setRaised`/`setFace`-style state changes instead of hand-building different button looks.
- **Typography:** headings and action labels use `RAIL_FONT` (GothamBlack); body copy, inputs and secondary labels use `FONT` (GothamMedium). HUD/action text may carry a dark glyph outline (`outlineText`); body copy stays clean. `uiThemeBuilder.MakeText` maps legacy `Enum.Font.FredokaOne` call sites onto this table, so new HUD code should pass the shared fonts or `Theme.MakeText` rather than introducing another display face. The brand logo is the only deliberate display-lettering exception.
- **Text contrast:** primary text is white, secondary is `colors.textSecondary`, disabled is `colors.textDisabled`. If a face is gold/yellow, use `colors.outline` or `colors.trough` for the label; on dark/green/red/blue faces use white with a dark outline. Never leave dark brown text on a now-dark charcoal card.

### 10.4 Controller conventions

- **Store/Inventory:** build with `buildChunkyPanel`; controls/cards/tabs with `applyChunkyChrome` + `attachPressFeedback`; labels/panels with `createLabel`, `PanelHeader`, `PanelFooter`, `TabStrip`; scroll wells use `theme.paint.surface`. Rail cards use `buildChunkyButton` with their red/blue identity colours. Both sheets start closed and stay closed when a player returns from a round; the rail is available for manual opens only while the player is out of active play. `src/client/shop/controller.ts` gates on `IN_KITCHEN_ATTRIBUTE` (the current DontSpillIt stack's per-player "on the active course / has not returned to lobby" flag, since the legacy `RoundPhase` attribute is no longer written): when it becomes true it closes any open sheet and hides the rail, and when it clears it shows the rail again without reopening a panel.
- **Admin:** use `buildChunkyPanel` for the compact charcoal drawer and `applyChunkyChrome` for toggle/fly/set buttons. Keep its tokens in `adminPanel.ts` (`THEME`, widths, spacing) and change state through the shared face/shadow helper, not a second styling stack. The panel is a floating overlay with viewport clamping; do not widen it into a full-width bar. Drag it by the ADMIN/CLOSE header with mouse or touch: pointer tracking lives on the header while global move/end events move the top-left, keeping the whole panel inside the screen margins and preserving the chosen position across expand/collapse and viewport resizes. Do not use deprecated `GuiObject.Draggable`; a root `UIDragDetector` would steal drags from the speed TextBoxes and inner controls, while one on the header would move only the header.
- **DontSpillIt HUD:** use `Theme` (adapter over the shared tokens) for text, fills, outlines and gradients. Keep dynamic states on theme values (`Theme.GREEN`, `Theme.GOLD`, `Theme.TEXT_SECONDARY`, etc.) rather than raw RGB literals; map new semantic colours through `theme.ts`/`Theme`. Panels such as the opt-in bar, round capsules, vote frame, results and winner screen are charcoal structures with accent-coloured controls/content. Vote card thumbnails use `Theme.CARD`/`Theme.TROUGH` with only the map's `Accent` as a thin strip, never the old pastel thumbnail backgrounds; the soup meter shell is charcoal with the semantic soup fill as its colour accent. Map-voting available cards are their own press targets: raised with `applyElevation`, a visible `Theme.AddGloss` top strip and `attachPressFeedback`; their title row, READY tag, READY-only accent underline and vote total are matte text/readouts, and unavailable cards stay flat. The timer capsule, map title cap, opt-in status pill, local leaderboard row and balance badges are matte charcoal with coloured text/border rather than filled button-like pills. `Theme.AddGloss` honours its tuning hints for real pressable controls only; never call it on static labels, headings, status badges or the soup fill. HUD action-dock and hand buttons carry the same glossy pressable cue. The hidden legacy main menu, if ever restored, must be restyled to this same vocabulary.
- **Locker:** dark charcoal shell/sidebar/grid/preview; gold marks the active category and selected slot, green marks equipped/equip actions, and item art supplies the local colour. No pink/purple outer frame or plum surface gradients. The COSMETICS header is a matte charcoal title, not a red glossy pill; the close button, category tabs, item tiles and equip action are the pressable glossy controls with `attachPressFeedback`.
- **HUD action dock and soup-hand panel:** the right-side action dock holds only the Slap and Steady controls after the pickup/throw/drop removal; the bottom-right `HandsPanel` is the soup-hand selector (`SetSoupHand`), not a free-hand item HUD, and has no item-status bar. Slap keeps a local placeholder sound/VFX cue on the client with no local hit prediction.
- **World-space splash/VFX SurfaceGuis** (for example lobby water rings) are effects, not menu surfaces; they may keep their effect palette.

### 10.5 Old code and review checklist

- `uiThemeBuilder.ts` still exposes legacy names such as `DARK_WARM_TOP`, `DARK_SLATE_TOP`, `YELLOW_TOP`, `RED_TOP`, `GREEN_TOP`, `PURPLE_TOP`, `CREAM_RIM` for existing call sites; they are now compatibility aliases derived from the chunky theme. Do not treat them as permission to add warm purple/brown surfaces.
- Before finishing any UI change, search touched controllers for raw `Color3.fromRGB` surface colours and replace them with shared tokens unless they are semantic/art colours (rare item art, trail colours, VFX). Check that outlines use `colors.outline`, interactive faces use `applyChunkyChrome`/`buildChunkyButton`, shadows use `applyElevation`, and every text colour has contrast against its current face.
- Layout rules from sections 0-9 still apply unchanged: flow with `UIListLayout`/`UIGridLayout`, `AutomaticSize`, `UDim2.fromScale`, bounded scrollers, uniform panel scale, touch/gamepad reachability and cleanup on `Destroying`.

---

If this guide and an old component disagree on structure, follow this guide and update the component if it is directly related to your change.
