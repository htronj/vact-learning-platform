import { useId, useRef } from 'react';
import { Icon } from '../../components/icon';
import { MathText } from '../../components/math-text';
import type { ExamQuestion } from './exam-types';

/**
 * Single-column accessible radio group for selecting a V-ACT answer option
 * (T033.3), with WAI-ARIA roving tabIndex, arrow-key focus + selection, clear
 * selected state (icon + text + border), option elimination, and clear action.
 */
export function ExamQuestionOptions({
  question,
  selectedOptionId,
  eliminatedOptionIds = [],
  locked = false,
  onSelect,
  onClear,
  onToggleEliminate,
}: {
  question: ExamQuestion;
  selectedOptionId?: string;
  eliminatedOptionIds?: readonly string[];
  locked?: boolean;
  onSelect: (optionId: string) => void;
  onClear?: () => void;
  onToggleEliminate?: (optionId: string) => void;
}) {
  const groupLabelId = useId();
  const radioRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedIndex = question.options.findIndex(
    (option) => option.id === selectedOptionId,
  );
  const selectedOption =
    selectedIndex >= 0 ? question.options[selectedIndex] : undefined;
  const tabStopIndex = selectedIndex >= 0 ? selectedIndex : 0;

  const handleRadioKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    if (locked || question.options.length === 0) return;
    const isNext = event.key === 'ArrowDown' || event.key === 'ArrowRight';
    const isPrev = event.key === 'ArrowUp' || event.key === 'ArrowLeft';
    if (!isNext && !isPrev) return;
    event.preventDefault();
    const delta = isNext ? 1 : -1;
    const nextIndex =
      (index + delta + question.options.length) % question.options.length;
    const nextOption = question.options[nextIndex];
    if (nextOption) {
      onSelect(nextOption.id);
      radioRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <div className="exam-options-block">
      <div className="between wrap exam-options-status">
        <span id={groupLabelId} className="muted small">
          {selectedOption
            ? `Đã chọn phương án ${selectedOption.label}`
            : 'Chưa chọn đáp án'}
        </span>
        {selectedOption && onClear && !locked && (
          <button
            type="button"
            className="text-link small exam-clear-btn"
            onClick={onClear}
          >
            Bỏ chọn
          </button>
        )}
      </div>

      <div
        className="options"
        role="radiogroup"
        aria-labelledby={groupLabelId}
      >
        {question.options.map((option, index) => {
          const isSelected = option.id === selectedOptionId;
          const isEliminated = eliminatedOptionIds.includes(option.id);
          return (
            <div key={option.id} className="exam-option-row">
              <button
                ref={(element) => {
                  radioRefs.current[index] = element;
                }}
                type="button"
                role="radio"
                aria-checked={isSelected}
                tabIndex={index === tabStopIndex ? 0 : -1}
                disabled={locked}
                className={`button exam-option-btn${isSelected ? ' selected' : ''}`}
                onClick={() => onSelect(option.id)}
                onKeyDown={(event) => handleRadioKeyDown(event, index)}
              >
                <span className="exam-option-key" aria-hidden="true">
                  {option.label}
                </span>
                <span
                  className={`exam-option-text${isEliminated ? ' eliminated' : ''}`}
                >
                  <MathText text={option.content} />
                </span>
                {isSelected && (
                  <span className="exam-option-chosen" aria-hidden="true">
                    <Icon name="check" size={16} />
                  </span>
                )}
              </button>

              {onToggleEliminate && (
                <button
                  type="button"
                  className="icon-button exam-eliminate-btn"
                  disabled={locked}
                  aria-label={
                    isEliminated
                      ? `Bỏ gạch loại trừ phương án ${option.label}`
                      : `Loại trừ phương án ${option.label}`
                  }
                  aria-pressed={isEliminated}
                  onClick={() => onToggleEliminate(option.id)}
                >
                  −
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
