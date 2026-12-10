// In-memory fake Azure DevOps for development and testing (`ADO_BOARD_MOCK=1`). Nothing leaves the
// machine: requests are answered from the fixtures below, writes only change memory.
import type { AdoRequest, AdoResult, Connection } from '@shared/ipc'

export const isMock = () => process.env.ADO_BOARD_MOCK === '1'

export const MOCK_CONNECTION: Connection = { orgUrl: 'https://dev.azure.com/mock-org', project: 'Mock Project', team: 'Mock Team' }

const ME = { id: 'u-me', displayName: 'Mock User', uniqueName: 'mock.user@example.com' }
const PEOPLE = [
  ME,
  { id: 'u-ada', displayName: 'Ada Lovelace', uniqueName: 'ada@example.com' },
  { id: 'u-alan', displayName: 'Alan Turing', uniqueName: 'alan@example.com' },
  { id: 'u-grace', displayName: 'Grace Hopper', uniqueName: 'grace@example.com' }
]

const st = (name: string, color: string, category: string) => ({ name, color, category })
const STATES = [st('New', 'b2b2b2', 'Proposed'), st('Active', '007acc', 'InProgress'), st('Resolved', 'ff9d00', 'Resolved'), st('Closed', '339933', 'Completed'), st('Removed', 'ffffff', 'Removed')]
const TASK_STATES = [st('New', 'b2b2b2', 'Proposed'), st('Active', '007acc', 'InProgress'), st('Closed', '339933', 'Completed'), st('Removed', 'ffffff', 'Removed')]
const typeFields = (extra: { referenceName: string; name: string }[] = []) => [
  { referenceName: 'System.Title', name: 'Title', alwaysRequired: true },
  { referenceName: 'System.State', name: 'State' },
  { referenceName: 'System.AssignedTo', name: 'Assigned To' },
  { referenceName: 'System.Tags', name: 'Tags' },
  { referenceName: 'System.Description', name: 'Description' },
  { referenceName: 'Microsoft.VSTS.Common.Priority', name: 'Priority' },
  { referenceName: 'Microsoft.VSTS.Common.BacklogPriority', name: 'Backlog Priority' },
  ...extra
]
const TYPES = [
  { name: 'Epic', color: 'FF7B00', icon: { id: 'icon_crown' }, states: STATES, fields: typeFields([{ referenceName: 'Microsoft.VSTS.Scheduling.Effort', name: 'Effort' }]) },
  { name: 'Feature', color: '773B93', icon: { id: 'icon_trophy' }, states: STATES, fields: typeFields([{ referenceName: 'Microsoft.VSTS.Scheduling.Effort', name: 'Effort' }]) },
  { name: 'User Story', color: '009CCC', icon: { id: 'icon_book' }, states: STATES, fields: typeFields([{ referenceName: 'Microsoft.VSTS.Scheduling.StoryPoints', name: 'Story Points' }]) },
  { name: 'Bug', color: 'CC293D', icon: { id: 'icon_insect' }, states: STATES, fields: typeFields([{ referenceName: 'Microsoft.VSTS.Scheduling.StoryPoints', name: 'Story Points' }]) },
  { name: 'Task', color: 'F2CB1D', icon: { id: 'icon_clipboard' }, states: TASK_STATES, fields: typeFields([{ referenceName: 'Microsoft.VSTS.Scheduling.RemainingWork', name: 'Remaining Work' }]) }
]
const level = (id: string, name: string, rank: number, types: string[]) => ({
  id,
  name,
  rank,
  color: '777777',
  workItemTypes: types.map((name) => ({ name })),
  defaultWorkItemType: { name: types[0] }
})
const BACKLOG_CONFIG = {
  portfolioBacklogs: [level('Microsoft.EpicCategory', 'Epics', 3, ['Epic']), level('Microsoft.FeatureCategory', 'Features', 2, ['Feature'])],
  requirementBacklog: level('Microsoft.RequirementCategory', 'Stories', 1, ['User Story', 'Bug']),
  taskBacklog: level('Microsoft.TaskCategory', 'Tasks', 0, ['Task']),
  bugsBehavior: 'asRequirements',
  backlogFields: {
    typeFields: { Order: 'Microsoft.VSTS.Common.BacklogPriority', Effort: 'Microsoft.VSTS.Scheduling.StoryPoints', RemainingWork: 'Microsoft.VSTS.Scheduling.RemainingWork' }
  }
}

const day = 86_400_000
const now = Date.now()
const iso = (offsetDays: number) => new Date(now + offsetDays * day).toISOString()
const ITERATIONS = [-3, -2, -1, 0, 1, 2].map((n) => ({
  id: `it-${n + 3}`,
  name: `Sprint ${n + 40}`,
  path: `Mock Project\\Sprint ${n + 40}`,
  attributes: { startDate: iso(n * 14 - 5), finishDate: iso(n * 14 + 8), timeFrame: n < 0 ? 'past' : n === 0 ? 'current' : 'future' }
}))
const CURRENT = ITERATIONS[3]

interface Item {
  id: number
  rev: number
  fields: Record<string, unknown>
}

const items: Item[] = []
function add(type: string, title: string, f: { parent?: number; state?: string; who?: number; it?: number; tags?: string; pts?: number; prio?: number; changed?: number; createdBy?: number }) {
  const id = 1000 + items.length
  items.push({
    id,
    rev: 3,
    fields: {
      'System.Id': id,
      'System.TeamProject': MOCK_CONNECTION.project,
      'System.WorkItemType': type,
      'System.Title': title,
      'System.State': f.state ?? 'New',
      'System.Reason': 'New',
      ...(f.who !== undefined ? { 'System.AssignedTo': PEOPLE[f.who] } : {}),
      'System.Tags': f.tags ?? '',
      ...(f.parent ? { 'System.Parent': f.parent } : {}),
      'System.IterationPath': f.it !== undefined ? ITERATIONS[f.it].path : MOCK_CONNECTION.project,
      'System.AreaPath': MOCK_CONNECTION.project,
      'System.CreatedBy': PEOPLE[f.createdBy ?? 1],
      'System.ChangedBy': PEOPLE[f.who ?? 0],
      'System.CreatedDate': iso(-60 + (id % 20)),
      'System.ChangedDate': iso(-(f.changed ?? id % 9)),
      'Microsoft.VSTS.Common.Priority': f.prio ?? 2,
      'Microsoft.VSTS.Common.BacklogPriority': id * 10,
      ...(f.pts !== undefined ? { 'Microsoft.VSTS.Scheduling.StoryPoints': f.pts } : {}),
      'System.Description': `<p>Mock description for <b>${title}</b>.</p>`
    }
  })
  return id
}
const e1 = add('Epic', 'Grid model ingestion', { state: 'Active', who: 1 })
const e2 = add('Epic', 'Operator UX overhaul', { who: 2 })
const f1 = add('Feature', 'CGMES import pipeline', { parent: e1, state: 'Active', who: 1, tags: 'backend' })
const f2 = add('Feature', 'Validation reports', { parent: e1, who: 0, tags: 'backend; reporting' })
const f3 = add('Feature', 'Dark mode', { parent: e2, state: 'Closed', who: 2, tags: 'ui', changed: 40 })
const f4 = add('Feature', 'Keyboard navigation', { parent: e2, who: 0, tags: 'ui; a11y' })
add('User Story', 'Parse EQ profile', { parent: f1, state: 'Active', who: 0, it: 3, pts: 5, tags: 'backend' })
add('User Story', 'Parse TP profile', { parent: f1, who: 1, it: 3, pts: 3 })
add('Bug', 'Import fails on empty SSH file', { parent: f1, state: 'Active', who: 0, it: 3, pts: 2, prio: 1, tags: 'backend; urgent', createdBy: 0 })
add('User Story', 'Report as PDF', { parent: f2, who: 3, it: 4, pts: 8, tags: 'reporting' })
add('User Story', 'Report email digest', { parent: f2, it: 4, pts: 5, createdBy: 0 })
add('User Story', 'Theme toggle', { parent: f3, state: 'Closed', who: 2, it: 1, pts: 3, changed: 35 })
add('User Story', 'Focus rings everywhere', { parent: f4, state: 'Resolved', who: 0, it: 3, pts: 2, tags: 'a11y' })
add('Bug', 'Tab order broken in drawer', { parent: f4, who: 3, it: 3, pts: 1, prio: 1, tags: 'a11y; ui', changed: 45 })
add('User Story', 'Unparented spike: Kafka retries', { who: 1, pts: 3, changed: 50 })
add('Task', 'Write EQ parser tests', { parent: 1006, state: 'Active', who: 0, it: 3 })

/** Parent/child links derived from System.Parent; the index is what `/relations/{i}` refers to. */
function relationsOf(w: Item) {
  const children = items.filter((x) => x.fields['System.Parent'] === w.id)
  return [
    ...children.map((c) => ({ rel: 'System.LinkTypes.Hierarchy-Forward', url: `https://mock/_apis/wit/workItems/${c.id}`, attributes: {} })),
    ...(w.fields['System.Parent'] ? [{ rel: 'System.LinkTypes.Hierarchy-Reverse', url: `https://mock/_apis/wit/workItems/${w.fields['System.Parent']}`, attributes: {} }] : [])
  ]
}

const ok = <T>(data: T): AdoResult<T> => ({ ok: true, data })
const fail = (status: number, message: string): AdoResult => ({ ok: false, status, message })
const list = <T>(value: T[]) => ok({ value, count: value.length })
const byId = (id: number) => items.find((w) => w.id === id)

// ---- tiny WIQL evaluator: SELECT … FROM WorkItems [WHERE c (AND|OR c)*] [ORDER BY [f] [ASC|DESC]] ----

type Token = { t: 'field' | 'str' | 'num' | 'word' | 'punct' | 'macro'; v: string }

function tokenize(q: string): Token[] {
  const out: Token[] = []
  const re = /\s*(?:\[([^\]]+)\]|'((?:[^']|'')*)'|(@[A-Za-z]+(?:\s*[+-]\s*\d+)?)|(-?\d+(?:\.\d+)?)|(<>|>=|<=|=|<|>|\(|\)|,)|([A-Za-z]+))/y
  let m: RegExpExecArray | null
  re.lastIndex = 0
  while (re.lastIndex < q.length && (m = re.exec(q))) {
    if (m[1] !== undefined) out.push({ t: 'field', v: m[1] })
    else if (m[2] !== undefined) out.push({ t: 'str', v: m[2].replace(/''/g, "'") })
    else if (m[3] !== undefined) out.push({ t: 'macro', v: m[3].replace(/\s+/g, '') })
    else if (m[4] !== undefined) out.push({ t: 'num', v: m[4] })
    else if (m[5] !== undefined) out.push({ t: 'punct', v: m[5] })
    else if (m[6] !== undefined) out.push({ t: 'word', v: m[6].toUpperCase() })
    if (/^\s*$/.test(q.slice(re.lastIndex))) break
  }
  if (q.slice(re.lastIndex).trim()) throw new Error(`TF51006: The query statement is invalid near "${q.slice(re.lastIndex).trim().slice(0, 20)}".`)
  return out
}

function macro(v: string): unknown {
  const m = /^@(\w+)([+-]\d+)?$/.exec(v)
  if (!m) throw new Error(`Unknown macro ${v}`)
  const [, name, off] = m
  const n = Number(off ?? 0)
  switch (name.toLowerCase()) {
    case 'me':
      return ME.uniqueName
    case 'project':
      return MOCK_CONNECTION.project
    case 'today':
      return new Date(new Date(now).setHours(0, 0, 0, 0) + n * day).toISOString()
    case 'startofweek':
    case 'startofmonth':
    case 'startofyear':
      return iso(name.toLowerCase() === 'startofweek' ? -7 : name.toLowerCase() === 'startofmonth' ? -30 : -365)
    case 'currentiteration':
      return ITERATIONS[3 + n]?.path ?? CURRENT.path
    default:
      throw new Error(`TF51011: The macro @${name} is not supported by this mock.`)
  }
}

const norm = (v: unknown): string =>
  v && typeof v === 'object' ? `${(v as { displayName?: string }).displayName ?? ''}|${(v as { uniqueName?: string }).uniqueName ?? ''}`.toLowerCase() : String(v ?? '').toLowerCase()

function compare(fieldVal: unknown, op: string, val: unknown, field: string): boolean {
  const a = norm(fieldVal)
  const b = norm(val)
  const isIdentity = fieldVal && typeof fieldVal === 'object'
  const eq = () => (isIdentity ? b !== '' && a.split('|').includes(b) : a === b)
  const isDate = /Date$/.test(field)
  const num = (x: unknown) => (isDate ? Date.parse(String(x)) : Number(x))
  switch (op) {
    case '=':
    case 'EVER':
      return val === '' ? fieldVal === undefined || fieldVal === '' : eq()
    case '<>':
      return val === '' ? !(fieldVal === undefined || fieldVal === '') : !eq()
    case '>':
      return num(fieldVal) > num(val)
    case '<':
      return num(fieldVal) < num(val)
    case '>=':
      return num(fieldVal) >= num(val)
    case '<=':
      return num(fieldVal) <= num(val)
    case 'CONTAINS':
    case 'CONTAINS WORDS':
      return field === 'System.Tags' ? a.split(';').map((s) => s.trim()).includes(b) : a.includes(b)
    case 'NOT CONTAINS':
    case 'NOT CONTAINS WORDS':
      return !compare(fieldVal, 'CONTAINS', val, field)
    case 'UNDER':
      return a === b || a.startsWith(`${b}\\`)
    case 'NOT UNDER':
      return !compare(fieldVal, 'UNDER', val, field)
    default:
      throw new Error(`Operator ${op} is not supported by this mock.`)
  }
}

function runWiql(query: string, top: number): AdoResult {
  let tokens: Token[]
  try {
    tokens = tokenize(query)
  } catch (e) {
    return fail(400, (e as Error).message)
  }
  let i = 0
  const peek = () => tokens[i]
  const word = (w: string) => peek()?.t === 'word' && peek().v === w && (i++, true)
  const expect = (w: string) => {
    if (!word(w)) throw new Error(`TF51005: Expected ${w} near token ${i}.`)
  }
  const value = (): unknown => {
    const t = tokens[i++]
    if (!t) throw new Error('TF51005: Missing value.')
    if (t.t === 'str') return t.v
    if (t.t === 'num') return Number(t.v)
    if (t.t === 'macro') return macro(t.v)
    throw new Error(`TF51005: Unexpected "${t.v}".`)
  }
  try {
    expect('SELECT')
    while (peek() && !(peek().t === 'word' && peek().v === 'FROM')) i++
    expect('FROM')
    if (!word('WORKITEMS')) throw new Error('TF51005: This mock only supports FROM WorkItems.')
    type Cond = (w: Item) => boolean
    const groups: Cond[][] = [[]]
    if (word('WHERE')) {
      do {
        const f = tokens[i++]
        if (f?.t !== 'field') throw new Error('TF51005: Expected a [Field] reference.')
        let op = ''
        if (peek()?.t === 'punct') op = tokens[i++].v
        else if (word('NOT')) op = `NOT ${tokens[i++].v}`
        else op = tokens[i++]?.v ?? ''
        if (op === 'CONTAINS' && word('WORDS')) op = 'CONTAINS WORDS'
        if (op === 'NOT CONTAINS' && word('WORDS')) op = 'NOT CONTAINS WORDS'
        let cond: Cond
        if (op === 'IN' || op === 'NOT IN') {
          if (tokens[i++]?.v !== '(') throw new Error('TF51005: Expected ( after IN.')
          const vals: unknown[] = []
          do vals.push(value())
          while (tokens[i]?.v === ',' && ++i)
          if (tokens[i++]?.v !== ')') throw new Error('TF51005: Expected ).')
          const hit = (w: Item) => vals.some((v) => compare(w.fields[f.v], '=', v, f.v))
          cond = op === 'IN' ? hit : (w) => !hit(w)
        } else {
          const v = value()
          cond = (w) => compare(w.fields[f.v], op, v, f.v)
        }
        groups[groups.length - 1].push(cond)
        if (word('AND')) continue
        if (word('OR')) {
          groups.push([])
          continue
        }
        break
      } while (i < tokens.length)
    }
    let order: { field: string; desc: boolean } | null = null
    if (word('ORDER')) {
      expect('BY')
      const f = tokens[i++]
      if (f?.t !== 'field') throw new Error('TF51005: Expected a [Field] after ORDER BY.')
      order = { field: f.v, desc: word('DESC') ? true : (word('ASC'), false) }
    }
    if (i < tokens.length) throw new Error(`TF51005: Unexpected "${tokens[i].v}". (This mock supports AND/OR without parentheses.)`)
    let hits = items.filter((w) => groups.some((g) => g.every((c) => c(w))))
    if (order) {
      const o = order
      hits = [...hits].sort((a, b) => {
        const x = a.fields[o.field]
        const y = b.fields[o.field]
        const r = typeof x === 'number' && typeof y === 'number' ? x - y : norm(x).localeCompare(norm(y))
        return o.desc ? -r : r
      })
    }
    return ok({ queryType: 'flat', workItems: hits.slice(0, top).map((w) => ({ id: w.id })) })
  } catch (e) {
    return fail(400, (e as Error).message)
  }
}

// ---- router ---------------------------------------------------------------------------

export async function mockRequest(req: AdoRequest): Promise<AdoResult> {
  await new Promise((r) => setTimeout(r, 120)) // feel like a network
  const method = req.method ?? 'GET'
  const p = decodeURIComponent(req.path)
  const body = req.body as Record<string, unknown> | undefined
  let m: RegExpExecArray | null

  if (p === '/_apis/connectionData') return ok({ authenticatedUser: { id: ME.id, providerDisplayName: ME.displayName } })
  if (p === '/_apis/projects') return list([{ id: 'p1', name: MOCK_CONNECTION.project }])
  if (/^\/_apis\/projects\/[^/]+\/teams$/.test(p)) return list([{ id: 't1', name: MOCK_CONNECTION.team }])
  if (/\/teams\/[^/]+\/members$/.test(p)) return list(PEOPLE.map((identity) => ({ identity })))
  if (p === '/_apis/identities') return list(PEOPLE.map((x) => ({ id: x.id, providerDisplayName: x.displayName, properties: {} })))
  if (p.endsWith('/_apis/wit/workitemtypes')) return list(TYPES)
  if ((m = /\/_apis\/wit\/workitemtypes\/([^/]+)\/fields\/([^/]+)$/.exec(p))) {
    const values = m[2] === 'System.State' ? (TYPES.find((t) => t.name === m![1])?.states ?? []).map((s) => s.name) : []
    return ok({ allowedValues: values })
  }
  if (p.endsWith('/_apis/wit/fields')) return list([...new Set(TYPES.flatMap((t) => t.fields.map((f) => f.referenceName)))].concat(['System.Id', 'System.WorkItemType', 'System.Parent', 'System.IterationPath', 'System.AreaPath', 'System.ChangedDate', 'System.CreatedDate', 'Microsoft.VSTS.Scheduling.CompletedWork']).map((referenceName) => ({ referenceName })))
  if (p.endsWith('/_apis/work/backlogconfiguration')) return ok(BACKLOG_CONFIG)
  if (p.endsWith('/_apis/work/teamsettings/iterations')) return list(ITERATIONS)
  if ((m = /\/_apis\/work\/teamsettings\/iterations\/([^/]+)\/workitems$/.exec(p))) {
    const it = ITERATIONS.find((x) => x.id === m![1])
    return ok({ workItemRelations: items.filter((w) => w.fields['System.IterationPath'] === it?.path).map((w) => ({ target: { id: w.id } })) })
  }
  if (p.endsWith('/_apis/work/teamsettings/teamfieldvalues')) return ok({ defaultValue: MOCK_CONNECTION.project, field: { referenceName: 'System.AreaPath' } })
  if (p.endsWith('/_apis/work/teamsettings')) return ok({ backlogIteration: { name: MOCK_CONNECTION.project, path: MOCK_CONNECTION.project } })
  if (p.endsWith('/_apis/work/taskboardcolumns')) return ok({ columns: [], isCustomized: false })
  if (/\/_apis\/work\/taskboardworkitems\//.test(p)) return list([])
  if ((m = /\/_apis\/work\/backlogs\/([^/]+)\/workItems$/.exec(p))) {
    const lvl = [...BACKLOG_CONFIG.portfolioBacklogs, BACKLOG_CONFIG.requirementBacklog].find((l) => l.id === m![1])
    const types = new Set(lvl?.workItemTypes.map((t) => t.name))
    const open = items.filter((w) => types.has(w.fields['System.WorkItemType'] as string) && w.fields['System.State'] !== 'Removed')
    return ok({ workItems: open.map((w) => ({ target: { id: w.id } })) })
  }
  if (p.endsWith('/_apis/wit/workitemsbatch') && method === 'POST') {
    const ids = (body?.ids as number[]) ?? []
    return list(ids.map((id) => byId(id) ?? null))
  }
  if (p.endsWith('/_apis/wit/wiql') && method === 'POST') return runWiql(String(body?.query ?? ''), Number(req.query?.$top ?? 20000))
  if ((m = /\/_apis\/wit\/workItems\/(\d+)\/comments$/i.exec(p))) {
    if (method === 'POST') return ok({ id: Date.now(), text: body?.text, format: 'markdown', createdBy: ME, createdDate: new Date().toISOString() })
    return ok({ comments: [] })
  }
  if ((m = /\/_apis\/wit\/workItems\/(\d+)\/updates$/i.exec(p))) return list([])
  if ((m = /\/_apis\/wit\/workitems\/(\d+)$/i.exec(p))) {
    const w = byId(Number(m[1]))
    if (!w) return fail(404, `TF401232: Work item ${m[1]} does not exist.`)
    if (method === 'PATCH') {
      const ops = (req.body as { op: string; path: string; value?: unknown }[]) ?? []
      // Validate everything first so a failing request changes nothing (like ADO).
      const next = { ...w.fields }
      const rels = relationsOf(w)
      for (const op of ops) {
        if (op.op === 'test' && op.path === '/rev' && op.value !== w.rev) return fail(412, `TF26071: This work item has been changed by someone else since you opened it.`)
        if (op.path.startsWith('/fields/')) {
          const f = op.path.slice(8)
          if (op.op === 'remove') delete next[f]
          else next[f] = op.value
        } else if (op.path.startsWith('/relations/')) {
          if (op.op === 'remove') {
            const r = rels[Number(op.path.slice(11))]
            if (!r) return fail(400, `Relation ${op.path} does not exist.`)
            if (r.rel === 'System.LinkTypes.Hierarchy-Reverse') delete next['System.Parent']
            else return fail(400, 'This mock only removes parent links.')
          } else {
            const v = op.value as { rel: string; url: string }
            const target = Number(v.url.split('/').pop())
            if (!byId(target)) return fail(400, `TF401232: Work item ${target} does not exist.`)
            if (v.rel !== 'System.LinkTypes.Hierarchy-Reverse') return fail(400, 'This mock only adds parent links.')
            if (next['System.Parent'] !== undefined) return fail(400, `TF201036: Work item ${w.id} already has a parent.`)
            for (let p: number | undefined = target; p !== undefined; p = byId(p)?.fields['System.Parent'] as number | undefined) {
              if (p === w.id) return fail(400, `TF201036: You cannot add a Child link between work items ${target} and ${w.id} because a work item cannot be a descendant of itself.`)
            }
            next['System.Parent'] = target
          }
        }
      }
      w.fields = next
      w.rev++
      w.fields['System.ChangedDate'] = new Date().toISOString()
      return ok(w)
    }
    return ok({ ...w, relations: relationsOf(w) })
  }
  if ((m = /\/_apis\/wit\/workitems\/\$(.+)$/i.exec(p)) && method === 'POST') {
    const fields: Record<string, unknown> = {}
    for (const op of (req.body as { path: string; value?: unknown }[]) ?? []) if (op.path.startsWith('/fields/')) fields[op.path.slice(8)] = op.value
    const id = add(m[1], String(fields['System.Title'] ?? 'Untitled'), {})
    Object.assign(byId(id)!.fields, fields)
    return ok(byId(id))
  }
  if (p.endsWith('/_apis/work/workitemsorder')) {
    const ids = (body?.ids as number[]) ?? []
    return list(ids.map((id) => ({ id, order: 0 })))
  }
  if (p.includes('/_apis/git/')) return list([])
  return list([])
}
