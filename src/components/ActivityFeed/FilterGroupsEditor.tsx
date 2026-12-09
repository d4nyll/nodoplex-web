import { useState } from 'react';
import { X } from 'lucide-react';
import {
  splitList,
  NODE_TYPES,
  NODE_TYPE_LABELS,
  STATUSES,
  STATUS_LABELS,
  type FilterGroup,
  type NodeType,
  type StateFilterCheck,
  type Status,
} from '../../api/client';
import { CheckList } from '../common/CheckList';
import styles from './ActivityFeed.module.css';

// The values of a filter: the chosen options, the user IDs of a text, and
// "no value" (null)
interface ValuesDraft {
  picked: string[];
  text: string;
  none: boolean;
}

interface StateFilterDraft {
  on: boolean;
  check: StateFilterCheck;
  // true: beforeValues and afterValues. false: values.
  split: boolean;
  values: ValuesDraft;
  before: ValuesDraft;
  after: ValuesDraft;
}

interface FilterGroupDraft {
  type: ValuesDraft;
  watcher: ValuesDraft;
  status: StateFilterDraft;
  assignee: StateFilterDraft;
  archived: StateFilterDraft;
}

const emptyValues = (): ValuesDraft => ({ picked: [], text: '', none: false });
const emptyStateFilter = (check: StateFilterCheck): StateFilterDraft => ({
  on: false,
  check,
  split: false,
  values: emptyValues(),
  before: emptyValues(),
  after: emptyValues(),
});

const emptyGroup = (): FilterGroupDraft => ({
  type: emptyValues(),
  watcher: emptyValues(),
  status: emptyStateFilter('after'),
  assignee: emptyStateFilter('after'),
  // The default archived filter of the server
  archived: { ...emptyStateFilter('either'), values: { ...emptyValues(), picked: ['false'] } },
});

const toValues = (d: ValuesDraft): (string | null)[] => [...d.picked, ...splitList(d.text), ...(d.none ? [null] : [])];

function toStateFilter<T>(d: StateFilterDraft, convert: (v: string | null) => T) {
  const list = (v: ValuesDraft) => toValues(v).map(convert);
  return d.split
    ? { check: d.check, beforeValues: list(d.before), afterValues: list(d.after) }
    : { check: d.check, values: list(d.values) };
}

// The FilterGroup of the input. A group with no filter is sent as {}, and
// the server refuses it.
function toFilterGroup(d: FilterGroupDraft): FilterGroup {
  const group: FilterGroup = {};
  if (d.type.picked.length > 0) group.type = d.type.picked as NodeType[];
  const watcher = toValues(d.watcher);
  if (watcher.length > 0) group.watcher = watcher;
  if (d.status.on) group.status = toStateFilter(d.status, (v) => v as Status);
  if (d.assignee.on) group.assignee = toStateFilter(d.assignee, (v) => v);
  if (d.archived.on) group.archived = toStateFilter(d.archived, (v) => v === 'true');
  return group;
}

const TYPE_OPTIONS = NODE_TYPES.map((t) => ({ value: t as string, label: NODE_TYPE_LABELS[t] }));
const STATUS_OPTIONS = STATUSES.map((s) => ({ value: s as string, label: STATUS_LABELS[s] }));
const ARCHIVED_OPTIONS = [
  { value: 'false', label: 'Not archived' },
  { value: 'true', label: 'Archived' },
];
const CHECKS: StateFilterCheck[] = ['before', 'after', 'both', 'either'];

interface ValuesInputProps {
  value: ValuesDraft;
  onChange: (value: ValuesDraft) => void;
  // Fixed choices. Without them, a text of user IDs and a "no value" choice.
  options?: { value: string; label: string }[];
  noneLabel?: string;
}

function ValuesInput({ value, onChange, options, noneLabel }: ValuesInputProps) {
  if (options) {
    return <CheckList options={options} values={value.picked} onChange={(picked) => onChange({ ...value, picked })} />;
  }
  return (
    <>
      <input
        className={styles.pollInput}
        style={{ width: 180 }}
        value={value.text}
        onChange={(e) => onChange({ ...value, text: e.target.value })}
        placeholder="User IDs, comma-separated"
      />
      <CheckList
        options={[{ value: true, label: noneLabel ?? 'No value' }]}
        values={value.none ? [true] : []}
        onChange={(v) => onChange({ ...value, none: v.length > 0 })}
      />
    </>
  );
}

interface StateFilterInputProps {
  label: string;
  offText: string;
  value: StateFilterDraft;
  onChange: (value: StateFilterDraft) => void;
  options?: { value: string; label: string }[];
  noneLabel?: string;
}

function StateFilterInput({ label, offText, value, onChange, options, noneLabel }: StateFilterInputProps) {
  const set = (changes: Partial<StateFilterDraft>) => onChange({ ...value, ...changes });
  // Only both and either take beforeValues and afterValues
  const canSplit = value.check === 'both' || value.check === 'either';
  const values = (key: 'values' | 'before' | 'after') => (
    <ValuesInput value={value[key]} onChange={(v) => set({ [key]: v })} options={options} noneLabel={noneLabel} />
  );
  return (
    <div className={styles.filterRow}>
      <label className={styles.filterName}>
        <input type="checkbox" checked={value.on} onChange={(e) => set({ on: e.target.checked })} /> {label}
      </label>
      {!value.on ? (
        <span className={styles.filterLabel}>{offText}</span>
      ) : (
        <>
          <span className={styles.filterLabel}>check</span>
          <select
            className={styles.pollSelect}
            value={value.check}
            onChange={(e) => {
              const check = e.target.value as StateFilterCheck;
              set({ check, split: value.split && (check === 'both' || check === 'either') });
            }}
          >
            {CHECKS.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <label className={styles.filterLabel} title="Only with check both or either">
            <input
              type="checkbox"
              checked={value.split}
              disabled={!canSplit}
              onChange={(e) => set({ split: e.target.checked })}
            />{' '}
            Different values before and after
          </label>
          {value.split ? (
            <>
              <span className={styles.filterLabel}>before:</span>
              {values('before')}
              <span className={styles.filterLabel}>after:</span>
              {values('after')}
            </>
          ) : (
            <>
              <span className={styles.filterLabel}>values:</span>
              {values('values')}
            </>
          )}
        </>
      )}
    </div>
  );
}

interface FilterGroupsEditorProps {
  // The JSON text of the applied filter groups, or '' for none
  applied: string;
  onApply: (filterGroups: string) => void;
}

// Edits a list of filter groups. A Change Entry matches if a change in it
// matches every filter of at least one group. Edits take effect on Apply.
export function FilterGroupsEditor({ applied, onApply }: FilterGroupsEditorProps) {
  const [groups, setGroups] = useState<FilterGroupDraft[]>([]);
  const update = (index: number, changes: Partial<FilterGroupDraft>) =>
    setGroups(groups.map((g, i) => (i === index ? { ...g, ...changes } : g)));
  const json = groups.length > 0 ? JSON.stringify(groups.map(toFilterGroup)) : '';

  return (
    <div className={styles.section}>
      <div className={styles.sectionHeader}>
        <span className={styles.sectionTitle}>Filter groups for the subscription and the poll</span>
        <div className={styles.controls}>
          <button className={styles.toggleBtn} onClick={() => setGroups([...groups, emptyGroup()])}>
            Add filter group
          </button>
          <button className={styles.pollBtn} disabled={json === applied} onClick={() => onApply(json)}>
            Apply
          </button>
        </div>
      </div>
      {groups.map((g, i) => (
        <div key={i} className={styles.group}>
          <div className={styles.groupHeader}>
            <span className={styles.sectionTitle}>
              {i > 0 && 'OR '}Filter group {i + 1} (a change must match each filter)
            </span>
            <button className={styles.clearBtn} title="Remove the filter group" onClick={() => setGroups(groups.filter((_, j) => j !== i))}>
              <X size={12} />
            </button>
          </div>
          <div className={styles.filterRow}>
            <span className={styles.filterName}>Type</span>
            <ValuesInput value={g.type} onChange={(type) => update(i, { type })} options={TYPE_OPTIONS} />
          </div>
          <div className={styles.filterRow}>
            <span className={styles.filterName}>Watcher</span>
            <ValuesInput value={g.watcher} onChange={(watcher) => update(i, { watcher })} noneLabel="No watchers (null)" />
          </div>
          <StateFilterInput
            label="Status"
            offText="(no filter)"
            value={g.status}
            onChange={(status) => update(i, { status })}
            options={STATUS_OPTIONS}
          />
          <StateFilterInput
            label="Assignee"
            offText="(no filter)"
            value={g.assignee}
            onChange={(assignee) => update(i, { assignee })}
            noneLabel="No assignee (null)"
          />
          <StateFilterInput
            label="Archived"
            offText="(absent: the server uses check either, values [not archived])"
            value={g.archived}
            onChange={(archived) => update(i, { archived })}
            options={ARCHIVED_OPTIONS}
          />
        </div>
      ))}
      <div className={`${styles.typeFilters} mono`}>
        <span className={styles.filterLabel}>
          filterGroups = {json || '(none: one group with only the default archived filter)'}
          {json !== applied && ' (not applied)'}
        </span>
      </div>
    </div>
  );
}
