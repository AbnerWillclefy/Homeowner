# Bedrock, the shared design system

Related: [ADR 0022](../adr/0022-a-shared-bedrock-design-system-amends-0007-and-0009-for-adopting-apps.md), [ADR 0007](../adr/0007-tailwind-and-radix-for-an-accessible-calm-ui.md), [ADR 0009](../adr/0009-navigate-with-a-bottom-tab-router-and-amend-the-look.md). Spec: [`docs/design/bedrock/`](../design/bedrock/README.md). Adoption guide: [`bedrock/README.md`](../../bedrock/README.md).

Bedrock is built: a package of tokens, React components and a few shared browser helpers in `bedrock/`, with a showcase app to see them. [Revenue](revenue.md) and the [PWA](web.md) are built on it. `admin/` keeps its own tokens and is not on Bedrock (planned: its migration epic). Bedrock is a library, not a deployed container: it ships inside each app's build, and its showcase is built only in CI.

## The package

- **Source, not a build.** `@homeowner/bedrock` is TypeScript and CSS, private and never published; each app's own Vite build compiles it.
- **One npm workspace.** The root `package.json` lists `bedrock`, `revenue` and `web`, and the root lockfile is theirs. `admin/` keeps its own lockfile and CI, so a Bedrock dependency bump cannot break its install.
- **React comes from the app.** React, Radix, vaul and Recharts are peer dependencies, so there is one copy of each.
- **An app ships only what it imports.** Every export is named and the package declares no side effects but CSS, so an app without charts does not carry Recharts.

## Public interface

Four exports in `bedrock/package.json`: three layers of components and the tokens. The layers form a strict tree: Core imports neither Finance nor Home, and those two import only Core, never each other. `src/layers.test.ts` fails when a file breaks this.

```mermaid
flowchart BT
    CORE["Core<br/>@homeowner/bedrock<br/>src/components, src/lib"]
    FIN["Finance<br/>@homeowner/bedrock/finance<br/>src/finance"]
    HOME["Home<br/>@homeowner/bedrock/home<br/>src/home"]
    FIN --> CORE
    HOME --> CORE
```

| Export | What it holds |
|---|---|
| `@homeowner/bedrock` (Core, `src/index.ts`) | The components every app can use, such as `Button`, `List`, `Sheet` and `EntryLayout`, and shared browser helpers (VAPID keys, platform detection) |
| `@homeowner/bedrock/finance` (`src/finance/index.ts`) | What only a money app needs, such as `Amount`, `MoneyInput` and the charts |
| `@homeowner/bedrock/home` (`src/home/index.ts`) | What only the Homeowner PWA needs, such as `TaskCard`, `Effort` and the tier components |
| `@homeowner/bedrock/tokens.css` | The tokens, the Tailwind theme and the type utilities |

Each `index.ts` is the list of what is exported; the props are documented on their types, and the showcase shows every component.

The components are presentational. They take every string and fact as a prop, never read a locale or an API, and never know the router: a navigation item is a real link whose plain click goes to the app's `onNavigate`.

**The `data-slot` contract** ([ADR 0030](../adr/0030-measure-design-pairs-by-element-box-matched-through-bedrocks-data-slot.md)). The components the design check measures put a `data-slot` name on their root element. The check finds an app's elements only through these names (`ROLES` in `.github/scripts/artboards.mjs`; see [Revenue](revenue.md#design-check) and [web](web.md#design-check)), never by class, so they are public markup: **renaming or removing one is a breaking change**. `src/components/data-slot.test.tsx` holds the list.

## Token flow

```mermaid
flowchart LR
    SPEC["docs/design/bedrock/tokens.css<br/>(the spec, source of truth)"]
    subgraph TOK["bedrock/src/tokens.css"]
      direction TB
      RAW["raw blocks, copied from the spec:<br/>:root, [data-theme=dark] (dark)<br/>[data-theme=light] (light)<br/>:root primitives"]
      TW["@theme inline: colours, spacing<br/>@theme static: radius, ease, font-sans<br/>@theme: breakpoints<br/>@utility: type scale, touch-target"]
      RAW --> TW
    end
    SW{{"data-theme on html,<br/>set by the app"}}
    UTIL["Tailwind utilities<br/>bg-surface, text-text, page-title..."]
    COMP["Components, src/components, src/finance and src/home"]
    SHOW["Showcase, bedrock/showcase"]
    APP["Revenue and web (admin planned)"]
    SPEC -->|"copied by hand,<br/>checked by tokens.test.ts"| RAW
    SW -->|"picks the dark or light block"| RAW
    TW --> UTIL --> COMP
    COMP --> SHOW
    COMP --> APP
```

- **Two tiers of colour.** Primitives (`--green-73`) hold raw values; semantic tokens (`--surface`) point to one primitive per theme. Only semantic colours become Tailwind utilities, and a utility reads its variable at run time, so it follows the theme.
- **The app owns the theme.** Dark is the default and light sits under `[data-theme="light"]`. Bedrock has no `prefers-color-scheme` query: the app sets `data-theme`.
- **The copy is checked.** `src/tokens.test.ts` fails when `src/tokens.css` differs from the spec, and checks every text and control pair against its WCAG contrast ratio in both themes. Two sets do not come from the spec's `tokens.css`: the Chore colours (from its `tokens.json`, until the canvas writes them there) and the tier colours (from `docs/design/homeowner/tier.css`).
- **One set of names per app.** An app that adopts Bedrock loads its Tailwind names and no colour tokens of its own. `admin/src/tokens.css` defines some of the same names, so admin must not load Bedrock's until its migration.

## The entry layout

`EntryLayout` is the page of every signed-out screen of the PWA and Revenue, and of Revenue's no-access screen: a coloured hero block with the app's own illustration, and a panel with the title, the form and the links. It takes no app strings or colours. An app may override its accent with three `entry-accent` tokens; neither does today. When a step changes, focus moves to the new heading, because a new step is a new screen to a screen reader. The props are documented in `src/components/entry-layout.tsx`.

## The showcase

`bedrock/showcase/` is a small Vite app, the package's only build. It renders one section per component, with a theme and a language switch, and is not deployed. The tests run axe over the whole showcase in both themes and languages, then with each overlay opened in turn, in dark and English, on a wide and a narrow screen. Its stylesheet is the CSS an adopting app adds.

## CI

`bedrock-check` runs the typecheck, lint, tests and showcase build. `ui-screenshots` shoots the changed showcase sections when a pull request changes only Bedrock; a change that comes with an app's shows in that app's screens ([development](../development.md#the-ui-screenshots-check)). A change here also runs Revenue's and the PWA's checks and deploys, because both compile it.
