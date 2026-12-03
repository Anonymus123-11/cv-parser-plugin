import { useRef } from 'react';

export type TabOption<T extends string> = {
  value: T;
  label: string;
  disabled?: boolean;
  title?: string;
};

type TabListProps<T extends string> = {
  options: ReadonlyArray<TabOption<T>>;
  value: T;
  onChange: (next: T) => void;
  label: string;
  panelId: string;
  variant?: 'section' | 'segmented';
};

/**
 * Tab theo WAI-ARIA `tablist`: chỉ tab đang chọn nằm trong tab order,
 * mũi tên trái/phải và Home/End di chuyển rồi kích hoạt luôn.
 */
export default function TabList<T extends string>({
  options,
  value,
  onChange,
  label,
  panelId,
  variant = 'section',
}: TabListProps<T>): React.ReactElement {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const selectAt = (index: number): void => {
    const option = options[index];
    if (!option || option.disabled) return;
    onChange(option.value);
    refs.current[index]?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number): void => {
    const key = event.key;
    let next: number | null = null;
    if (key === 'ArrowRight' || key === 'ArrowDown') next = (index + 1) % options.length;
    else if (key === 'ArrowLeft' || key === 'ArrowUp') next = (index - 1 + options.length) % options.length;
    else if (key === 'Home') next = 0;
    else if (key === 'End') next = options.length - 1;
    if (next === null) return;
    event.preventDefault();
    selectAt(next);
  };

  return (
    <div role="tablist" aria-label={label} className={`tabs tabs--${variant}`}>
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={(node) => {
              refs.current[index] = node;
            }}
            type="button"
            role="tab"
            id={`${panelId}-tab-${option.value}`}
            aria-selected={selected}
            aria-controls={panelId}
            tabIndex={selected ? 0 : -1}
            disabled={option.disabled}
            title={option.title}
            className={`tabs__tab${selected ? ' is-selected' : ''}`}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => handleKeyDown(event, index)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
