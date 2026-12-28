# Web component library

The web app keeps its reusable UI in `apps/web/components/`. The components use
plain React and type-safe props, and take colours from the CSS variables in
`apps/web/app/globals.css`. You can import them into any page under
`apps/web/app/` with the `@/components/...` path alias.

Most components are client components (`"use client"`). They run in the browser
in the static export and never call the network except where noted.

## Layout and chrome

### `SiteFrame`

Wraps a page with the skip link, header, main landmark and footer. On `/widget`
it omits the header and footer so the page can be embedded in an iframe.

```tsx
import { SiteFrame } from "@/components/SiteFrame";

export default function Page() {
  return (
    <SiteFrame>
      <h1>Asset coverage</h1>
    </SiteFrame>
  );
}
```

### `Header`, `Footer`, `IndexerStatusIndicator`

`SiteChrome.tsx` exports the site header, the footer and the indexer health
badge. `SiteFrame` renders the header and footer for you. Use
`IndexerStatusIndicator` in a page that shows its own status row:

```tsx
import { IndexerStatusIndicator } from "@/components/SiteChrome";

<IndexerStatusIndicator status={{ state: "ok" }} />;
```

`status` is optional. When it is omitted the component reads
`GET /healthz` from the configured indexer. The states are `ok`, `lagging` and
`unreachable`.

### `ThemeProvider` and `ThemeToggle`

`ThemeProvider` stores the light, dark or system theme in `localStorage`,
follows `prefers-color-scheme`, and applies it to the document. Wrap the app in
it once in `app/layout.tsx`. `ThemeToggle` is a three-way control that uses
`useTheme()`:

```tsx
import { ThemeProvider, useTheme } from "@/components/ThemeProvider";
import { ThemeToggle } from "@/components/ThemeToggle";

<ThemeProvider>
  <ThemeToggle />
</ThemeProvider>;

const { theme, resolvedTheme, setTheme } = useTheme();
```

`theme` is `"light" | "dark" | "system"`. `resolvedTheme` is the theme that is
actually shown.

### `Breadcrumb`

Shows the path to the current page. The last crumb is plain text with
`aria-current="page"`. On narrow screens the middle crumbs collapse behind an
ellipsis.

```tsx
import { Breadcrumb } from "@/components/Breadcrumb";

<Breadcrumb
  items={[
    { label: "Assets", href: "/" },
    { label: "PUSD" },
  ]}
/>;
```

`Crumb` is `{ label: string; href?: string }`.

### `PlimsollMark`

The Plimsoll ring-and-load-line SVG mark. It takes an optional `size` in pixels
(default `28`) and is hidden from screen readers.

```tsx
import { PlimsollMark } from "@/components/ui";

<PlimsollMark size={20} />;
```

### `Stat`, `Skeleton`, `nowSecs`

- `Stat` shows a labelled figure: `{ label, value, sub? }`.
- `Skeleton` is an `aria-hidden` loading block: `{ height?: number; width?: string }`.
- `nowSecs()` returns the current Unix time in seconds.

```tsx
import { Skeleton, Stat, nowSecs } from "@/components/ui";

<Stat label="Supply" value="1,000,000" sub={`Read at ${nowSecs()}`} />;
<Skeleton height={24} width="60%" />;
```

## Coverage and report display

### `StatusPill` and `CoverageLegend`

`StatusPill` renders one coverage status as a `<details>` pill with a short
plain-language explanation. The status is one of `covered`, `under`, `stale` or
`unknown`. `CoverageLegend` renders the full legend card.

```tsx
import { CoverageLegend, StatusPill } from "@/components/ui";
import type { CoverageStatus } from "@plimsoll/sdk";

const status: CoverageStatus = "covered";

<StatusPill status={status} />;
<CoverageLegend />;
```

`statusExplanation(status)` and `ratioText(bps)` return the same text without
rendering.

### `TierPill` and `TierLegend`

`TierPill` labels a report tier: `Tier.Transcribed` (1), `Tier.IssuerSigned` (2)
or `Tier.AuditorSigned` (3). The `aria-label` and tooltip explain the tier.
`TierLegend` renders the legend card, strongest tier first.

```tsx
import { TierPill, TierLegend } from "@/components/ui";
import { Tier } from "@plimsoll/sdk";

<TierPill tier={Tier.IssuerSigned} />;
<TierLegend />;
```

`tierExplanation(tier)` returns the explanation as a string.

### `Gauge`

Shows reserves as a share of circulating supply. The bar has a load line at
100% and a scale that tops out at 125%. It uses `role="meter"` with values in
percent.

```tsx
import { Gauge, statusOf } from "@/components/ui";

const status = statusOf(coverage?.bps, coverage?.reportAsOf, coverage?.supplyPostedAt, nowSecs());
<Gauge bps={coverage?.bps} status={status} />;
```

Pass `bps` as the number from the SDK (`undefined` when there is no reading).
`statusOf` applies the same age and threshold rules as the contracts.

### `AssetCard`

Shows one asset in the asset list: code, issuer, ratio, gauge, supply, age,
tier and status pill. It links to `/asset/?sac=<sac>`. Pass an `asset` from
`lib/data.ts` and `now` in Unix seconds. To make the list selectable, pass a
`selection` object:

```tsx
import { AssetCard } from "@/components/AssetCard";

<AssetCard
  asset={asset}
  now={nowSecs()}
  selection={{ checked: selected.has(asset.sac), disabled: false, onToggle: () => toggle(asset.sac) }}
/>;
```

`AssetSelection` is `{ checked: boolean; disabled: boolean; onToggle: () => void }`.
The card is keyboard accessible and the selection box has its own label.

### `Badge`

A compact shareable card that links to the asset page. `BadgeCard` and the
default export are aliases.

```tsx
import { Badge } from "@/components/Badge";

<Badge
  sac="CCHPT4TEJDPZQDSUVW3NP6A35ROGV4WEFZKT45SKWYCFZSUB7R5HIM7S"
  code="PUSD"
  ratio="102.00%"
  tier="Issuer-signed"
  age="2h ago"
/>;
```

Props: `sac`, `code`, `ratio`, `tier` and `age`, all strings.

### `HashVerificationStatus`

Shows the state of a document hash check with an icon, label and tooltip. The
state is a discriminated union:

```ts
type HashVerificationState =
  | { kind: "pending"; checking?: boolean }
  | { kind: "verified" }
  | { kind: "failed"; reason?: "mismatch" | "fetch"; message?: string };
```

```tsx
import { HashVerificationStatus } from "@/components/HashVerificationStatus";

<HashVerificationStatus state={{ kind: "verified" }} />;
```

`hashVerificationCopy(state)` returns the `label`, `ariaLabel` and `tooltip`
strings without rendering.

### `HistoryChart`

A responsive SVG line chart of coverage in basis points over time. It returns
`null` when there are no points.

```tsx
import { HistoryChart } from "@/components/HistoryChart";

<HistoryChart points={[{ t: 1791158400, bps: 10200 }, { t: 1791244800, bps: 10150 }]} />;
```

`HistoryPoint` is `{ t: number; bps: number }`, with `t` in Unix seconds.

### `charts/ChartBar` and `charts/ChartPie`

Canvas charts for reporter analytics. Both draw on the client in `useEffect`,
resize to the parent width, and expose `role="img"` labels.

```tsx
import { ChartBar, ChartPie } from "@/components/charts";

<ChartBar data={[{ label: "Mon", value: 4 }, { label: "Tue", value: 6 }]} height={240} />;

<ChartPie
  data={[
    { label: "Issuer", value: 12, color: "#1d4e73" },
    { label: "Auditor", value: 3, color: "#8a5a2b" },
  ]}
/>;
```

`ChartBar` takes `BarDataPoint[]` (`{ label, value }`). `ChartPie` takes items
with `label`, `value` and `color`, and shows percentages and a legend.

## Actions and dialogs

### `CopyButton` and clipboard helpers

`CopyButton` copies a value with the Clipboard API, falls back to a hidden
textarea, announces the result to screen readers and shows a short tooltip.

```tsx
import { CopyButton } from "@/components/ui";

<CopyButton value={sac} label="asset address" variant="icon" />;
```

Props: `value`, `label`, `disabled?` and `variant?: "text" | "icon"`. The
helpers `copyToClipboard(value)` and `copyAnnouncement(copied)` are exported for
custom controls.

### `RefreshControls`

A labelled auto-refresh interval select plus a manual refresh button.

```tsx
import { RefreshControls } from "@/components/RefreshControls";
import type { RefreshInterval } from "@/lib/refresh-interval";

<RefreshControls
  interval={interval}
  onChange={setInterval}
  onRefresh={() => void load()}
/>;
```

`interval` is a value from `REFRESH_OPTIONS` in `lib/refresh-interval.ts`.

### `LiveUpdates`

Opens the indexer coverage-event stream for one asset and calls `onRefresh`
when a supply or report event arrives. It debounces bursts and shows a banner
only after a stream that was live drops.

```tsx
import { LiveUpdates } from "@/components/LiveUpdates";

<LiveUpdates sac={sac} onRefresh={refresh} />;
```

### `SearchPalette`

The `Ctrl+K` / `Cmd+K` search overlay and its header trigger. It searches
static pages, documentation links, and assets and reporters from the indexer.
It needs no props and reads configuration from `lib/config.ts`.

```tsx
import { SearchPalette } from "@/components/SearchPalette";

<SearchPalette />;
```

### `ShortcutDialog`

A modal dialog that lists the global keyboard shortcuts. The parent owns the
dialog ref and open state:

```tsx
import { useRef } from "react";
import { ShortcutDialog } from "@/components/ShortcutDialog";

const ref = useRef<HTMLDialogElement | null>(null);

<ShortcutDialog
  dialogRef={ref}
  onRequestClose={() => ref.current?.close()}
  onClosed={() => setOpen(false)}
/>;
```

### `DisputeConfirmModal`

A confirmation dialog for disputing a reserve report. It renders a native
`<dialog>`, supports Escape and backdrop click to cancel, and disables cancel
while a submission is in flight. `DisputeConfirmDialog` is an alias.

```tsx
import { DisputeConfirmModal } from "@/components/DisputeConfirmModal";

<DisputeConfirmModal
  isOpen={open}
  report={{ reporter: address, reporterName: "Issuer", asOf: 1791158400, bps: 10200, tier: 2 }}
  submitting={busy}
  error={error}
  onConfirm={submitDispute}
  onCancel={() => setOpen(false)}
/>;
```

`report` is `DisputedReportDetails`: `reporter`, `reporterName?`, `asOf`,
`bps`, `tier?`, `amount?` and `sac?`.

## Styling and accessibility

- Use the CSS classes from `apps/web/app/globals.css` (`.card`, `.pill`,
  `.row`, `.spread`, `.sub`, `.mono`). They already follow the
  `--brand`, `--ink`, `--line` and status colour variables, so light and dark
  mode work without extra styles.
- Do not hard-code colours. When a component needs a colour in a chart, read
  the CSS variable or use the palette helpers.
- Dialogs render a native `<dialog>` with a label and description, keep focus
  inside while open, and return focus to the trigger when closed.
- Loading states use `Skeleton`; empty states use a short `.notice-info` block;
  errors use `.notice-bad`. Never hide the three states behind one another.
- Check new UI with `npm run test:a11y -w @plimsoll/web` and at 360px wide.
