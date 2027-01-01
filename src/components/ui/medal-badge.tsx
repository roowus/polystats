/**
 * MedalBadge — the tinted pill used for medals/verification marks.
 *
 * The colour is data-driven (passed in), so the tint is applied inline from the
 * medal's own colour rather than from the palette. The pill shape is the one
 * intentional exception to the square-corner rule (DESIGN §1), preserved from
 * the original primitive.
 */
import { cn } from '@/lib/utils';

export function MedalBadge({
  icon,
  label,
  color,
  size = 'md',
}: {
  icon: string;
  label: string;
  color: string;
  size?: 'sm' | 'md';
}) {
  return (
    <span
      data-slot="medal-badge"
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[13px] font-medium',
        size === 'sm' && 'px-1.5 py-0 text-[12px]'
      )}
      style={{ color, borderColor: `${color}44`, backgroundColor: `${color}14` }}
      title={label}
    >
      <span aria-hidden>{icon}</span>
      {label}
    </span>
  );
}
