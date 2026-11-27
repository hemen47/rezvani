# Rezvani — Interactive Factory Floorplan Editor

A browser-based floorplan editor for **Rezvani Precision Works**, built as the frontend of a Manufacturing Operations Management System (MOMS). Planners can lay out production zones and equipment on each floor of a facility, see live machine status at a glance, and every change is saved to PostgreSQL automatically.

| Layer    | Technology                                                       |
| -------- | ---------------------------------------------------------------- |
| Backend  | Laravel 13, PHP 8.5, PostgreSQL                                  |
| Bridge   | Inertia.js v3 (server-driven routing, no separate REST API)      |
| Frontend | React 19, TypeScript, Tailwind CSS 4, shadcn/Radix UI            |
| Canvas   | Konva 10 + react-konva                                           |
| Routing  | Laravel Wayfinder (type-safe route helpers generated for TS)     |
| Quality  | Pest, PHPStan, Pint, `tsc`, oxlint (via `vp check`)              |

---

## 1. Running the project

### Prerequisites

- PHP **8.4.1+** with the `pdo_pgsql` extension
- Composer 2
- Node.js 20+ and npm
- PostgreSQL 14+ (developed against 18)

### First-time setup

```bash
composer install
npm install

cp .env.example .env          # already points at PostgreSQL
php artisan key:generate
```

Create the database and check the connection settings in `.env`:

```dotenv
DB_CONNECTION=pgsql
DB_HOST=127.0.0.1
DB_PORT=5432
DB_DATABASE=rezvani
DB_USERNAME=postgres
DB_PASSWORD=
```

```bash
createdb -U postgres rezvani
php artisan migrate --seed     # creates tables and the demo factory
```

### Start it

```bash
composer run dev               # Laravel server + queue + Vite with hot reload
```

Or run the pieces separately:

```bash
npm run build                  # production assets
php artisan serve              # http://127.0.0.1:8000
```

Open **http://127.0.0.1:8000**. The root URL redirects to the first floor.

### Reset the demo data

```bash
php artisan db:seed --class=RezvaniFactorySeeder
```

The seeder replaces the facility's floors, so it can be re-run at any time to get back to a clean demo.

### Checks

```bash
php artisan test --compact     # Pest feature tests (editor page + sync API)
vendor/bin/phpstan analyse     # static analysis
vendor/bin/pint                # PHP formatting
npm run types:check            # TypeScript
npm run check                  # lint + format (oxlint, warnings are errors)
```

> **Windows note:** the Wayfinder Vite plugin calls `php` from `PATH` during builds. If an older PHP (for example Herd Lite 8.4.0) comes first on `PATH`, Composer's platform check fails. Put PHP 8.4.1+ first on `PATH` before running `npm run build` or `npm run dev`.

---

## 2. Using the editor

### Layout

```
┌──────────────────────────── Toolbar ────────────────────────────┐
│ Tools · Machine type · Undo/Redo · Duplicate/Delete · Grid/Snap │
│ Zoom menu · Save indicator · Theme · Shortcuts                  │
├────────────┬─────────────────────────────────────┬──────────────┤
│ Sidebar    │                                     │ Inspector    │
│ • Facility │            Konva canvas             │ • Floor      │
│ • Floors   │                                     │ • Zone       │
│ • Layers   │                          ┌───────┐  │ • Machine    │
│ • Explorer │                          │minimap│  │ • Multi-     │
│            │                          └───────┘  │   selection  │
├────────────┴─────────────────────────────────────┴──────────────┤
│ Status bar: cursor (m) · zoom · tool · selection · save state   │
└─────────────────────────────────────────────────────────────────┘
```

### Demo walkthrough (about 3 minutes)

1. **Navigate.** Scroll to zoom toward the cursor. Drag with Space held (or the middle mouse button, or the Hand tool) to pan. Press `Shift+1` to fit the floor. Click or drag the minimap to jump around.
2. **Level of detail.** Zoom out: machines become simple status-coloured blocks. Zoom in: codes appear first, then names, LEDs and conveyor rollers.
3. **Select and move.** Click a machine and drag it; it snaps to the 1 m grid. Shift-click or drag a marquee on empty floor to select several objects, then drag them together.
4. **Edit properties.** In the inspector, change a machine's status (running, idle, maintenance, offline). The andon colour updates on the canvas and in the explorer.
5. **Zones.** Press `R` and drag to draw a rectangle zone. Press `P` and click points to draw a polygon; close it on the first point, with Enter, or with a double-click. Shift constrains edges to 45°.
6. **Vertex editing.** Select a polygon zone. Drag a vertex, drag a midpoint to insert a new vertex, and double-click a vertex (or select it and press Delete) to remove it. A rectangle zone can be converted to a polygon from the inspector.
7. **Undo and persistence.** Press `Ctrl+Z` and `Ctrl+Shift+Z`. Watch the save indicator go from *Unsaved* to *Saving* to *Saved*. Refresh the page and everything is still there.
8. **Floors.** Switch to the mezzanine in the sidebar, or add a new floor and see the empty state.
9. **Resilience.** Stop `php artisan serve` and keep editing. A toast says changes are kept locally and retried. Restart the server and the queued edits are saved, followed by a "Connection restored" toast.

### Keyboard shortcuts

Press `?` in the app for the full list.

| Keys                                | Action                                    |
| ----------------------------------- | ----------------------------------------- |
| `V` `H` `R` `P` `M`                 | Select, Hand, Rectangle zone, Polygon zone, Machine |
| `Space` + drag                      | Pan temporarily                           |
| `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`| Undo / Redo                               |
| `Ctrl+C` / `Ctrl+V` / `Ctrl+D`      | Copy / Paste / Duplicate                  |
| `Ctrl+A`                            | Select all                                |
| `Delete` / `Backspace`              | Delete the active vertex, otherwise the selection |
| Arrow keys (with `Shift`)           | Nudge by 10 cm (1 m)                      |
| `[` / `]`                           | Send a zone backward / forward            |
| `+` `-` `0`                         | Zoom in / out / 100 %                     |
| `Shift+1`, `Shift+2` or `F`         | Fit the floor / focus the selection       |
| `G`, `Shift+G`, `L`                 | Toggle grid, snap, labels                 |
| `Esc`                               | Cancel the drawing or clear the selection |

Touch: one finger pans or drags, and two fingers pinch to zoom.

---

## 3. Architecture

### 3.1 High-level data flow

```
 PostgreSQL ──► Laravel controller ──► Inertia page props ──► initEditor()
                                                                   │
                                                                   ▼
            ┌──────────────── editorStore (external store) ───────────────┐
            │  doc {zones, machines}   past[] / future[]   selection      │
            │  viewport   tool   layers   sync status   viewportMoving    │
            └───────┬───────────────────────┬──────────────────────┬──────┘
                    │ useSyncExternalStore  │ subscribe            │
                    ▼                       ▼                      ▼
          React UI (toolbar,       Konva canvas layers        Sync engine
          sidebar, inspector)      (memoised nodes)           diff → POST /floors/{id}/sync
```

- **Page load is server-driven.** `GET /floors/{floor}` renders the `floorplan/editor` Inertia page with the facility, its floors and the full document for that floor. There is no loading waterfall and no client-side API to fetch the initial state.
- **Editing is client-driven.** After load, the document lives in a client store. Every edit is applied immediately (optimistic), and a background sync engine persists the changes.

### 3.2 Backend

```
app/
├── Models/              Facility, Floor, Zone, Machine (+ factories)
├── ZoneType, ZoneStatus, ZoneShape, MachineType, MachineStatus   (string-backed enums)
└── Http/
    ├── Controllers/
    │   ├── FloorplanController     index → redirect to first floor; show → Inertia page
    │   ├── FloorController         store (new floor), update (name/size, JSON)
    │   └── FloorSyncController     batch upsert/delete for one floor
    └── Requests/
        ├── SyncFloorRequest        full validation of a change set
        ├── StoreFloorRequest, UpdateFloorRequest
```

**Schema**

| Table        | Key columns                                                                 |
| ------------ | --------------------------------------------------------------------------- |
| `facilities` | name, code (unique), location                                               |
| `floors`     | facility_id (cascade), name, level (unique per facility), width, height     |
| `zones`      | **uuid** pk, floor_id, name, type, status, shape, color, x, y, `points` (jsonb), sort_order, locked, notes |
| `machines`   | **uuid** pk, floor_id, name, code, type, status, x, y, width, height, rotation |

The model is called `Facility` rather than `Factory` so it doesn't collide with Eloquent model factories.

**Routes**

| Method | URI                              | Purpose                    |
| ------ | -------------------------------- | -------------------------- |
| GET    | `/`                              | Redirect to the first floor |
| GET    | `/floors/{floor}`                | Editor page                |
| PATCH  | `/floors/{floor}`                | Rename or resize a floor   |
| POST   | `/floors/{floor}/sync`           | Persist a change set       |
| POST   | `/facilities/{facility}/floors`  | Add a floor                |

**One sync endpoint instead of CRUD per entity.** The client sends:

```json
{
  "zones":    { "upsert": [Zone, ...],    "delete": ["uuid", ...] },
  "machines": { "upsert": [Machine, ...], "delete": ["uuid", ...] }
}
```

`FloorSyncController` applies it inside a single transaction: deletes are scoped to the floor, then `upsert()` runs for zones and for machines. This design gives us:

- **Client-generated UUIDs.** New objects have their final IDs before the server has seen them. There is no temporary-ID remapping, and requests are **idempotent**, so a retried request is harmless.
- **Atomicity.** A multi-object operation (paste, delete selection, undo of a large change) is all-or-nothing.
- **Undo/redo comes for free.** Any document state, including one reached through history, can be persisted as a diff.
- **Safety.** `SyncFloorRequest` validates enums, hex colours, UUIDs and polygon point arrays (even length, at least 3 points). It also rejects upsert IDs that already belong to **another floor**, so a client can't take over or move foreign objects. Deletes for unknown IDs are ignored.

Authentication is intentionally out of scope for this demo.

### 3.3 Frontend structure

```
resources/js/
├── pages/floorplan/editor.tsx            page shell, NoFloorsState, keyed by floor id
├── types/floorplan.ts                    domain types
├── lib/floorplan/
│   ├── constants.ts    units, grid, zone/machine catalogues, status colours, canvas themes
│   ├── geometry.ts     snapping, polygon maths, bounds (WeakMap cache), hit tests, camera maths
│   ├── store.ts        editor store, history, commands (add/move/delete/copy/paste/…)
│   ├── sync.ts         persistence engine
│   ├── viewport.ts     camera: zoom-to-point, animated fit/focus, movement flag
│   └── api.ts          fetch wrapper with XSRF + typed ApiError
└── components/floorplan/
    ├── editor-toolbar.tsx, editor-sidebar.tsx, editor-inspector.tsx
    ├── editor-overlays.tsx   status bar, hover card, minimap, empty state, shortcuts dialog
    ├── editor-controls.tsx   small shared inputs (NumberField, Kbd, ToolButton…)
    ├── use-editor-shortcuts.ts
    └── canvas/
        ├── floorplan-canvas.tsx     Stage, pointer/touch/wheel input, drawing tools
        ├── entity-layers.tsx        culling + level of detail
        ├── zone-node.tsx, machine-node.tsx   memoised shapes
        ├── entity-interactions.ts   shared select/drag logic
        ├── selection-overlay.tsx    Transformer + polygon vertex handles
        └── floor-background.tsx     slab, columns, walls, adaptive grid
```

### 3.4 State management — the editor store

The store is a small **external store** read through `useSyncExternalStore` with selectors (`useEditor(selector)`), instead of React context or a library.

- Components subscribe to **slices**, so dragging a machine re-renders only that machine's node, not the inspector or sidebar.
- Imperative code (pointer handlers, the sync engine, keyboard shortcuts) can call `editorStore.get()` and `editorStore.set()` without hooks or stale closures.
- The document is **immutable**: `{ zones: Record<id, Zone>, machines: Record<id, Machine> }`. An unchanged entity keeps the same object reference, which drives both `React.memo` and change detection in the sync engine.

**Undo/redo** keeps snapshots of the document in `past[]` and `future[]` (capped at 200). Snapshots are cheap because structural sharing means only changed entities are new objects.

- `commit(recipe, { coalesceKey })` records one step. Edits with the same key within 1.2 s are merged, so typing a name or holding an arrow key is a single undo step.
- **Gestures** (`beginGesture` → `updateGesture` → `endGesture`) let a drag, resize or vertex move update the document live while recording exactly **one** history entry when it ends.

### 3.5 Persistence — the sync engine (`sync.ts`)

```
edit ─► store.doc changes ─► status "pending" ─► debounce 600 ms (1.2 s while dragging)
                                                        │
              diff(confirmed, current) by reference  ◄──┘
                                                        │
                                POST /floors/{id}/sync ─┤
           ┌────────────────────────────────────────────┼─────────────────────────────┐
           ▼ 2xx                                        ▼ network / 5xx / 419          ▼ 422
  confirmed = snapshot                 keep local edits, toast,              roll back to `confirmed`
  (re-send if edited meanwhile)        retry with backoff 1 s → 30 s         as an undoable step, toast
```

- `confirmed` is the last document the server acknowledged. The diff is pure reference comparison, which is O(n) and has no deep equality.
- Only one request is in flight at a time. Edits made during a request are sent in the next batch.
- **Floor-switch safety:** the store is shared between floors, so every send checks that the store still holds this session's floor. Responses that arrive after a switch are ignored. Navigating away first `flush()`es, and it is blocked if unsaved changes remain. A `beforeunload` guard protects full page exits.
- Floor metadata (name, size) uses a separate optimistic `PATCH` with rollback on failure.

### 3.6 Canvas rendering and performance

Konva draws on four layers:

| Layer      | Contents                                        | Listens for events? |
| ---------- | ----------------------------------------------- | ------------------- |
| Background | slab, columns, walls, adaptive grid             | no                  |
| Zones      | zone polygons, hatch patterns, labels           | when idle           |
| Machines   | machine cards                                   | when idle           |
| Overlay    | transformer, vertex handles, drafts, marquee    | yes                 |

Techniques that keep it smooth with thousands of objects:

1. **Camera via stage transform.** Pan and zoom change only the stage's position and scale; entity nodes don't re-render.
2. **Quantised viewport culling.** Only objects inside a padded cull rectangle are mounted. The rectangle is keyed to half-octave zoom bands and half-screen tiles, so React reconciles only when the camera crosses a tile, not on every wheel tick.
3. **Level of detail.** Below 0.45× zoom, a machine is one filled rectangle. Up to 1.6× it shows a card with its code. Above that it adds the name, LED and details. Zone details hide when the text would be too small to read.
4. **Hit-graph suspension.** While the camera is moving (`viewportMoving`, 160 ms settle time), entity layers stop listening, so Konva doesn't rebuild hit canvases on every frame.
5. **Memoisation and caching.** `ZoneNode` and `MachineNode` are `React.memo` components. Bounds are cached in `WeakMap`s keyed by the immutable entity. Hatch patterns are rendered once per colour pair. `perfectDrawEnabled` is off.
6. **Imperative drags.** Multi-object drags move Konva nodes directly and write to the store once, when the drag ends.

In a stress test with 3,000 machines on a deliberately slow VM, a zoom step went from about 200 ms to a median of about 71 ms, and drawing the overview machine layer went from 72 ms to 12 ms.

### 3.7 Coordinates and geometry

- **1 world unit = 10 cm.** The grid is 1 m (10 units), with a heavier line every 5 m. The inspector shows metres.
- Zones store an origin (`x`, `y`) plus **relative** `points`, so moving a zone changes two numbers instead of every vertex. `normalizeZoneGeometry` keeps the origin at the top-left of the bounds after edits.
- Rectangle zones are polygons with 4 points and `shape: "rect"`, which allows Transformer resizing. They can be converted to free polygons.
- Zoom is exponential and anchored at the pointer: `zoomAround()` keeps the world point under the cursor fixed.

### 3.8 UX details

- Zone status is shown by stroke and fill style: solid for operational, hatched for restricted, amber hatch for maintenance, dashed grey for inactive. Machine status uses andon colours on a stripe and LED.
- The object explorer nests machines under the zone that contains them. It has an "Outside zones" group, search, scroll-into-view, and double-click to focus.
- The app has loading (navigation overlay), empty (no floors / empty floor) and error (sync toasts and status) states.
- It has light and dark canvas themes, and grid, snap and layer preferences are saved in `localStorage`.
- `prefers-reduced-motion` turns off camera animations.

---

## 4. Testing

`tests/Feature/FloorplanEditorTest.php` and `tests/Feature/FloorSyncTest.php` (19 tests) cover:

- The root redirect and the no-floors empty state
- Inertia page props
- Floor creation (next level) and floor update with validation
- Sync: creating objects with client IDs, updates, idempotent replays, floor-scoped deletes
- Rejecting upserts of another floor's IDs
- Invalid geometry and enum values, with no partial writes inside the transaction

Both files use `RefreshDatabase` explicitly, because it is commented out globally in `tests/Pest.php`.

---

## 5. Trade-offs and next steps

| Decision | Why | What I'd do next |
| -------- | --- | ---------------- |
| Snapshot history | Simple and correct with structural sharing | Command/patch history if documents get very large |
| Last-write-wins sync | Fine for a single editor | Version numbers or CRDTs plus broadcasting (Laravel Reverb) for multi-user editing |
| No auth | Out of scope for the demo | Laravel Fortify and per-facility policies |
| Machine status edited by hand | Demonstrates the UI | Live status from PLC/MES telemetry over WebSockets |
| No rotation for rectangle zones | Keeps them axis-aligned and easy to resize | Convert to a polygon (already supported) |

Touch input (pan, pinch, drag) is implemented but has only been tested with emulated touch, not on a physical tablet.
