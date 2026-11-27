import type { ComponentProps, ReactNode } from 'react';
import { useEffect, useState } from 'react';
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

export function Kbd({
    children,
    className,
}: {
    children: ReactNode;
    className?: string;
}) {
    return (
        <kbd
            className={cn(
                'inline-flex h-5 min-w-5 items-center justify-center rounded border border-border bg-muted px-1 font-sans text-[10px] font-medium text-muted-foreground',
                className,
            )}
        >
            {children}
        </kbd>
    );
}

type ToolButtonProps = ComponentProps<'button'> & {
    label: string;
    shortcut?: string;
    active?: boolean;
};

/** Compact icon button with a tooltip that shows its keyboard shortcut. */
export function ToolButton({
    label,
    shortcut,
    active = false,
    className,
    children,
    ...props
}: ToolButtonProps) {
    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <button
                    type="button"
                    aria-label={label}
                    aria-pressed={active}
                    className={cn(
                        'inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-sky-500/50 disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4',
                        active &&
                            'bg-sky-500/12 text-sky-700 hover:bg-sky-500/15 hover:text-sky-700 dark:text-sky-300 dark:hover:text-sky-300',
                        className,
                    )}
                    {...props}
                >
                    {children}
                </button>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="flex items-center gap-2">
                {label}
                {shortcut && (
                    <span className="flex gap-0.5">
                        {shortcut.split('+').map((key) => (
                            <Kbd
                                key={key}
                                className="border-white/20 bg-white/10 text-inherit"
                            >
                                {key}
                            </Kbd>
                        ))}
                    </span>
                )}
            </TooltipContent>
        </Tooltip>
    );
}

export function PanelSection({
    title,
    action,
    children,
    className,
}: {
    title: string;
    action?: ReactNode;
    children: ReactNode;
    className?: string;
}) {
    return (
        <section
            className={cn('border-b px-4 py-3.5 last:border-b-0', className)}
        >
            <div className="mb-2.5 flex h-5 items-center justify-between">
                <h3 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                    {title}
                </h3>
                {action}
            </div>
            {children}
        </section>
    );
}

export function FieldLabel({
    children,
    htmlFor,
}: {
    children: ReactNode;
    htmlFor?: string;
}) {
    return (
        <label
            htmlFor={htmlFor}
            className="mb-1 block text-xs font-medium text-muted-foreground"
        >
            {children}
        </label>
    );
}

export const inputClassName =
    'h-8 w-full min-w-0 rounded-md border border-input bg-background px-2.5 text-sm shadow-xs transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-sky-500 focus-visible:ring-2 focus-visible:ring-sky-500/20 disabled:opacity-50';

function formatNumber(value: number, precision: number): string {
    return String(Number(value.toFixed(precision)));
}

type NumberFieldProps = {
    id?: string;
    label: string;
    value: number;
    onCommit: (value: number) => void;
    suffix?: string;
    step?: number;
    min?: number;
    max?: number;
    precision?: number;
    disabled?: boolean;
};

/**
 * Numeric input that keeps a local draft while typing and commits on Enter/blur,
 * so half-typed values never reach the document (or the undo history).
 */
export function NumberField({
    id,
    label,
    value,
    onCommit,
    suffix,
    step = 1,
    min,
    max,
    precision = 2,
    disabled,
}: NumberFieldProps) {
    const format = (input: number) => formatNumber(input, precision);
    const [draft, setDraft] = useState(format(value));
    const [focused, setFocused] = useState(false);

    useEffect(() => {
        if (!focused) {
            setDraft(formatNumber(value, precision));
        }
    }, [value, focused, precision]);

    const commit = (raw: string) => {
        const parsed = Number(raw.replace(',', '.'));

        if (!Number.isFinite(parsed) || raw.trim() === '') {
            setDraft(format(value));

            return;
        }

        let next = parsed;

        if (min !== undefined) {
            next = Math.max(min, next);
        }

        if (max !== undefined) {
            next = Math.min(max, next);
        }

        setDraft(format(next));

        if (Math.abs(next - value) > 1e-9) {
            onCommit(next);
        }
    };

    return (
        <div className="relative">
            <span className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-[11px] font-medium text-muted-foreground">
                {label}
            </span>
            <input
                id={id}
                inputMode="decimal"
                aria-label={label}
                disabled={disabled}
                className={cn(
                    inputClassName,
                    'pl-6 tabular-nums',
                    suffix && 'pr-7',
                )}
                value={draft}
                onFocus={(event) => {
                    setFocused(true);
                    event.target.select();
                }}
                onBlur={(event) => {
                    setFocused(false);
                    commit(event.target.value);
                }}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                        commit(event.currentTarget.value);
                        event.currentTarget.blur();
                    } else if (event.key === 'Escape') {
                        setDraft(format(value));
                        event.currentTarget.blur();
                    } else if (
                        event.key === 'ArrowUp' ||
                        event.key === 'ArrowDown'
                    ) {
                        event.preventDefault();
                        const delta =
                            (event.key === 'ArrowUp' ? 1 : -1) *
                            step *
                            (event.shiftKey ? 10 : 1);
                        const next = (Number(draft) || 0) + delta;
                        commit(String(next));
                    }
                }}
            />
            {suffix && (
                <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[11px] text-muted-foreground">
                    {suffix}
                </span>
            )}
        </div>
    );
}

export function StatusDot({
    color,
    className,
}: {
    color: string;
    className?: string;
}) {
    return (
        <span
            aria-hidden
            className={cn(
                'inline-block size-2 shrink-0 rounded-full',
                className,
            )}
            style={{ backgroundColor: color }}
        />
    );
}
