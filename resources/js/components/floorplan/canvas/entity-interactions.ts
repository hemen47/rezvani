import type Konva from 'konva';
import { snapValue } from '@/lib/floorplan/geometry';
import {
    beginGesture,
    editorStore,
    endGesture,
    setSelection,
    toggleSelection,
    translateEntities,
} from '@/lib/floorplan/store';
import type { Point } from '@/types/floorplan';

/**
 * Shared pointer/drag behaviour for zones and machines.
 *
 * During a drag only the Konva nodes move (no React renders); other selected nodes are moved
 * imperatively alongside the dragged one. The document is updated once, on drag end, as a single
 * undoable step.
 */

type DragSession = {
    anchorId: string;
    ids: Set<string>;
    start: Map<string, Point>;
    /** Point on the anchor entity that should land on the grid when snapping. */
    snapReference: Point;
    delta: Point;
};

let session: DragSession | null = null;

function isAdditive(event: Event): boolean {
    const pointerEvent = event as MouseEvent;

    return (
        pointerEvent.shiftKey || pointerEvent.metaKey || pointerEvent.ctrlKey
    );
}

export function handleEntityPointerDown(
    id: string,
    event: Konva.KonvaEventObject<PointerEvent>,
): void {
    const { tool, selection } = editorStore.get();

    if (tool !== 'select' || event.evt.button !== 0) {
        return;
    }

    if (isAdditive(event.evt)) {
        toggleSelection(id);
    } else if (!selection.includes(id)) {
        setSelection([id]);
    }
}

function entityPosition(id: string): Point | null {
    const { doc } = editorStore.get();
    const entity = doc.zones[id] ?? doc.machines[id];

    return entity ? { x: entity.x, y: entity.y } : null;
}

export function handleEntityDragStart(
    id: string,
    event: Konva.KonvaEventObject<DragEvent>,
): void {
    let { selection } = editorStore.get();

    if (!selection.includes(id)) {
        selection = [id];
        setSelection(selection);
    }

    const { doc } = editorStore.get();
    const start = new Map<string, Point>();

    for (const selectedId of selection) {
        const zone = doc.zones[selectedId];

        if (zone?.locked) {
            continue;
        }

        const position = entityPosition(selectedId);

        if (position) {
            start.set(selectedId, position);
        }
    }

    const machine = doc.machines[id];
    const zone = doc.zones[id];
    const snapReference =
        machine && machine.rotation % 180 === 0
            ? {
                  x: machine.x - machine.width / 2,
                  y: machine.y - machine.height / 2,
              }
            : machine && machine.rotation % 90 === 0
              ? {
                    x: machine.x - machine.height / 2,
                    y: machine.y - machine.width / 2,
                }
              : zone
                ? { x: zone.x, y: zone.y }
                : { x: event.target.x(), y: event.target.y() };

    session = {
        anchorId: id,
        ids: new Set(start.keys()),
        start,
        snapReference,
        delta: { x: 0, y: 0 },
    };

    beginGesture({ interacting: true });
}

export function handleEntityDragMove(
    id: string,
    event: Konva.KonvaEventObject<DragEvent>,
): void {
    if (!session || session.anchorId !== id) {
        return;
    }

    const node = event.target;
    const origin = session.start.get(id);

    if (!origin) {
        return;
    }

    let dx = node.x() - origin.x;
    let dy = node.y() - origin.y;

    if (
        editorStore.get().snap &&
        !(event.evt as unknown as MouseEvent)?.altKey
    ) {
        dx = snapValue(session.snapReference.x + dx) - session.snapReference.x;
        dy = snapValue(session.snapReference.y + dy) - session.snapReference.y;
        node.position({ x: origin.x + dx, y: origin.y + dy });
    }

    session.delta = { x: dx, y: dy };

    const stage = node.getStage();

    for (const otherId of session.ids) {
        if (otherId === id) {
            continue;
        }

        const otherStart = session.start.get(otherId);
        const otherNode = stage?.findOne(`#${otherId}`);

        if (otherStart && otherNode) {
            otherNode.position({ x: otherStart.x + dx, y: otherStart.y + dy });
        }
    }
}

export function handleEntityDragEnd(id: string): void {
    if (!session || session.anchorId !== id) {
        endGesture();

        return;
    }

    const { ids, delta } = session;
    session = null;

    if (delta.x === 0 && delta.y === 0) {
        endGesture();

        return;
    }

    endGesture((doc) => translateEntities(doc, ids, delta.x, delta.y));
}
