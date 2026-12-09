interface CheckListProps<T> {
  options: readonly { value: T; label: string }[];
  values: T[];
  onChange: (values: T[]) => void;
}

// A checkbox for each option, to choose any number of values
export function CheckList<T>({ options, values, onChange }: CheckListProps<T>) {
  return (
    <>
      {options.map((o) => (
        <label
          key={o.label}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 'var(--font-xs)' }}
        >
          <input
            type="checkbox"
            checked={values.includes(o.value)}
            onChange={(e) => onChange(e.target.checked ? [...values, o.value] : values.filter((v) => v !== o.value))}
          />
          {o.label}
        </label>
      ))}
    </>
  );
}
