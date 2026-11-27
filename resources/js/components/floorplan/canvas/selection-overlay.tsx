import type Konva from 'konva';
import { useEffect, useRef, useState } from 'react';
import { Circle, Group, Rect, Transformer } from 'react-konva';
import type { CanvasTheme } from '@/lib/floorplan/constants';
import {
    normalizeZoneGeometry,
    roundTo,
    snapPoint,
    snapValue,
} from '@/lib/floorplan/geometry';
import {
    beginGesture,
    editorStore,
    endGesture,
    updateGesture,
    useEditor,
} from '@/lib/floorplan/store';
import type { FloorplanDocument, Zone } from '@/types/floorplan';

const MIN_SIZE = 5;

function replaceZone(
    doc: FloorplanDocument,
    id: string,
    recipe: (zone: Zone) => Zone,
): FloorplanDocument {
    const zone = doc.zones[id];

    return zone ? { ...doc, zones: { ...doc.zones, [id]: recipe(zone) } } : doc;
}

/** Transformer box for rectangle zones, machines and multi-selections. */
export function SelectionTransformer({ theme }: { theme: CanvasTheme }) {
    const transformerRef = useRef<Konva.Transformer>(null);
    const selection = useEditor((s) => s.selection);
    const doc = useEditor((s) => s.doc);
    const tool = useEditor((s) => s.tool);

    const single = selection.length === 1 ? selection[0] : null;
    const singleZone = single ? doc.zones[single] : undefined;
    const singleMachine = single ? doc.machines[single] : undefined;
    const isPolygon = singleZone?.shape === 'polygon';
    const canResize =
        selection.length === 1 &&
        ((singleZone !== undefined && !singleZone.locked && !isPolygon) ||
            singleMachine !== undefined);

    useEffect(() => {
        const transformer = transformerRef.current;
        const stage = transformer?.getStage();

        if (!transformer || !stage) {
            return;
        }

        const nodes =
            tool !== 'select' || isPolygon
                ? []
                : selection
                      .map((id) =>
                          id in doc.zones
                              ? stage.findOne(`#${id}-shape`)
                              : stage.findOne(`#${id}`),
                      )
                      .filter((node): node is Konva.Node => node !== undefined);

        transformer.nodes(nodes);
        transformer.forceUpdate();
        transformer.getLayer()?.batchDraw();
    }, [selection, doc, tool, isPolygon]);

    const handleTransformEnd = () => {
        const transformer = transformerRef.current;
        const node = transformer?.nodes()[0];

        if (!node || !single) {
            endGesture();

            return;
        }

        const { doc: current } = editorStore.get();
        const scaleX = node.scaleX();
        const scaleY = node.scaleY();

        if (current.zones[single]) {
            const offsetX = node.x();
            const offsetY = node.y();
            node.setAttrs({ x: 0, y: 0, scaleX: 1, scaleY: 1 });

            endGesture((doc) =>
                replaceZone(doc, single, (zone) => {
                    const points = zone.points.map((value, index) =>
                        index % 2 === 0
                            ? value * scaleX + offsetX
                            : value * scaleY + offsetY,
                    );

                    return {
                        ...zone,
                        ...normalizeZoneGeometry(zone.x, zone.y, points),
                    };
                }),
            );

            return;
        }

        const machine = current.machines[single];

        if (machine) {
            const rotation = ((node.rotation() % 360) + 360) % 360;
            const next = {
                ...machine,
                x: roundTo(node.x()),
                y: roundTo(node.y()),
                width: roundTo(Math.max(MIN_SIZE, machine.width * scaleX)),
                height: roundTo(Math.max(MIN_SIZE, machine.height * scaleY)),
                rotation: roundTo(rotation > 180 ? rotation - 360 : rotation),
            };
            node.setAttrs({ scaleX: 1, scaleY: 1 });

            endGesture((doc) => ({
                ...doc,
                machines: { ...doc.machines, [single]: next },
            }));
        }
    };

    return (
        <Transformer
            ref={transformerRef}
            rotateEnabled={singleMachine !== undefined}
            resizeEnabled={canResize}
            rotationSnaps={[0, 45, 90, 135, 180, 225, 270, 315]}
            rotationSnapTolerance={6}
            keepRatio={false}
            flipEnabled={false}
            ignoreStroke
            borderStroke={theme.selection}
            borderStrokeWidth={1.25}
            anchorStroke={theme.selection}
            anchorFill={theme.handleFill}
            anchorSize={8}
            anchorCornerRadius={2}
            padding={singleMachine ? 3 : 0}
            boundBoxFunc={(oldBox, newBox) =>
                Math.abs(newBox.width) < MIN_SIZE ||
                Math.abs(newBox.height) < MIN_SIZE
                    ? oldBox
                    : newBox
            }
            anchorDragBoundFunc={(_oldPosition, newPosition) => {
                const stage = transformerRef.current?.getStage();
                const { snap, viewport } = editorStore.get();
                const node = transformerRef.current?.nodes()[0];

                if (
                    !stage ||
                    !snap ||
                    !node ||
                    Math.abs(node.getAbsoluteRotation()) % 90 !== 0
                ) {
                    return newPosition;
                }

                const world = {
                    x: (newPosition.x - viewport.x) / viewport.scale,
                    y: (newPosition.y - viewport.y) / viewport.scale,
                };

                return {
                    x: snapValue(world.x) * viewport.scale + viewport.x,
                    y: snapValue(world.y) * viewport.scale + viewport.y,
                };
            }}
            onTransformStart={() => beginGesture({ interacting: true })}
            onTransformEnd={handleTransformEnd}
        />
    );
}

/** Vertex and edge-midpoint handles for editing the selected polygon zone. */
export function PolygonVertexHandles({ theme }: { theme: CanvasTheme }) {
    const zone = useEditor((s) =>
        s.selection.length === 1 && s.tool === 'select' && !s.interacting
            ? s.doc.zones[s.selection[0]]
            : undefined,
    );
    const activeVertex = useEditor((s) => s.activeVertex);
    const scale = useEditor((s) => s.viewport.scale);
    const [midpointDrag, setMidpointDrag] = useState<number | null>(null);

    if (!zone || zone.shape !== 'polygon' || zone.locked) {
        return null;
    }

    const pointCount = zone.points.length / 2;
    const radius = 5 / scale;

    const worldPoint = (index: number) => ({
        x: zone.x + zone.points[index * 2],
        y: zone.y + zone.points[index * 2 + 1],
    });

    const snapIfEnabled = (
        node: Konva.Node,
        event: Konva.KonvaEventObject<DragEvent>,
    ) => {
        let position = node.position();

        if (
            editorStore.get().snap &&
            !(event.evt as unknown as MouseEvent).altKey
        ) {
            position = snapPoint(position);
            node.position(position);
        }

        return position;
    };

    const moveVertex = (index: number, x: number, y: number) =>
        updateGesture((doc) =>
            replaceZone(doc, zone.id, (current) => {
                const points = [...current.points];
                points[index * 2] = roundTo(x - current.x);
                points[index * 2 + 1] = roundTo(y - current.y);

                return { ...current, points };
            }),
        );

    const finishEdit = () =>
        endGesture((doc) =>
            replaceZone(doc, zone.id, (current) => ({
                ...current,
                ...normalizeZoneGeometry(current.x, current.y, current.points),
            })),
        );

    const removeVertex = (index: number) => {
        if (pointCount <= 3) {
            return;
        }

        beginGesture();
        updateGesture((doc) =>
            replaceZone(doc, zone.id, (current) => ({
                ...current,
                points: current.points.filter(
                    (_, i) => i !== index * 2 && i !== index * 2 + 1,
                ),
            })),
        );
        finishEdit();
        editorStore.set({ activeVertex: null });
    };

    return (
        <Group>
            {Array.from({ length: pointCount }, (_, index) => {
                const next = (index + 1) % pointCount;
                const a = worldPoint(index);
                const b = worldPoint(next);
                const position =
                    midpointDrag === index
                        ? worldPoint(index + 1)
                        : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };

                if (midpointDrag !== null && midpointDrag !== index) {
                    return null;
                }

                return (
                    <Rect
                        key={`mid-${index}`}
                        x={position.x}
                        y={position.y}
                        width={radius * 1.4}
                        height={radius * 1.4}
                        offsetX={radius * 0.7}
                        offsetY={radius * 0.7}
                        rotation={45}
                        fill={theme.handleFill}
                        stroke={theme.selection}
                        strokeWidth={1}
                        strokeScaleEnabled={false}
                        opacity={0.85}
                        hitStrokeWidth={10}
                        draggable
                        onPointerDown={(event) => {
                            event.cancelBubble = true;
                        }}
                        onMouseEnter={(event) => {
                            const container = event.target
                                .getStage()
                                ?.container();

                            if (container) {
                                container.style.cursor = 'copy';
                            }
                        }}
                        onMouseLeave={(event) => {
                            const container = event.target
                                .getStage()
                                ?.container();

                            if (container) {
                                container.style.cursor = '';
                            }
                        }}
                        onDragStart={(event) => {
                            const point = event.target.position();
                            beginGesture();
                            updateGesture((doc) =>
                                replaceZone(doc, zone.id, (current) => {
                                    const points = [...current.points];
                                    points.splice(
                                        (index + 1) * 2,
                                        0,
                                        roundTo(point.x - current.x),
                                        roundTo(point.y - current.y),
                                    );

                                    return { ...current, points };
                                }),
                            );
                            setMidpointDrag(index);
                            editorStore.set({ activeVertex: index + 1 });
                        }}
                        onDragMove={(event) => {
                            const point = snapIfEnabled(event.target, event);
                            moveVertex(index + 1, point.x, point.y);
                        }}
                        onDragEnd={() => {
                            setMidpointDrag(null);
                            finishEdit();
                        }}
                    />
                );
            })}

            {Array.from({ length: pointCount }, (_, index) => {
                const point = worldPoint(index);
                const isActive = activeVertex === index;

                return (
                    <Circle
                        key={`vertex-${index}`}
                        x={point.x}
                        y={point.y}
                        radius={isActive ? radius * 1.25 : radius}
                        fill={isActive ? theme.selection : theme.handleFill}
                        stroke={theme.selection}
                        strokeWidth={1.5}
                        strokeScaleEnabled={false}
                        hitStrokeWidth={12}
                        draggable
                        onPointerDown={(event) => {
                            event.cancelBubble = true;
                            editorStore.set({ activeVertex: index });
                        }}
                        onDblClick={() => removeVertex(index)}
                        onDblTap={() => removeVertex(index)}
                        onMouseEnter={(event) => {
                            const container = event.target
                                .getStage()
                                ?.container();

                            if (container) {
                                container.style.cursor = 'pointer';
                            }
                        }}
                        onMouseLeave={(event) => {
                            const container = event.target
                                .getStage()
                                ?.container();

                            if (container) {
                                container.style.cursor = '';
                            }
                        }}
                        onDragStart={() => {
                            beginGesture();
                            editorStore.set({ activeVertex: index });
                        }}
                        onDragMove={(event) => {
                            const position = snapIfEnabled(event.target, event);
                            moveVertex(index, position.x, position.y);
                        }}
                        onDragEnd={finishEdit}
                    />
                );
            })}
        </Group>
    );
}
