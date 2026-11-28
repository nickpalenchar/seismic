import { CircleDotDashed, Lightbulb } from 'lucide-react';
import type { Priority } from '../../core/labels';
import type { Severity } from '../../core/types';

type Shape = 'circle' | 'square' | 'diamond' | 'doubleDiamond' | 'doubleDiamondBang';

/**
 * One of the filled shapes that rank a finding's severity and a card's priority alike, in the colour
 * it inherits; `bang` is the colour of the "!" in the alarmed double diamond.
 */
function LevelShape({ shape, className, size, bang = 'white' }: { shape: Shape; className: string; size?: number; bang?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      {shape === 'circle' ? <circle cx="8" cy="8" r="4" />
        : shape === 'square' ? <rect x="3" y="3" width="10" height="10" />
        : shape === 'diamond' ? <path d="M8 1 15 8 8 15 1 8Z" />
        : <>
          <path d="M8 0 13 5 8 10 3 5Z M8 6 13 11 8 16 3 11Z" />
          {shape === 'doubleDiamondBang' && <path d="M8 4.5v5M8 11.5v.1" fill="none" stroke={bang} strokeWidth="1.8" strokeLinecap="round" />}
        </>}
    </svg>
  );
}

const severityShape: Record<Exclude<Severity, 'info'>, Shape> = {
  low: 'circle',
  minor: 'square',
  major: 'diamond',
  critical: 'doubleDiamond',
  blocker: 'doubleDiamondBang',
};

/** Severity shapes inherit the colour of their count or badge. */
export function ReviewSeverityIcon({ severity }: { severity: Severity }) {
  const className = 'inline-block size-3.5 shrink-0 align-middle';
  if (severity === 'info') return <Lightbulb className={className} strokeWidth={2} aria-hidden="true" />;
  return <LevelShape shape={severityShape[severity]} className={className} />;
}

const priorityShape: Record<Exclude<Priority, 'trivial'>, Shape> = {
  low: 'circle',
  medium: 'square',
  high: 'diamond',
  veryHigh: 'doubleDiamond',
  critical: 'doubleDiamondBang',
};

/**
 * A priority's shape, the same scale the review's severities use, in the colour of its mark. Critical
 * stands white on red, so its "!" takes the red.
 */
export function PriorityIcon({ priority }: { priority: Priority }) {
  const className = 'inline-block shrink-0';
  if (priority === 'trivial') return <CircleDotDashed className={className} size={11} strokeWidth={2.5} aria-hidden="true" />;
  return <LevelShape shape={priorityShape[priority]} className={className} size={11} bang="var(--color-destructive)" />;
}
