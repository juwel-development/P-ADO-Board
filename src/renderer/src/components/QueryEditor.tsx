import { useMemo, useState } from 'react'
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Copy, GripVertical, Play, Plus, Sparkles, Trash2, X } from 'lucide-react'
import type { Meta } from '@/lib/model'
import { useIterations, useMeta, useTeamDefaults, useTeamMembers, useWiqlItems } from '@/lib/queries'
import { connectionScope, useUi, type QueryClause, type StoredQuery } from '@/lib/store'
import { toast } from '@/lib/toasts'
import { cn, useDebounced } from '@/lib/utils'
import { buildWiql, fieldCatalog, fieldInfo, newClause, opArity, operatorsFor, queryWiql, type FieldInfo } from '@/lib/wiql'
import { Button, Kbd, Segmented, Spinner, StatePill, TypeIcon } from './ui'

/** Dialog for creating and editing stored queries (custom views). */
export function QueryEditorDialog() {
  const editor = useUi((s) => s.queryEditor)
  if (!editor) return null
  const close = () => useUi.getState().editQuery(null)
  return (
    <div data-dialog-open className="fixed inset-0 z-[55] grid place-items-center bg-black/30 p-6 backdrop-blur-sm" onMouseDown={close}>
      <div className="animate-pop-in h-[min(760px,92vh)] w-full max-w-[1040px]" onMouseDown={(e) => e.stopPropagation()}>
        <Editor key={editor.id} id={editor.id} onClose={close} />
      </div>
    </div>
  )
}

/** Done/removed states of the given types, for "open items" defaults. */
function closedStates(meta: Meta, types: string[]) {
  const out = new Set<string>()
  for (const t of types) for (const s of meta.types.get(t)?.states ?? []) if (s.category === 'Completed' || s.category === 'Removed') out.add(s.name)
  return [...out]
}

interface Preset {
  label: string
  clauses: (meta: Meta, levelTypes: string[]) => Omit<QueryClause, 'id' | 'join'>[]
  orderBy?: string
  orderDesc?: boolean
}

const PRESETS: Preset[] = [
  {
    label: 'Open items of this backlog',
    clauses: (m, types) => [
      { field: 'System.WorkItemType', op: 'IN', value: types.join(', ') },
      { field: 'System.State', op: 'NOT IN', value: closedStates(m, types).join(', ') }
    ]
  },
  {
    label: 'Assigned to me',
    clauses: (m) => [
      { field: 'System.AssignedTo', op: '=', value: '@me' },
      { field: 'System.State', op: 'NOT IN', value: closedStates(m, [...m.types.keys()]).join(', ') }
    ],
    orderBy: 'System.ChangedDate',
    orderDesc: true
  },
  {
    label: 'Created by me',
    clauses: () => [{ field: 'System.CreatedBy', op: '=', value: '@me' }],
    orderBy: 'System.CreatedDate',
    orderDesc: true
  },
  {
    label: 'Current sprint',
    clauses: () => [{ field: 'System.IterationPath', op: 'UNDER', value: '@currentIteration' }]
  },
  {
    label: 'Changed in the last 7 days',
    clauses: () => [{ field: 'System.ChangedDate', op: '>=', value: '@today - 7' }],
    orderBy: 'System.ChangedDate',
    orderDesc: true
  },
  {
    label: 'Stale: untouched for 30 days',
    clauses: (m) => [
      { field: 'System.ChangedDate', op: '<', value: '@today - 30' },
      { field: 'System.State', op: 'NOT IN', value: closedStates(m, [...m.types.keys()]).join(', ') }
    ],
    orderBy: 'System.ChangedDate'
  }
]

function presetQuery(p: Preset, meta: Meta, levelTypes: string[]): Pick<StoredQuery, 'clauses' | 'orderBy' | 'orderDesc'> {
  return {
    clauses: [
      newClause({ field: 'System.TeamProject', op: '=', value: '@project' }),
      ...p.clauses(meta, levelTypes)
        .filter((c) => opArity(c.op) === 0 || c.value)
        .map((c) => newClause(c))
    ],
    orderBy: p.orderBy ?? 'System.ChangedDate',
    orderDesc: p.orderDesc ?? true
  }
}

function Editor({ id, onClose }: { id: string; onClose(): void }) {
  const meta = useMeta().data
  const ui = useUi()
  const existing = ui.queries.find((q) => q.id === id)
  const catalog = useMemo(() => fieldCatalog(meta), [meta])
  const level = meta?.levels.find((l) => l.id === ui.backlogLevelId) ?? meta?.levels.at(-1)
  const levelTypes = level?.workItemTypes.map((t) => t.name) ?? []

  const [draft, setDraft] = useState<StoredQuery>(() => {
    if (existing) return structuredClone(existing)
    const base = meta ? presetQuery(PRESETS[0], meta, levelTypes) : { clauses: [newClause()], orderBy: 'System.ChangedDate', orderDesc: true }
    return { id: crypto.randomUUID(), name: level ? `My ${level.name}` : 'New query', scope: connectionScope(ui.connection), mode: 'builder', wiql: '', ...base }
  })
  const [confirmDelete, setConfirmDelete] = useState(false)
  const patch = (p: Partial<StoredQuery>) => setDraft((d) => ({ ...d, ...p }))
  const setClause = (cid: string, p: Partial<QueryClause>) => patch({ clauses: draft.clauses.map((c) => (c.id === cid ? { ...c, ...p } : c)) })

  const wiql = queryWiql(draft, catalog)
  const previewWiql = useDebounced(wiql, 500)
  const preview = useWiqlItems(previewWiql.trim() ? previewWiql : null, meta)

  const save = () => {
    if (!draft.name.trim()) return toast({ kind: 'error', message: 'Give the query a name' })
    ui.saveQuery({ ...draft, name: draft.name.trim() })
  }

  const switchMode = (mode: StoredQuery['mode']) => {
    // Entering WIQL mode starts from what the builder currently produces.
    if (mode === 'wiql' && draft.mode === 'builder') patch({ mode, wiql: buildWiql(draft, catalog) })
    else patch({ mode })
  }

  return (
    <div
      className="flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-pop"
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) (e.preventDefault(), save())
        if (e.key === 'Escape' && !document.querySelector('[data-popover-open]')) (e.stopPropagation(), onClose())
      }}
    >
      <header className="flex items-center gap-3 border-b border-line px-5 py-3">
        <input
          autoFocus={!existing}
          value={draft.name}
          onChange={(e) => patch({ name: e.target.value })}
          placeholder="Query name"
          className="min-w-0 flex-1 bg-transparent text-[17px] font-semibold tracking-tight outline-none select-text placeholder:text-faint"
        />
        <Segmented
          value={draft.mode}
          onChange={switchMode}
          options={[
            { value: 'builder', label: 'Editor', title: 'Build the query from conditions' },
            { value: 'wiql', label: 'WIQL', title: 'Write the query by hand' }
          ]}
        />
        <button onClick={onClose} className="rounded-md p-1 text-faint hover:bg-surface-2 hover:text-fg" title="Close  (Esc)">
          <X size={16} />
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        <section className="flex min-w-0 flex-1 flex-col overflow-y-auto px-5 py-4">
          {draft.mode === 'builder' ? (
            <>
              {!existing && meta && (
                <div className="mb-4 flex flex-wrap items-center gap-1.5">
                  <span className="flex items-center gap-1 text-[11.5px] text-faint">
                    <Sparkles size={12} /> Start from
                  </span>
                  {PRESETS.map((p) => (
                    <button
                      key={p.label}
                      onClick={() => patch(presetQuery(p, meta, levelTypes))}
                      className="rounded-full border border-line px-2.5 py-0.5 text-[11.5px] text-muted hover:border-line-strong hover:text-fg"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}
              <ClauseList
                clauses={draft.clauses}
                catalog={catalog}
                meta={meta}
                onChange={(clauses) => patch({ clauses })}
                setClause={setClause}
              />
              <div className="mt-5 flex items-center gap-2 text-[12.5px]">
                <span className="w-[52px] text-right text-[11px] font-semibold tracking-wide text-faint uppercase">Sort</span>
                <FieldSelect catalog={catalog} value={draft.orderBy} onChange={(orderBy) => patch({ orderBy })} allowNone />
                <Button onClick={() => patch({ orderDesc: !draft.orderDesc })} title="Toggle sort direction">
                  {draft.orderDesc ? <ArrowDownWideNarrow size={13} /> : <ArrowUpNarrowWide size={13} />}
                  {draft.orderDesc ? 'Descending' : 'Ascending'}
                </Button>
              </div>
              <details className="mt-6 text-[12px]">
                <summary className="cursor-pointer text-faint hover:text-muted">Generated WIQL</summary>
                <pre className="mt-2 overflow-x-auto rounded-lg bg-surface-2 p-3 font-mono text-[11.5px] select-text">{wiql}</pre>
              </details>
            </>
          ) : (
            <>
              <textarea
                value={draft.wiql}
                onChange={(e) => patch({ wiql: e.target.value })}
                spellCheck={false}
                className="min-h-[260px] flex-1 resize-none rounded-lg border border-line bg-surface-2 p-3 font-mono text-[12.5px] leading-relaxed outline-none select-text focus:border-accent"
              />
              <p className="mt-2 text-[11.5px] text-faint">
                Macros: <code>@me</code>, <code>@project</code>, <code>@today - 7</code>, <code>@currentIteration</code>,{' '}
                <code>@startOfWeek</code>. Editor conditions are kept; switching back runs them instead of this text.
              </p>
            </>
          )}
          <label className="mt-5 flex cursor-pointer items-center gap-2 text-[12.5px] select-none">
            <input
              type="checkbox"
              checked={!!draft.includeChildren}
              onChange={(e) => patch({ includeChildren: e.target.checked })}
              className="size-3.5 accent-[var(--accent)]"
            />
            Include sub-items
            <span className="text-[11.5px] text-faint">— rows can be expanded to show their children, like on a backlog</span>
          </label>
        </section>

        <Preview meta={meta} query={preview} stale={previewWiql !== wiql} />
      </div>

      <footer className="flex items-center gap-2 border-t border-line px-5 py-3">
        {existing &&
          (confirmDelete ? (
            <>
              <span className="text-[12px] text-muted">Delete “{existing.name}”?</span>
              <Button variant="outline" className="text-red-600" onClick={() => (ui.deleteQuery(existing.id), onClose())}>
                Delete
              </Button>
              <Button onClick={() => setConfirmDelete(false)}>Keep</Button>
            </>
          ) : (
            <Button onClick={() => setConfirmDelete(true)} className="text-faint">
              <Trash2 size={13} /> Delete
            </Button>
          ))}
        <Button
          onClick={() => void navigator.clipboard.writeText(wiql).then(() => toast({ kind: 'success', message: 'WIQL copied' }))}
          className="text-faint"
          title="Copy the WIQL, e.g. to paste into Azure DevOps"
        >
          <Copy size={13} /> Copy WIQL
        </Button>
        <div className="flex-1" />
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={save}>
          {existing ? 'Save' : 'Create view'} <Kbd>⌘↵</Kbd>
        </Button>
      </footer>
    </div>
  )
}

function ClauseList({
  clauses,
  catalog,
  meta,
  onChange,
  setClause
}: {
  clauses: QueryClause[]
  catalog: FieldInfo[]
  meta?: Meta
  onChange(c: QueryClause[]): void
  setClause(id: string, p: Partial<QueryClause>): void
}) {
  const [drag, setDrag] = useState<string | null>(null)
  const move = (from: string, to: string) => {
    const list = [...clauses]
    const i = list.findIndex((c) => c.id === from)
    const j = list.findIndex((c) => c.id === to)
    if (i < 0 || j < 0 || i === j) return
    list.splice(j, 0, ...list.splice(i, 1))
    onChange(list)
  }
  return (
    <div className="space-y-1.5">
      {clauses.map((c, i) => {
        const info = fieldInfo(catalog, c.field)
        const ops = operatorsFor(info.kind)
        const arity = opArity(c.op)
        return (
          <div
            key={c.id}
            onDragOver={(e) => drag && drag !== c.id && (e.preventDefault(), move(drag, c.id))}
            className={cn('group flex items-center gap-2', drag === c.id && 'opacity-50')}
          >
            <span draggable onDragStart={() => setDrag(c.id)} onDragEnd={() => setDrag(null)} className="cursor-grab text-faint opacity-0 group-hover:opacity-100" title="Drag to reorder">
              <GripVertical size={13} />
            </span>
            {i === 0 ? (
              <span className="w-[52px] text-right text-[11px] font-semibold tracking-wide text-faint uppercase">Where</span>
            ) : (
              <button
                onClick={() => setClause(c.id, { join: c.join === 'And' ? 'Or' : 'And' })}
                className={cn(
                  'w-[52px] rounded-md py-1 text-[11px] font-semibold tracking-wide uppercase',
                  c.join === 'Or' ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : 'bg-surface-2 text-muted hover:text-fg'
                )}
                title="Click to switch between AND and OR"
              >
                {c.join}
              </button>
            )}
            <FieldSelect
              catalog={catalog}
              value={c.field}
              onChange={(field) => {
                const kind = fieldInfo(catalog, field).kind
                const allowed = operatorsFor(kind)
                setClause(c.id, { field, op: allowed.some((o) => o.op === c.op) ? c.op : allowed[0].op, value: '' })
              }}
            />
            <select
              value={c.op}
              onChange={(e) => setClause(c.id, { op: e.target.value })}
              className="h-7 w-[150px] shrink-0 rounded-md border border-line bg-surface-2 px-1.5 text-[12.5px] outline-none focus:border-accent"
            >
              {ops.map((o) => (
                <option key={o.op} value={o.op}>
                  {o.label}
                </option>
              ))}
            </select>
            {arity === 0 ? (
              <span className="flex-1" />
            ) : (
              <ValueInput clause={c} info={info} meta={meta} list={arity === 'list'} onChange={(value) => setClause(c.id, { value })} />
            )}
            <button
              onClick={() => onChange(clauses.filter((x) => x.id !== c.id))}
              className="rounded p-1 text-faint opacity-0 group-hover:opacity-100 hover:bg-surface-2 hover:text-fg"
              title="Remove condition"
            >
              <X size={13} />
            </button>
          </div>
        )
      })}
      <div className="flex gap-1 pl-[80px]">
        <Button onClick={() => onChange([...clauses, newClause({ field: 'System.State' })])}>
          <Plus size={13} /> Add condition
        </Button>
      </div>
    </div>
  )
}

function FieldSelect({ catalog, value, onChange, allowNone }: { catalog: FieldInfo[]; value: string; onChange(v: string): void; allowNone?: boolean }) {
  const known = catalog.some((f) => f.ref === value)
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-7 w-[190px] shrink-0 rounded-md border border-line bg-surface-2 px-1.5 text-[12.5px] outline-none focus:border-accent"
    >
      {(allowNone || !value) && <option value="">{allowNone ? 'No sorting' : 'Choose a field…'}</option>}
      {!known && value && <option value={value}>{value}</option>}
      <optgroup label="Common">
        {catalog.slice(0, 19).map((f) => (
          <option key={f.ref} value={f.ref}>
            {f.name}
          </option>
        ))}
      </optgroup>
      <optgroup label="All fields">
        {catalog.slice(19).map((f) => (
          <option key={f.ref} value={f.ref}>
            {f.name}
          </option>
        ))}
      </optgroup>
    </select>
  )
}

/** Value box with suggestions (types, states, people, iterations, macros); lists are comma-separated. */
function ValueInput({ clause, info, meta, list, onChange }: { clause: QueryClause; info: FieldInfo; meta?: Meta; list: boolean; onChange(v: string): void }) {
  const members = useTeamMembers().data
  const iterations = useIterations().data
  const defaults = useTeamDefaults().data
  const suggestions = useMemo(() => {
    const f = clause.field
    if (f === 'System.WorkItemType') return [...(meta?.types.keys() ?? [])].sort()
    if (f === 'System.State') return [...new Set([...(meta?.types.values() ?? [])].flatMap((t) => t.states.map((s) => s.name)))].sort()
    if (f === 'System.TeamProject') return ['@project']
    if (info.kind === 'identity') return ['@me', ...(members ?? []).map((m) => m.uniqueName ?? m.displayName).filter((x): x is string => !!x)]
    if (f === 'System.IterationPath')
      return ['@currentIteration', '@currentIteration - 1', '@currentIteration + 1', ...(iterations ?? []).map((i) => i.path)]
    if (f === 'System.AreaPath') return defaults?.areaPath ? [defaults.areaPath] : []
    if (info.kind === 'date') return ['@today', '@today - 1', '@today - 7', '@today - 14', '@today - 30', '@startOfWeek', '@startOfMonth', '@startOfYear']
    if (f === 'Microsoft.VSTS.Common.Priority') return ['1', '2', '3', '4']
    return []
  }, [clause.field, info.kind, meta, members, iterations, defaults])

  // For lists, offer suggestions after the last comma (prefix + option), skipping ones already chosen.
  const prefix = list ? clause.value.replace(/[^,]*$/, '').replace(/,\s*$/, ', ').replace(/^, $/, '') : ''
  const chosen = list ? new Set(clause.value.split(',').map((x) => x.trim())) : new Set<string>()
  const listId = `sugg-${clause.id}`
  return (
    <>
      <input
        value={clause.value}
        onChange={(e) => onChange(e.target.value)}
        list={suggestions.length ? listId : undefined}
        placeholder={list ? 'Values, separated by commas' : info.kind === 'date' ? 'e.g. @today - 7 or 2026-01-31' : 'Value'}
        className="h-7 min-w-0 flex-1 rounded-md border border-line bg-surface-2 px-2 text-[12.5px] outline-none select-text placeholder:text-faint focus:border-accent focus:bg-surface"
      />
      {suggestions.length > 0 && (
        <datalist id={listId}>
          {suggestions
            .filter((s) => !chosen.has(s))
            .map((s) => (
              <option key={s} value={prefix + s} />
            ))}
        </datalist>
      )}
    </>
  )
}

function Preview({ meta, query, stale }: { meta?: Meta; query: ReturnType<typeof useWiqlItems>; stale: boolean }) {
  const items = query.data?.items ?? []
  return (
    <aside className="flex w-[340px] shrink-0 flex-col border-l border-line bg-surface-2/40">
      <div className="flex items-center gap-2 px-4 pt-4 pb-2 text-[12px]">
        <Play size={12} className="text-faint" />
        <span className="font-semibold">Preview</span>
        <span className="flex-1" />
        {(query.isFetching || stale) && <Spinner size={12} />}
        {query.data && !query.isFetching && <span className="text-faint tabular-nums">{query.data.ids.length} results</span>}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {query.error ? (
          <div className="m-2 rounded-lg bg-red-500/10 p-3 text-[12px] text-red-700 select-text dark:text-red-300">{(query.error as Error).message}</div>
        ) : query.isPending && !query.isFetching ? (
          <div className="p-4 text-center text-[12px] text-faint">Add a condition to see matching items.</div>
        ) : items.length === 0 && query.data ? (
          <div className="p-4 text-center text-[12px] text-faint">No work items match.</div>
        ) : (
          items.slice(0, 50).map((w) => (
            <div key={w.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[12px]">
              <TypeIcon meta={meta} type={w.type} size={13} />
              <span className="font-mono text-[10.5px] text-faint tabular-nums">{w.id}</span>
              <span className="min-w-0 flex-1 truncate">{w.title}</span>
              <StatePill meta={meta} type={w.type} state={w.state} />
            </div>
          ))
        )}
      </div>
    </aside>
  )
}
