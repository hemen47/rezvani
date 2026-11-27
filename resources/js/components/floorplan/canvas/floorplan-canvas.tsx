import Konva from 'konva';
import { useEffect, useRef, useState } from 'react';
import { Circle, Group, Layer, Line, Rect, Stage } from 'react-konva';
import {
    FloorSlab,
    FloorWalls,
    GridShape,
} from '@/components/floorplan/canvas/floor-background';
import { EntityLayers } from '@/components/floorplan/canvas/entity-layers';
import {
    PolygonVertexHandles,
    SelectionTransformer,
} from '@/components/floorplan/canvas/selection-overlay';
import { useAppearance } from '@/hooks/use-appearance';
import {
    CANVAS_THEMES,
    MACHINE_TYPES,
    MAX_SCALE,
    MIN_SCALE,
    ZONE_TYPES,
} from '@/lib/floorplan/constants';
import {
    constrainAngle,
    createId,
    normalizeRect,
    normalizeZoneGeometry,
    rectPoints,
    roundTo,
    snapPoint,
    zoomAround,
} from '@/lib/floorplan/geometry';
import {
    addMachine,
    addZone,
    editorStore,
    nextMachineCode,
    nextZoneName,
    nextZoneSortOrder,
    selectInRect,
    setSelection,
    useEditor,
} from '@/lib/floorplan/store';
import { fitToFloor, setViewport } from '@/lib/floorplan/viewport';
import type { Bounds, Point } from '@/types/floorplan';

Konva.hitOnDragEnabled = true;

const CLOSE_POLYGON_DISTANCE_PX = 10;
const MIN_ZONE_SIZE = 10;

type Interaction =
    | {
          kind: 'pan';
          startClient: Point;
          startViewport: { x: number; y: number };
      }
    | { kind: 'marquee'; start: Point; additive: boolean }
    | { kind: 'rect'; start: Point };

/** Create a polygon zone from absolute draft points (world units). */
function commitPolygon(points: Point[]) {
    if (points.length < 3) {
        return;
    }

    const flat = points.flatMap((point) => [point.x, point.y]);
    const geometry = normalizeZoneGeometry(0, 0, flat);

    addZone({
        id: createId(),
        name: nextZoneName(),
        type: 'production',
        status: 'operational',
        shape: 'polygon',
        color: ZONE_TYPES.production.color,
        ...geometry,
        sort_order: nextZoneSortOrder(),
        locked: false,
        notes: null,
    });
}

export function FloorplanCanvas() {
    const containerRef = useRef<HTMLDivElement>(null);
    const stageRef = useRef<Konva.Stage>(null);
    const interactionRef = useRef<Interaction | null>(null);
    const pinchRef = useRef<{ distance: number; center: Point } | null>(null);
    const pointerFrame = useRef<number | null>(null);

    const { resolvedAppearance } = useAppearance();
    const theme = CANVAS_THEMES[resolvedAppearance];

    const floor = useEditor((s) => s.floor);
    const viewport = useEditor((s) => s.viewport);
    const stageSize = useEditor((s) => s.stageSize);
    const tool = useEditor((s) => s.tool);
    const layers = useEditor((s) => s.layers);
    const hoverId = useEditor((s) => s.hoverId);

    const [spaceHeld, setSpaceHeld] = useState(false);
    const [isPanning, setIsPanning] = useState(false);
    const [draftRect, setDraftRect] = useState<Bounds | null>(null);
    const [marquee, setMarquee] = useState<Bounds | null>(null);
    const [polygonDraft, setPolygonDraft] = useState<Point[]>([]);
    const [cursorWorld, setCursorWorld] = useState<Point | null>(null);
    const polygonDraftRef = useRef<Point[]>([]);

    useEffect(() => {
        polygonDraftRef.current = polygonDraft;
    }, [polygonDraft]);

    const panMode = tool === 'pan' || spaceHeld;
    const entitiesInteractive = tool === 'select' && !panMode;

    /* ---------- Stage sizing ---------- */

    useEffect(() => {
        const container = containerRef.current;

        if (!container) {
            return;
        }

        let fitted = false;
        const observer = new ResizeObserver(([entry]) => {
            const width = Math.floor(entry.contentRect.width);
            const height = Math.floor(entry.contentRect.height);
            editorStore.set({ stageSize: { width, height } });

            if (!fitted && width > 0 && height > 0) {
                fitted = true;
                fitToFloor(false);
            }
        });
        observer.observe(container);

        return () => observer.disconnect();
    }, []);

    /* ---------- Space-to-pan & polygon keyboard handling ---------- */

    useEffect(() => {
        const isTyping = (event: KeyboardEvent) => {
            const target = event.target as HTMLElement | null;

            return (
                target?.isContentEditable ||
                ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName ?? '')
            );
        };

        const handleKeyDown = (event: KeyboardEvent) => {
            if (isTyping(event)) {
                return;
            }

            if (event.code === 'Space' && !event.repeat) {
                event.preventDefault();
                setSpaceHeld(true);
            }
        };

        const handleKeyUp = (event: KeyboardEvent) => {
            if (event.code === 'Space') {
                setSpaceHeld(false);
            }
        };

        const handleBlur = () => setSpaceHeld(false);

        window.addEventListener('keydown', handleKeyDown);
        window.addEventListener('keyup', handleKeyUp);
        window.addEventListener('blur', handleBlur);

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('keyup', handleKeyUp);
            window.removeEventListener('blur', handleBlur);
        };
    }, []);

    useEffect(() => {
        if (tool !== 'polygon') {
            setPolygonDraft([]);

            return;
        }

        const handleKeyDown = (event: KeyboardEvent) => {
            const draft = polygonDraftRef.current;

            if (draft.length === 0) {
                return;
            }

            if (event.key === 'Escape') {
                event.stopPropagation();
                setPolygonDraft([]);
            } else if (event.key === 'Enter') {
                commitPolygon(draft);
                setPolygonDraft([]);
            } else if (event.key === 'Backspace' || event.key === 'Delete') {
                event.preventDefault();
                event.stopPropagation();
                setPolygonDraft(draft.slice(0, -1));
            }
        };

        // Capture phase so the global shortcuts (Delete, Escape) don't act on the selection while drawing.
        window.addEventListener('keydown', handleKeyDown, true);

        return () => window.removeEventListener('keydown', handleKeyDown, true);
    }, [tool]);

    /* ---------- Coordinate helpers ---------- */

    const pointerWorld = (): Point | null => {
        const stage = stageRef.current;

        return stage?.getRelativePointerPosition() ?? null;
    };

    const snapped = (point: Point, event?: MouseEvent | PointerEvent): Point =>
        editorStore.get().snap && !event?.altKey ? snapPoint(point) : point;

    const clampToFloor = (point: Point): Point => ({
        x: Math.min(Math.max(point.x, 0), floor.width),
        y: Math.min(Math.max(point.y, 0), floor.height),
    });

    const reportPointer = (point: Point | null) => {
        if (pointerFrame.current !== null) {
            cancelAnimationFrame(pointerFrame.current);
        }

        pointerFrame.current = requestAnimationFrame(() => {
            pointerFrame.current = null;
            editorStore.set({ pointer: point });
        });
    };

    /* ---------- Creation ---------- */

    const commitRect = (rect: Bounds) => {
        if (rect.width < MIN_ZONE_SIZE || rect.height < MIN_ZONE_SIZE) {
            return;
        }

        addZone({
            id: createId(),
            name: nextZoneName(),
            type: 'production',
            status: 'operational',
            shape: 'rect',
            color: ZONE_TYPES.production.color,
            x: roundTo(rect.x),
            y: roundTo(rect.y),
            points: rectPoints(roundTo(rect.width), roundTo(rect.height)),
            sort_order: nextZoneSortOrder(),
            locked: false,
            notes: null,
        });
    };

    const placeMachine = (point: Point) => {
        const { machineType } = editorStore.get();
        const meta = MACHINE_TYPES[machineType];
        // Snap the footprint's corner (not centre) so edges line up with the grid.
        const corner = snapped({
            x: point.x - meta.width / 2,
            y: point.y - meta.height / 2,
        });

        addMachine({
            id: createId(),
            name: meta.label,
            code: nextMachineCode(machineType),
            type: machineType,
            status: 'idle',
            x: roundTo(corner.x + meta.width / 2),
            y: roundTo(corner.y + meta.height / 2),
            width: meta.width,
            height: meta.height,
            rotation: 0,
        });
    };

    /* ---------- Pointer handling ---------- */

    const startWindowTracking = () => {
        const handleMove = (event: PointerEvent) => {
            const stage = stageRef.current;
            const interaction = interactionRef.current;

            if (!stage || !interaction) {
                return;
            }

            stage.setPointersPositions(event);
            const world = pointerWorld();

            if (interaction.kind === 'pan') {
                setViewport({
                    ...editorStore.get().viewport,
                    x:
                        interaction.startViewport.x +
                        event.clientX -
                        interaction.startClient.x,
                    y:
                        interaction.startViewport.y +
                        event.clientY -
                        interaction.startClient.y,
                });
            } else if (world && interaction.kind === 'marquee') {
                setMarquee(normalizeRect(interaction.start, world));
            } else if (world && interaction.kind === 'rect') {
                setDraftRect(
                    normalizeRect(
                        interaction.start,
                        clampToFloor(snapped(world, event)),
                    ),
                );
            }
        };

        const handleUp = (event: PointerEvent) => {
            window.removeEventListener('pointermove', handleMove);
            window.removeEventListener('pointerup', handleUp);
            window.removeEventListener('pointercancel', handleUp);

            const interaction = interactionRef.current;
            interactionRef.current = null;
            setIsPanning(false);

            if (!interaction || event.type === 'pointercancel') {
                setMarquee(null);
                setDraftRect(null);

                return;
            }

            const stage = stageRef.current;
            stage?.setPointersPositions(event);
            const world = pointerWorld();

            if (interaction.kind === 'marquee') {
                setMarquee(null);

                if (!world) {
                    return;
                }

                const rect = normalizeRect(interaction.start, world);
                const minimum = 3 / editorStore.get().viewport.scale;

                if (rect.width < minimum && rect.height < minimum) {
                    if (!interaction.additive) {
                        setSelection([]);
                    }
                } else {
                    selectInRect(
                        interaction.start,
                        world,
                        interaction.additive,
                    );
                }
            } else if (interaction.kind === 'rect') {
                setDraftRect(null);

                if (world) {
                    commitRect(
                        normalizeRect(
                            interaction.start,
                            clampToFloor(snapped(world, event)),
                        ),
                    );
                }
            }
        };

        window.addEventListener('pointermove', handleMove);
        window.addEventListener('pointerup', handleUp);
        window.addEventListener('pointercancel', handleUp);
    };

    const handlePointerDown = (event: Konva.KonvaEventObject<PointerEvent>) => {
        const stage = stageRef.current;
        const native = event.evt;

        if (!stage || pinchRef.current) {
            return;
        }

        const isEmpty = event.target === stage;
        const wantsPan =
            native.button === 1 ||
            panMode ||
            (native.pointerType === 'touch' && isEmpty && tool === 'select');

        if (native.button === 2) {
            return;
        }

        if (wantsPan) {
            native.preventDefault();
            interactionRef.current = {
                kind: 'pan',
                startClient: { x: native.clientX, y: native.clientY },
                startViewport: { ...editorStore.get().viewport },
            };
            setIsPanning(true);
            startWindowTracking();

            return;
        }

        const world = pointerWorld();

        if (!world || native.button !== 0) {
            return;
        }

        switch (tool) {
            case 'select':
                if (isEmpty) {
                    interactionRef.current = {
                        kind: 'marquee',
                        start: world,
                        additive:
                            native.shiftKey || native.metaKey || native.ctrlKey,
                    };
                    startWindowTracking();
                }

                break;
            case 'rect': {
                const start = clampToFloor(snapped(world, native));
                interactionRef.current = { kind: 'rect', start };
                setDraftRect({ ...start, width: 0, height: 0 });
                startWindowTracking();

                break;
            }
            case 'polygon': {
                const last = polygonDraft[polygonDraft.length - 1];
                let point = clampToFloor(snapped(world, native));

                if (last && native.shiftKey) {
                    point = constrainAngle(last, point);
                }

                const first = polygonDraft[0];
                const closeDistance =
                    CLOSE_POLYGON_DISTANCE_PX /
                    editorStore.get().viewport.scale;

                if (
                    first &&
                    polygonDraft.length >= 3 &&
                    Math.hypot(world.x - first.x, world.y - first.y) <=
                        closeDistance
                ) {
                    commitPolygon(polygonDraft);
                    setPolygonDraft([]);
                } else if (
                    !last ||
                    Math.hypot(point.x - last.x, point.y - last.y) > 0.5
                ) {
                    setPolygonDraft([...polygonDraft, point]);
                }

                break;
            }
            case 'machine':
                placeMachine(clampToFloor(world));
                break;
            default:
                break;
        }
    };

    const handlePointerMove = () => {
        const world = pointerWorld();
        reportPointer(world);

        if (tool === 'polygon') {
            setCursorWorld(world);
        }
    };

    const handleDoubleClick = () => {
        // The second press of a double-click lands on the last point and is ignored, so no duplicate exists.
        if (tool === 'polygon' && polygonDraft.length >= 3) {
            commitPolygon(polygonDraft);
            setPolygonDraft([]);
        }
    };

    const handleWheel = (event: Konva.KonvaEventObject<WheelEvent>) => {
        event.evt.preventDefault();
        const stage = stageRef.current;
        const pointer = stage?.getPointerPosition();

        if (!stage || !pointer) {
            return;
        }

        const current = editorStore.get().viewport;

        if (event.evt.shiftKey && !event.evt.ctrlKey) {
            setViewport({
                ...current,
                x: current.x - (event.evt.deltaY || event.evt.deltaX),
            });

            return;
        }

        // Exponential zoom gives consistent feel for both mouse wheels and trackpad pinches.
        const delta =
            event.evt.deltaMode === 1
                ? event.evt.deltaY * 33
                : event.evt.deltaY;
        const factor = Math.exp(-delta * (event.evt.ctrlKey ? 0.01 : 0.0015));
        const nextScale = Math.min(
            MAX_SCALE,
            Math.max(MIN_SCALE, current.scale * factor),
        );

        setViewport(zoomAround(current, pointer, nextScale));
    };

    /* ---------- Touch pinch-zoom ---------- */

    const handleTouchMove = (event: Konva.KonvaEventObject<TouchEvent>) => {
        const touches = event.evt.touches;
        const stage = stageRef.current;

        if (touches.length !== 2 || !stage) {
            return;
        }

        event.evt.preventDefault();
        interactionRef.current = null;
        setMarquee(null);
        stage
            .find((node: Konva.Node) => node.isDragging())
            .forEach((node) => node.stopDrag());

        const rect = stage.container().getBoundingClientRect();
        const a = {
            x: touches[0].clientX - rect.left,
            y: touches[0].clientY - rect.top,
        };
        const b = {
            x: touches[1].clientX - rect.left,
            y: touches[1].clientY - rect.top,
        };
        const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        const previous = pinchRef.current;
        pinchRef.current = { distance, center };

        if (!previous) {
            return;
        }

        const current = editorStore.get().viewport;
        const nextScale = Math.min(
            MAX_SCALE,
            Math.max(MIN_SCALE, current.scale * (distance / previous.distance)),
        );
        const zoomed = zoomAround(current, previous.center, nextScale);

        setViewport({
            scale: nextScale,
            x: zoomed.x + center.x - previous.center.x,
            y: zoomed.y + center.y - previous.center.y,
        });
    };

    const handleTouchEnd = (event: Konva.KonvaEventObject<TouchEvent>) => {
        if (event.evt.touches.length < 2) {
            pinchRef.current = null;
        }
    };

    /* ---------- Render ---------- */

    const cursor = isPanning
        ? 'grabbing'
        : panMode
          ? 'grab'
          : tool === 'select'
            ? hoverId
                ? 'move'
                : 'default'
            : 'crosshair';

    const lastDraftPoint = polygonDraft[polygonDraft.length - 1];
    let rubberBand: Point | null = null;

    if (tool === 'polygon' && lastDraftPoint && cursorWorld) {
        rubberBand = clampToFloor(snapped(cursorWorld));
    }

    const nearFirstPoint =
        polygonDraft.length >= 3 &&
        cursorWorld !== null &&
        Math.hypot(
            cursorWorld.x - polygonDraft[0].x,
            cursorWorld.y - polygonDraft[0].y,
        ) <=
            CLOSE_POLYGON_DISTANCE_PX / viewport.scale;

    return (
        <div
            ref={containerRef}
            className="absolute inset-0 touch-none select-none"
            style={{ cursor }}
            onContextMenu={(event) => event.preventDefault()}
            onPointerLeave={() => reportPointer(null)}
        >
            {stageSize.width > 0 && (
                <Stage
                    ref={stageRef}
                    width={stageSize.width}
                    height={stageSize.height}
                    x={viewport.x}
                    y={viewport.y}
                    scaleX={viewport.scale}
                    scaleY={viewport.scale}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onDblClick={handleDoubleClick}
                    onDblTap={handleDoubleClick}
                    onWheel={handleWheel}
                    onTouchMove={handleTouchMove}
                    onTouchEnd={handleTouchEnd}
                >
                    <Layer listening={false}>
                        <FloorSlab
                            width={floor.width}
                            height={floor.height}
                            theme={theme}
                        />
                        {layers.grid && (
                            <GridShape
                                width={floor.width}
                                height={floor.height}
                                viewport={viewport}
                                stageWidth={stageSize.width}
                                stageHeight={stageSize.height}
                                theme={theme}
                            />
                        )}
                        <FloorWalls
                            width={floor.width}
                            height={floor.height}
                            theme={theme}
                        />
                    </Layer>

                    <EntityLayers
                        theme={theme}
                        interactive={entitiesInteractive}
                    />

                    <Layer>
                        <SelectionTransformer theme={theme} />
                        <PolygonVertexHandles theme={theme} />

                        {marquee && (
                            <Rect
                                {...marquee}
                                fill={theme.selectionFill}
                                stroke={theme.selection}
                                strokeWidth={1}
                                strokeScaleEnabled={false}
                                listening={false}
                            />
                        )}

                        {draftRect && (
                            <Rect
                                {...draftRect}
                                fill={`${ZONE_TYPES.production.color}22`}
                                stroke={ZONE_TYPES.production.color}
                                strokeWidth={1.5}
                                dash={[6, 4]}
                                strokeScaleEnabled={false}
                                listening={false}
                            />
                        )}

                        {polygonDraft.length > 0 && (
                            <Group listening={false}>
                                <Line
                                    points={[
                                        ...polygonDraft.flatMap((point) => [
                                            point.x,
                                            point.y,
                                        ]),
                                        ...(rubberBand
                                            ? [rubberBand.x, rubberBand.y]
                                            : []),
                                    ]}
                                    closed={polygonDraft.length >= 2}
                                    fill={`${ZONE_TYPES.production.color}1a`}
                                    stroke={ZONE_TYPES.production.color}
                                    strokeWidth={1.5}
                                    dash={[6, 4]}
                                    strokeScaleEnabled={false}
                                />
                                {polygonDraft.map((point, index) => (
                                    <Circle
                                        key={index}
                                        x={point.x}
                                        y={point.y}
                                        radius={
                                            (index === 0 && nearFirstPoint
                                                ? 7
                                                : 4) / viewport.scale
                                        }
                                        fill={
                                            index === 0
                                                ? ZONE_TYPES.production.color
                                                : theme.handleFill
                                        }
                                        stroke={ZONE_TYPES.production.color}
                                        strokeWidth={1.5}
                                        strokeScaleEnabled={false}
                                    />
                                ))}
                            </Group>
                        )}
                    </Layer>
                </Stage>
            )}

            {tool === 'polygon' && (
                <DrawingHint
                    text={
                        polygonDraft.length === 0
                            ? 'Click to place the first corner'
                            : polygonDraft.length < 3
                              ? 'Keep clicking to add corners · Shift snaps to 45° · Backspace undoes a point'
                              : 'Click the first point, double-click or press Enter to finish · Esc cancels'
                    }
                />
            )}
            {tool === 'rect' && (
                <DrawingHint text="Drag to draw a rectangular zone · Alt disables snapping" />
            )}
            {tool === 'machine' && (
                <DrawingHint text="Click on the floor to place the machine · pick a type in the toolbar" />
            )}
        </div>
    );
}

function DrawingHint({ text }: { text: string }) {
    return (
        <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-full border bg-background/90 px-3 py-1.5 text-xs font-medium text-muted-foreground shadow-sm backdrop-blur">
            {text}
        </div>
    );
}
