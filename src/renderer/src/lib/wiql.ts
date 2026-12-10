import type { Meta } from './model'
import type { QueryClause, StoredQuery } from './store'

export interface FieldInfo {
  ref: string
  name: string
  kind: 'string' | 'number' | 'date' | 'identity' | 'path' | 'tags' | 'bool'
}

/** Fields offered first in the editor, with how their values are written. */
const COMMON: FieldInfo[] = [
  { ref: 'System.WorkItemType', name: 'Work Item Type', kind: 'string' },
  { ref: 'System.State', name: 'State', kind: 'string' },
  { ref: 'System.AssignedTo', name: 'Assigned To', kind: 'identity' },
  { ref: 'System.Title', name: 'Title', kind: 'string' },
  { ref: 'System.Tags', name: 'Tags', kind: 'tags' },
  { ref: 'System.IterationPath', name: 'Iteration Path', kind: 'path' },
  { ref: 'System.AreaPath', name: 'Area Path', kind: 'path' },
  { ref: 'System.Id', name: 'ID', kind: 'number' },
  { ref: 'System.Parent', name: 'Parent', kind: 'number' },
  { ref: 'System.TeamProject', name: 'Team Project', kind: 'string' },
  { ref: 'System.CreatedBy', name: 'Created By', kind: 'identity' },
  { ref: 'System.ChangedBy', name: 'Changed By', kind: 'identity' },
  { ref: 'System.CreatedDate', name: 'Created Date', kind: 'date' },
  { ref: 'System.ChangedDate', name: 'Changed Date', kind: 'date' },
  { ref: 'Microsoft.VSTS.Common.Priority', name: 'Priority', kind: 'number' },
  { ref: 'Microsoft.VSTS.Common.ClosedDate', name: 'Closed Date', kind: 'date' },
  { ref: 'Microsoft.VSTS.Common.ValueArea', name: 'Value Area', kind: 'string' },
  { ref: 'System.Reason', name: 'Reason', kind: 'string' },
  { ref: 'System.Description', name: 'Description', kind: 'string' }
]

const NUMERIC = /(Effort|StoryPoints|Size|Priority|Work|Rank|Order|Severity|Value|Risk|Id)$/i
const DATE = /Date$/i

/** Common fields first, then every other field the project's work item types know. */
export function fieldCatalog(meta?: Meta): FieldInfo[] {
  const out = new Map(COMMON.map((f) => [f.ref, f]))
  for (const t of meta?.types.values() ?? []) {
    for (const f of t.fields ?? []) {
      if (out.has(f.referenceName)) continue
      const kind = DATE.test(f.referenceName) ? 'date' : NUMERIC.test(f.referenceName) ? 'number' : 'string'
      out.set(f.referenceName, { ref: f.referenceName, name: f.name, kind })
    }
  }
  const [common, rest] = [[...out.values()].slice(0, COMMON.length), [...out.values()].slice(COMMON.length)]
  return [...common, ...rest.sort((a, b) => a.name.localeCompare(b.name))]
}

export const fieldInfo = (catalog: FieldInfo[], ref: string): FieldInfo =>
  catalog.find((f) => f.ref === ref) ?? { ref, name: ref, kind: DATE.test(ref) ? 'date' : 'string' }

export interface OpInfo {
  op: string
  label: string
  /** Value shape: none, single, or a comma-separated list. */
  arity: 0 | 1 | 'list'
}

const OPS: Record<string, OpInfo> = {
  '=': { op: '=', label: '=', arity: 1 },
  '<>': { op: '<>', label: '≠', arity: 1 },
  '>': { op: '>', label: '>', arity: 1 },
  '<': { op: '<', label: '<', arity: 1 },
  '>=': { op: '>=', label: '≥', arity: 1 },
  '<=': { op: '<=', label: '≤', arity: 1 },
  CONTAINS: { op: 'CONTAINS', label: 'contains', arity: 1 },
  'NOT CONTAINS': { op: 'NOT CONTAINS', label: 'does not contain', arity: 1 },
  'CONTAINS WORDS': { op: 'CONTAINS WORDS', label: 'contains words', arity: 1 },
  'NOT CONTAINS WORDS': { op: 'NOT CONTAINS WORDS', label: 'does not contain words', arity: 1 },
  IN: { op: 'IN', label: 'in', arity: 'list' },
  'NOT IN': { op: 'NOT IN', label: 'not in', arity: 'list' },
  UNDER: { op: 'UNDER', label: 'under', arity: 1 },
  'NOT UNDER': { op: 'NOT UNDER', label: 'not under', arity: 1 },
  EVER: { op: 'EVER', label: 'was ever', arity: 1 },
  'IS EMPTY': { op: "= ''", label: 'is empty', arity: 0 },
  'IS NOT EMPTY': { op: "<> ''", label: 'is not empty', arity: 0 }
}

export function operatorsFor(kind: FieldInfo['kind']): OpInfo[] {
  const k = (...keys: string[]) => keys.map((x) => ({ ...OPS[x], op: x }))
  switch (kind) {
    case 'number':
    case 'date':
      return k('=', '<>', '>', '<', '>=', '<=', 'IN', 'NOT IN', 'IS EMPTY', 'IS NOT EMPTY')
    case 'path':
      return k('UNDER', 'NOT UNDER', '=', '<>', 'IN', 'NOT IN')
    case 'tags':
      return k('CONTAINS', 'NOT CONTAINS', 'IS EMPTY', 'IS NOT EMPTY')
    case 'identity':
      return k('=', '<>', 'IN', 'NOT IN', 'EVER', 'IS EMPTY', 'IS NOT EMPTY')
    default:
      return k('=', '<>', 'IN', 'NOT IN', 'CONTAINS', 'NOT CONTAINS', 'CONTAINS WORDS', 'NOT CONTAINS WORDS', 'EVER', 'IS EMPTY', 'IS NOT EMPTY')
  }
}

export const opArity = (op: string) => OPS[op]?.arity ?? 1

/** Macros (`@me`, `@today - 7`, …) and numbers are written bare; everything else is quoted. */
function literal(v: string, kind: FieldInfo['kind']) {
  const t = v.trim()
  if (t.startsWith('@')) return t
  if (kind === 'number' && /^-?\d+(\.\d+)?$/.test(t)) return t
  return `'${t.replace(/'/g, "''")}'`
}

function clauseWiql(c: QueryClause, catalog: FieldInfo[]): string | null {
  if (!c.field) return null
  const kind = fieldInfo(catalog, c.field).kind
  const arity = opArity(c.op)
  if (arity === 0) return `[${c.field}] ${OPS[c.op].op}`
  if (arity === 'list') {
    const items = c.value.split(',').map((x) => x.trim()).filter(Boolean)
    if (!items.length) return null
    return `[${c.field}] ${c.op} (${items.map((x) => literal(x, kind)).join(', ')})`
  }
  if (!c.value.trim()) return null
  return `[${c.field}] ${c.op} ${literal(c.value, kind)}`
}

/** WIQL for a builder query; clauses without a value are skipped. */
export function buildWiql(q: Pick<StoredQuery, 'clauses' | 'orderBy' | 'orderDesc'>, catalog: FieldInfo[]): string {
  const parts: string[] = []
  for (const c of q.clauses) {
    const w = clauseWiql(c, catalog)
    if (!w) continue
    parts.push(parts.length ? `${c.join.toUpperCase()} ${w}` : w)
  }
  const where = parts.length ? `\nWHERE ${parts.join('\n  ')}` : ''
  const order = q.orderBy ? `\nORDER BY [${q.orderBy}] ${q.orderDesc ? 'DESC' : 'ASC'}` : ''
  return `SELECT [System.Id]\nFROM WorkItems${where}${order}`
}

export const queryWiql = (q: StoredQuery, catalog: FieldInfo[]) => (q.mode === 'wiql' ? q.wiql : buildWiql(q, catalog))

let n = 0
export const newClause = (patch: Partial<QueryClause> = {}): QueryClause => ({
  id: `${Date.now().toString(36)}-${n++}`,
  join: 'And',
  field: '',
  op: '=',
  value: '',
  ...patch
})
