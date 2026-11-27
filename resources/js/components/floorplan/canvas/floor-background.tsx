import { memo } from 'react';
import { Rect, Shape } from 'react-konva';
import type { CanvasTheme } from '@/lib/floorplan/constants';
import { GRID_SIZE, MAJOR_GRID_EVERY } from '@/lib/floorplan/constants';
import type { Viewport } from '@/types/floorplan';

/** Structural column spacing in world units (12 m bays). */
const COLUMN_SPACING = 120;
const COLUMN_SIZE = 6;
const WALL_THICKNESS = 4;

type FloorBackgroundProps = {
    width: number;
    height: number;
    theme: CanvasTheme;
};

/** Slab, walls and structural columns. Static per floor, so it is cheap to keep cached. */
export const FloorSlab = memo(function FloorSlab({
    width,
    height,
    theme,
}: FloorBackgroundProps) {
    return (
        <>
            <Rect
                x={0}
                y={0}
                width={width}
                height={height}
                fill={theme.floor}
                shadowColor="#0f172a"
                shadowOpacity={0.16}
                shadowBlur={24}
                shadowOffsetY={4}
                perfectDrawEnabled={false}
            />
            <Shape
                perfectDrawEnabled={false}
                sceneFunc={(context, shape) => {
                    context.beginPath();

                    for (
                        let x = COLUMN_SPACING;
                        x < width;
                        x += COLUMN_SPACING
                    ) {
                        for (
                            let y = COLUMN_SPACING;
                            y < height;
                            y += COLUMN_SPACING
                        ) {
                            context.rect(
                                x - COLUMN_SIZE / 2,
                                y - COLUMN_SIZE / 2,
                                COLUMN_SIZE,
                                COLUMN_SIZE,
                            );
                        }
                    }

                    context.fillShape(shape);
                }}
                fill={theme.column}
            />
        </>
    );
});

export function FloorWalls({ width, height, theme }: FloorBackgroundProps) {
    return (
        <Rect
            x={-WALL_THICKNESS / 2}
            y={-WALL_THICKNESS / 2}
            width={width + WALL_THICKNESS}
            height={height + WALL_THICKNESS}
            stroke={theme.floorBorder}
            strokeWidth={WALL_THICKNESS}
            listening={false}
            perfectDrawEnabled={false}
        />
    );
}

type GridProps = {
    width: number;
    height: number;
    viewport: Viewport;
    stageWidth: number;
    stageHeight: number;
    theme: CanvasTheme;
};

/**
 * Grid drawn in a single custom shape, limited to the visible part of the floor.
 * Line density adapts to zoom so it never turns into noise.
 */
export function GridShape({
    width,
    height,
    viewport,
    stageWidth,
    stageHeight,
    theme,
}: GridProps) {
    return (
        <Shape
            listening={false}
            perfectDrawEnabled={false}
            sceneFunc={(context) => {
                const { scale } = viewport;
                const left = Math.max(0, -viewport.x / scale);
                const top = Math.max(0, -viewport.y / scale);
                const right = Math.min(
                    width,
                    (stageWidth - viewport.x) / scale,
                );
                const bottom = Math.min(
                    height,
                    (stageHeight - viewport.y) / scale,
                );

                if (right <= left || bottom <= top) {
                    return;
                }

                let minor = GRID_SIZE;

                while (minor * scale < 7) {
                    minor *= MAJOR_GRID_EVERY;
                }

                const major = minor * MAJOR_GRID_EVERY;

                const drawLines = (
                    step: number,
                    color: string,
                    skip?: number,
                ) => {
                    context.beginPath();

                    for (
                        let x = Math.ceil(left / step) * step;
                        x <= right;
                        x += step
                    ) {
                        if (skip && x % skip === 0) {
                            continue;
                        }

                        context.moveTo(x, top);
                        context.lineTo(x, bottom);
                    }

                    for (
                        let y = Math.ceil(top / step) * step;
                        y <= bottom;
                        y += step
                    ) {
                        if (skip && y % skip === 0) {
                            continue;
                        }

                        context.moveTo(left, y);
                        context.lineTo(right, y);
                    }

                    context.setAttr('strokeStyle', color);
                    context.setAttr('lineWidth', 1 / scale);
                    context.stroke();
                };

                drawLines(minor, theme.gridMinor, major);
                drawLines(major, theme.gridMajor);
            }}
        />
    );
}
