import { STATS_FILTER_GROUPS, type StatsFilter } from './statsFilter.js';

interface FilterSelectProps<Extra extends string> {
  value: StatsFilter | NoInfer<Extra>;
  onChange(value: StatsFilter | NoInfer<Extra>): void;
  /** Opcao que so uma tela tem. */
  extra?: { id: Extra; label: string };
}

export function FilterSelect<Extra extends string = never>({
  value,
  onChange,
  extra,
}: FilterSelectProps<Extra>) {
  return (
    <label className="stats-filter">
      Partidas consideradas
      <select
        value={value}
        onChange={(event) => {
          // As opcoes saem da propria lista.
          onChange(event.target.value as StatsFilter | Extra);
        }}
      >
        {extra === undefined ? null : <option value={extra.id}>{extra.label}</option>}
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
