/**
 * StatTile — a labeled metric inside a Panel (DESIGN §3).
 *
 * Uses the `TEXT.label` / `TEXT.value` tokens so the stat typography stays on
 * the shared scale.
 */
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { TEXT } from './tokens';
import { Panel } from './panel';

export function StatTile({
  label,
  value,
  accent,
  hint,
}: {
  label: string;
  value: ReactNode;
  accent?: string;
  hint?: string;
}) {
  return (
    <Panel className="p-4">
      <p className={TEXT.label}>{label}</p>
      <p className={cn(TEXT.value, 'mt-1.5')} style={accent ? { color: accent } : undefined}>
        {value}
      </p>
      {hint && <p className="mt-1 text-[14px] text-zinc-400">{hint}</p>}
    </Panel>
  );
}
