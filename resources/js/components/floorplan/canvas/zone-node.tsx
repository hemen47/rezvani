import type Konva from 'konva';
import { memo, useMemo } from 'react';
import { Group, Line, Text } from 'react-konva';
import {
    handleEntityDragEnd,
    handleEntityDragMove,
    handleEntityDragStart,
    handleEntityPointerDown,
} from '@/components/floorplan/canvas/entity-interactions';
import type { CanvasTheme } from '@/lib/floorplan/constants';
import { ZONE_STATUSES, ZONE_TYPES } from '@/lib/floorplan/constants';
import {
    pointInPolygon,
    pointsBounds,
    zoneAreaSquareMetres,
    zoneLabelAnchor,
} from '@/lib/floorplan/geometry';
import { editorStore } from '@/lib/floorplan/store';
import type { Zone } from '@/types/floorplan';

const FONT_FAMILY = "'Instrument Sans', ui-sans-serif, system-ui, sans-serif";

const patternCache = new Map<string, HTMLCanvasElement>();

/** Diagonal hatch used for restricted / maintenance zones. Cached per colour pair. */
function hatchPattern(stripe: string, background: string): HTMLCanvasElement {
    const key = `${stripe}|${background}`;
    let canvas = patternCache.get(key);

    if (!canvas) {
        const size = 14;
        canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext('2d');

        if (context) {
            context.fillStyle = background;
            context.fillRect(0, 0, size, size);
            context.strokeStyle = stripe;
            context.lineWidth = 2.5;
            context.beginPath();
            context.moveTo(-2, size + 2);
            context.lineTo(size + 2, -2);
            context.moveTo(-2, 2);
            context.lineTo(2, -2);
            context.moveTo(size - 2, size + 2);
            context.lineTo(size + 2, size - 2);
            context.stroke();
        }

        patternCache.set(key, canvas);
    }

    return canvas;
}

type ZoneNodeProps = {
    zone: Zone;
    selected: boolean;
    hovered: boolean;
    draggable: boolean;
    /** 0 = name only, 1+ = name and details. */
    detail: number;
    showLabel: boolean;
    theme: CanvasTheme;
};

export const ZoneNode = memo(function ZoneNode({
    zone,
    selected,
    hovered,
    draggable,
    detail,
    showLabel,
    theme,
}: ZoneNodeProps) {
    const appearance = useMemo(() => {
        const color = zone.status === 'inactive' ? '#94a3b8' : zone.color;

        switch (zone.status) {
            case 'restricted':
                return {
                    stroke: color,
                    dash: [10, 6],
                    pattern: hatchPattern(`${color}40`, `${color}14`),
                };
            case 'under_maintenance':
                return {
                    stroke: color,
                    dash: [14, 5, 3, 5],
                    pattern: hatchPattern('#f59e0b40', `${color}14`),
                };
            case 'inactive':
                return { stroke: color, dash: [6, 6], fill: `${color}12` };
            default:
                return { stroke: color, fill: `${color}22` };
        }
    }, [zone.color, zone.status]);

    /**
     * Labels sit in the top-left corner like room tags on an architectural plan, which keeps
     * them clear of equipment placed in the middle of a zone. Shapes whose top-left corner is
     * outside the polygon fall back to a centred label.
     */
    const label = useMemo(() => {
        const bounds = pointsBounds(zone.points);
        const padding = Math.min(8, bounds.width / 12, bounds.height / 12);
        const nameSize = Math.max(
            7,
            Math.min(16, bounds.width / 9, bounds.height / 5),
        );
        const area = Math.round(zoneAreaSquareMetres(zone)).toLocaleString();
        const statusLabel =
            zone.status === 'operational'
                ? ''
                : ` · ${ZONE_STATUSES[zone.status].label}`;
        const corner = {
            x: bounds.x + padding,
            y: bounds.y + padding,
        };
        const cornerInside = pointInPolygon(
            { x: corner.x + 1, y: corner.y + 1 },
            zone.points,
        );
        const width = Math.max(bounds.width - padding * 2, 20);

        return {
            cornerInside,
            position: cornerInside ? corner : zoneLabelAnchor(zone),
            width,
            nameSize,
            detailSize: nameSize * 0.66,
            details: `${ZONE_TYPES[zone.type].label} · ${area} m²${statusLabel}`,
        };
    }, [zone]);

    const showDetails = detail >= 1 && label.nameSize >= 9;
    const labelHeight =
        label.nameSize + (showDetails ? label.detailSize + 4 : 0);
    const labelX = label.cornerInside
        ? label.position.x
        : label.position.x - label.width / 2;
    const labelY = label.cornerInside
        ? label.position.y
        : label.position.y - labelHeight / 2;
    const labelAlign = label.cornerInside ? 'left' : 'center';

    return (
        <Group
            id={zone.id}
            name="zone"
            x={zone.x}
            y={zone.y}
            draggable={draggable && !zone.locked}
            onPointerDown={(event: Konva.KonvaEventObject<PointerEvent>) =>
                handleEntityPointerDown(zone.id, event)
            }
            onDragStart={(event) => handleEntityDragStart(zone.id, event)}
            onDragMove={(event) => handleEntityDragMove(zone.id, event)}
            onDragEnd={() => handleEntityDragEnd(zone.id)}
            onMouseEnter={() => editorStore.set({ hoverId: zone.id })}
            onMouseLeave={() => {
                if (editorStore.get().hoverId === zone.id) {
                    editorStore.set({ hoverId: null });
                }
            }}
        >
            <Line
                id={`${zone.id}-shape`}
                points={zone.points}
                closed
                fill={appearance.fill}
                fillPatternImage={
                    appearance.pattern as unknown as
                        | HTMLImageElement
                        | undefined
                }
                fillPatternRepeat="repeat"
                stroke={appearance.stroke}
                strokeWidth={selected ? 2.5 : hovered ? 2 : 1.25}
                strokeScaleEnabled={false}
                dash={appearance.dash}
                lineJoin="round"
                perfectDrawEnabled={false}
                shadowForStrokeEnabled={false}
            />
            {showLabel && (
                <Group listening={false} x={labelX} y={labelY}>
                    <Text
                        text={zone.name}
                        width={label.width}
                        align={labelAlign}
                        fontSize={label.nameSize}
                        fontFamily={FONT_FAMILY}
                        fontStyle="600"
                        fill={
                            zone.status === 'inactive'
                                ? theme.labelMuted
                                : theme.labelText
                        }
                        wrap="none"
                        ellipsis
                        perfectDrawEnabled={false}
                    />
                    {showDetails && (
                        <Text
                            y={label.nameSize + 4}
                            text={label.details}
                            width={label.width}
                            align={labelAlign}
                            fontSize={label.detailSize}
                            fontFamily={FONT_FAMILY}
                            fill={theme.labelMuted}
                            wrap="none"
                            ellipsis
                            perfectDrawEnabled={false}
                        />
                    )}
                </Group>
            )}
        </Group>
    );
});
