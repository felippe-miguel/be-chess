import { STATS_FILTER_GROUPS, type StatsFilter } from './statsFilter.js';

interface FilterSelectProps {
  value: StatsFilter;
  onChange(value: StatsFilter): void;
}

export function FilterSelect({ value, onChange }: FilterSelectProps) {
  return (
    <label className="stats-filter">
      Partidas consideradas
      <select
        value={value}
        onChange={(event) => {
          // As opcoes saem da propria lista.
          onChange(event.target.value as StatsFilter);
        }}
      >
        {STATS_FILTER_GROUPS.map((group) => {
          const options = group.options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ));
          return group.label === null ? (
            options
          ) : (
            <optgroup key={group.label} label={group.label}>
              {options}
            </optgroup>
          );
        })}
      </select>
    </label>
  );
}
