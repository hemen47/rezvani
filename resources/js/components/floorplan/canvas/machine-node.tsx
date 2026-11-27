import type Konva from 'konva';
import { memo } from 'react';
import { Circle, Group, Rect, Shape, Text } from 'react-konva';
import {
    handleEntityDragEnd,
    handleEntityDragMove,
    handleEntityDragStart,
    handleEntityPointerDown,
} from '@/components/floorplan/canvas/entity-interactions';
import type { CanvasTheme } from '@/lib/floorplan/constants';
import { MACHINE_STATUSES } from '@/lib/floorplan/constants';
import { editorStore } from '@/lib/floorplan/store';
import type { Machine } from '@/types/floorplan';

const FONT_FAMILY = "'Instrument Sans', ui-sans-serif, system-ui, sans-serif";

type MachineNodeProps = {
    machine: Machine;
    selected: boolean;
    hovered: boolean;
    draggable: boolean;
    /** 0 = footprint only, 1 = code, 2 = code and name. */
    detail: number;
    showLabel: boolean;
    theme: CanvasTheme;
};

export const MachineNode = memo(function MachineNode({
    machine,
    selected,
    hovered,
    draggable,
    detail,
    showLabel,
    theme,
}: MachineNodeProps) {
    const { width, height } = machine;
    const statusColor = MACHINE_STATUSES[machine.status].color;
    const isOffline = machine.status === 'offline';
    const isConveyor = machine.type === 'conveyor';
    const stripeWidth = Math.min(5, width * 0.12);
    const ledRadius = Math.max(1.5, Math.min(3.2, height / 7));
    const codeSize = Math.max(
        4,
        Math.min(
            9,
            height * 0.32,
            (width - stripeWidth - 4) / (machine.code.length * 0.62),
        ),
    );

    return (
        <Group
            id={machine.id}
            name="machine"
            x={machine.x}
            y={machine.y}
            rotation={machine.rotation}
            draggable={draggable}
            opacity={isOffline ? 0.75 : 1}
            onPointerDown={(event: Konva.KonvaEventObject<PointerEvent>) =>
                handleEntityPointerDown(machine.id, event)
            }
            onDragStart={(event) => handleEntityDragStart(machine.id, event)}
            onDragMove={(event) => handleEntityDragMove(machine.id, event)}
            onDragEnd={() => handleEntityDragEnd(machine.id)}
            onMouseEnter={() => editorStore.set({ hoverId: machine.id })}
            onMouseLeave={() => {
                if (editorStore.get().hoverId === machine.id) {
                    editorStore.set({ hoverId: null });
                }
            }}
        >
            {detail === 0 ? (
                // Overview level of detail: one shape per machine keeps thousands of them cheap to draw.
                <Rect
                    x={-width / 2}
                    y={-height / 2}
                    width={width}
                    height={height}
                    fill={isOffline ? `${statusColor}66` : statusColor}
                    stroke={selected || hovered ? theme.selection : undefined}
                    strokeWidth={selected || hovered ? 2 : 0}
                    strokeScaleEnabled={false}
                    perfectDrawEnabled={false}
                    shadowForStrokeEnabled={false}
                />
            ) : (
                <>
                    <Rect
                        x={-width / 2}
                        y={-height / 2}
                        width={width}
                        height={height}
                        cornerRadius={Math.min(4, width / 6, height / 6)}
                        fill={
                            isOffline ? `${statusColor}22` : theme.machineFill
                        }
                        stroke={
                            selected || hovered ? theme.selection : statusColor
                        }
                        strokeWidth={selected ? 2 : 1.25}
                        strokeScaleEnabled={false}
                        dash={isOffline ? [4, 3] : undefined}
                        shadowEnabled={detail >= 1 && !isOffline}
                        shadowColor="#0f172a"
                        shadowOpacity={0.12}
                        shadowBlur={4}
                        shadowOffsetY={1}
                        shadowForStrokeEnabled={false}
                        perfectDrawEnabled={false}
                    />

                    {isConveyor ? (
                        <Shape
                            listening={false}
                            perfectDrawEnabled={false}
                            sceneFunc={(context, shape) => {
                                context.beginPath();

                                for (
                                    let x = -width / 2 + 6;
                                    x < width / 2 - 2;
                                    x += 6
                                ) {
                                    context.moveTo(x, -height / 2 + 2);
                                    context.lineTo(x, height / 2 - 2);
                                }

                                context.strokeShape(shape);
                            }}
                            stroke={statusColor}
                            opacity={0.45}
                            strokeWidth={0.8}
                            strokeScaleEnabled={false}
                        />
                    ) : (
                        <>
                            <Rect
                                listening={false}
                                x={-width / 2}
                                y={-height / 2}
                                width={stripeWidth}
                                height={height}
                                cornerRadius={[
                                    Math.min(4, width / 6, height / 6),
                                    0,
                                    0,
                                    Math.min(4, width / 6, height / 6),
                                ]}
                                fill={statusColor}
                                perfectDrawEnabled={false}
                            />
                            <Circle
                                listening={false}
                                x={width / 2 - ledRadius - 2.5}
                                y={-height / 2 + ledRadius + 2.5}
                                radius={ledRadius}
                                fill={statusColor}
                                stroke={theme.machineFill}
                                strokeWidth={0.8}
                                perfectDrawEnabled={false}
                            />
                        </>
                    )}

                    {showLabel &&
                        detail >= 1 &&
                        !isConveyor &&
                        height >= 16 && (
                            <Text
                                listening={false}
                                x={-width / 2 + stripeWidth}
                                y={-codeSize / 2}
                                width={width - stripeWidth}
                                align="center"
                                text={machine.code}
                                fontSize={codeSize}
                                fontFamily={FONT_FAMILY}
                                fontStyle="600"
                                fill={theme.machineText}
                                wrap="none"
                                perfectDrawEnabled={false}
                            />
                        )}

                    {showLabel && detail >= 2 && (
                        <Text
                            listening={false}
                            x={-Math.max(width, 80) / 2}
                            y={height / 2 + 2.5}
                            width={Math.max(width, 80)}
                            align="center"
                            text={
                                isConveyor
                                    ? `${machine.code} · ${machine.name}`
                                    : machine.name
                            }
                            fontSize={5.5}
                            fontFamily={FONT_FAMILY}
                            fill={theme.labelMuted}
                            wrap="none"
                            ellipsis
                            perfectDrawEnabled={false}
                        />
                    )}
                </>
            )}
        </Group>
    );
});
