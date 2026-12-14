'use client';

import { Select } from '@base-ui/react/select';
import { Icon } from '@/components/Icon';

type DropdownProps<T extends string> = {
  value: T | null;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
  filter?: boolean;
};

export function Dropdown<T extends string>({ value, options, onChange, label, filter }: DropdownProps<T>) {
  return (
    <Select.Root<T>
      items={options}
      disabled={value === null}
      value={value}
      onValueChange={(next) => { if (next !== null) onChange(next); }}
    >
      <Select.Trigger className="dropdown-trigger" aria-label={label}>
        {filter && <Icon name="filter" className="dropdown-filter" />}
        <Select.Value className="dropdown-value" placeholder="&nbsp;" />
        <Icon name="chevron-down" className="dropdown-chevron" />
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner className="dropdown-positioner" alignItemWithTrigger={false} sideOffset={6} align={filter ? 'end' : 'start'}>
          <Select.Popup className="dropdown-menu" aria-label={label}>
            {options.map((option) => (
              <Select.Item key={option.value} value={option.value} className="dropdown-option">
                <Select.ItemText>{option.label}</Select.ItemText>
                <Select.ItemIndicator><Icon name="check" /></Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}
