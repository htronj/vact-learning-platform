import { interpretMasteryScore, type MasteryBand } from '@vact/shared/mastery';

const BADGE_CLASS_BY_BAND: Record<MasteryBand, string> = {
  insufficient_data: 'badge',
  foundation: 'badge danger',
  review: 'badge warning',
  proficient: 'badge primary',
  mastered: 'badge success',
};

export interface MasteryBadgeProps {
  /** Mastery score in [0, 100], or `null` when below the minimum distinct-question threshold. */
  masteryScore: number | null;
  /** Optional class name appended to the badge element. */
  className?: string;
  /** Renders the visible supplementary-practice hint when `masteryScore` is `null` (default `true`). */
  showSuggestedAction?: boolean;
}

export function MasteryBadge({
  masteryScore,
  className,
  showSuggestedAction = true,
}: MasteryBadgeProps) {
  const interpretation = interpretMasteryScore(masteryScore);
  const badgeClass = [BADGE_CLASS_BY_BAND[interpretation.band], className]
    .filter(Boolean)
    .join(' ');
  const scoreText = masteryScore === null ? null : `${masteryScore}%`;
  const badge = (
    <span
      className={badgeClass}
      data-mastery-band={interpretation.band}
      title={interpretation.rangeLabel ?? undefined}
    >
      {scoreText
        ? `${scoreText} · ${interpretation.label}`
        : interpretation.label}
    </span>
  );

  if (showSuggestedAction && interpretation.suggestedAction) {
    return (
      <span className="mastery-insufficient-wrap">
        {badge}
        <span className="muted"> {interpretation.suggestedAction}</span>
      </span>
    );
  }

  return badge;
}
