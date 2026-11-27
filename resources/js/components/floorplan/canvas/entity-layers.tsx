import { memo, useMemo } from 'react';
import { Layer } from 'react-konva';
import { MachineNode } from '@/components/floorplan/canvas/machine-node';
import { ZoneNode } from '@/components/floorplan/canvas/zone-node';
import type { CanvasTheme } from '@/lib/floorplan/constants';
import {
    boundsIntersect,
    machineBounds,
    zoneBounds,
} from '@/lib/floorplan/geometry';
import type { EditorState } from '@/lib/floorplan/store';
import {
    selectMachines,
    selectSortedZones,
    useEditor,
} from '@/lib/floorplan/store';
import type { Bounds } from '@/types/floorplan';

/** Level of detail for the current zoom: 0 = overview, 1 = codes, 2 = names. */
export function detailLevel(scale: number): number {
    if (scale < 0.45) {
        return 0;
    }

    return scale < 1.6 ? 1 : 2;
}

/**
 * Viewport culling is quantised: the camera is snapped to half-octave zoom bands and to tiles of
 * half a screen, and the culling rectangle is padded to cover any camera inside that tile. The
 * entity layers therefore re-render only when the camera crosses a tile or band, not on every
 * wheel tick or pan frame; in between, only the stage transform changes.
 */
function selectCullKey(state: EditorState): string {
    const { viewport, stageSize } = state;
    const band = Math.round(Math.log2(viewport.scale) * 2);
    const bandScale = 2 ** (band / 2);
    const tile = Math.max(stageSize.width, stageSize.height, 1) / bandScale / 2;
    const column = Math.floor(-viewport.x / viewport.scale / tile);
    const row = Math.floor(-viewport.y / viewport.scale / tile);

    return `${band}|${column}|${row}|${stageSize.width}|${stageSize.height}`;
}

function cullRectFromKey(key: string): Bounds {
    const [band, column, row, width, height] = key.split('|').map(Number);
    const bandScale = 2 ** (band / 2);
    // Within a band the real scale can be up to √2 smaller, so the view can be √2 wider.
    const minScale = bandScale / Math.SQRT2;
    const tile = Math.max(width, height, 1) / bandScale / 2;

    return {
        x: column * tile - tile,
        y: row * tile - tile,
        width: width / minScale + tile * 3,
        height: height / minScale + tile * 3,
    };
}

type EntityLayersProps = {
    theme: CanvasTheme;
    interactive: boolean;
};

export const EntityLayers = memo(function EntityLayers({
    theme,
    interactive,
}: EntityLayersProps) {
    const zones = useEditor(selectSortedZones);
    const machines = useEditor(selectMachines);
    const selection = useEditor((s) => s.selection);
    const hoverId = useEditor((s) => s.hoverId);
    const layers = useEditor((s) => s.layers);
    const cullKey = useEditor(selectCullKey);
    const detail = useEditor((s) => detailLevel(s.viewport.scale));
    // Rebuilding hit graphs for thousands of shapes on every camera frame is wasted work.
    const viewportMoving = useEditor((s) => s.viewportMoving);

    const cullRect = useMemo(() => cullRectFromKey(cullKey), [cullKey]);
    const selectedSet = useMemo(() => new Set(selection), [selection]);

    const visibleZones = useMemo(
        () =>
            zones.filter(
                (zone) =>
                    selectedSet.has(zone.id) ||
                    boundsIntersect(zoneBounds(zone), cullRect),
            ),
        [zones, cullRect, selectedSet],
    );

    const visibleMachines = useMemo(
        () =>
            machines.filter(
                (machine) =>
                    selectedSet.has(machine.id) ||
                    boundsIntersect(machineBounds(machine), cullRect),
            ),
        [machines, cullRect, selectedSet],
    );

    const listening = interactive && !viewportMoving;

    return (
        <>
            <Layer listening={listening}>
                {layers.zones &&
                    visibleZones.map((zone) => (
                        <ZoneNode
                            key={zone.id}
                            zone={zone}
                            selected={selectedSet.has(zone.id)}
                            hovered={hoverId === zone.id}
                            draggable={interactive}
                            detail={detail}
                            showLabel={layers.labels}
                            theme={theme}
                        />
                    ))}
            </Layer>

            <Layer listening={listening}>
                {layers.machines &&
                    visibleMachines.map((machine) => (
                        <MachineNode
                            key={machine.id}
                            machine={machine}
                            selected={selectedSet.has(machine.id)}
                            hovered={hoverId === machine.id}
                            draggable={interactive}
                            detail={detail}
                            showLabel={layers.labels}
                            theme={theme}
                        />
                    ))}
            </Layer>
        </>
    );
});
