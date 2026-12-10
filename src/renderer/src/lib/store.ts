import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { Connection, WriteMode } from '@shared/ipc'

export type View = 'board' | 'backlog' | 'inbox' | 'repo' | 'query'
export type GroupBy = 'parent' | 'person' | 'none'
export type ThemePref = 'system' | 'light' | 'dark'

export interface Filters {
  text: string
  mine: boolean
  assignees: string[]
  types: string[]
  tags: string[]
}

export const emptyFilters: Filters = { text: '', mine: false, assignees: [], types: [], tags: [] }

/** Desktop notifications: `unset` until the user answers the first-run prompt. */
export type NotificationPref = 'unset' | 'on' | 'off'

/** One condition of a query built in the visual editor. */
export interface QueryClause {
  id: string
  /** How this clause joins the previous one (ignored on the first). */
  join: 'And' | 'Or'
  field: string
  op: string
  value: string
}

/** A stored work item query, shown as a custom view under Backlogs in the sidebar. */
export interface StoredQuery {
  id: string
  name: string
  /** Connection the query belongs to (`orgUrl|project|team`). */
  scope: string
  /** `builder`: WIQL is generated from `clauses`; `wiql`: the hand-written `wiql` is run. */
  mode: 'builder' | 'wiql'
  clauses: QueryClause[]
  orderBy: string
  orderDesc: boolean
  wiql: string
  /** Rows can be expanded to show their child items, like on a backlog. */
  includeChildren?: boolean
}

export const connectionScope = (c: Connection | null) => (c ? `${c.orgUrl}|${c.project}|${c.team}` : '')

export interface CreateRequest {
  type?: string
  parentId?: number
  iterationPath?: string
}

interface UiState {
  connection: Connection | null
  writeMode: WriteMode
  create: CreateRequest | null
  templatesOpen: boolean
  view: View
  iterationId: string | null
  drawerId: number | null
  /** Followed repository shown in the `repo` view. */
  repoId: string | null
  paletteOpen: boolean
  settingsOpen: boolean
  filters: Filters
  groupBy: GroupBy
  collapsed: Record<string, boolean>
  theme: ThemePref
  sidebarCollapsed: boolean
  backlogLevelId: string | null
  backlogShowParents: boolean
  backlogShowCompleted: boolean
  notifications: NotificationPref
  queries: StoredQuery[]
  /** Stored query shown in the `query` view. */
  queryId: string | null
  /** Query open in the editor dialog; `new` for a query not saved yet. */
  queryEditor: { id: string | 'new' } | null

  setConnection(c: Connection | null): void
  setWriteMode(m: WriteMode): void
  openCreate(r: CreateRequest | null): void
  setTemplatesOpen(open: boolean): void
  setView(v: View): void
  setIteration(id: string | null): void
  openItem(id: number | null): void
  setRepo(id: string): void
  setPaletteOpen(open: boolean): void
  setSettingsOpen(open: boolean): void
  setFilters(patch: Partial<Filters>): void
  clearFilters(): void
  setGroupBy(g: GroupBy): void
  toggleCollapsed(key: string): void
  setAllCollapsed(keys: string[], collapsed: boolean): void
  setTheme(t: ThemePref): void
  toggleSidebar(): void
  setBacklogLevel(id: string): void
  setBacklogShowParents(v: boolean): void
  setBacklogShowCompleted(v: boolean): void
  setNotifications(p: NotificationPref): void
  openQuery(id: string): void
  editQuery(id: string | 'new' | null): void
  /** Inserts or replaces the query (matched by id) and opens it. */
  saveQuery(q: StoredQuery): void
  deleteQuery(id: string): void
}

export const useUi = create<UiState>()(
  persist(
    (set) => ({
      connection: null,
      writeMode: 'off',
      create: null,
      templatesOpen: false,
      view: 'board',
      iterationId: null,
      drawerId: null,
      repoId: null,
      paletteOpen: false,
      settingsOpen: false,
      filters: emptyFilters,
      groupBy: 'parent',
      collapsed: {},
      theme: 'system',
      sidebarCollapsed: false,
      backlogLevelId: null,
      backlogShowParents: false,
      backlogShowCompleted: false,
      notifications: 'unset',
      queries: [],
      queryId: null,
      queryEditor: null,

      setConnection: (connection) => set({ connection, iterationId: null, backlogLevelId: null, filters: emptyFilters }),
      setWriteMode: (writeMode) => set({ writeMode }),
      openCreate: (create) => set({ create }),
      setTemplatesOpen: (templatesOpen) => set({ templatesOpen }),
      setView: (view) => set({ view }),
      setIteration: (iterationId) => set({ iterationId, view: 'board' }),
      openItem: (drawerId) => set({ drawerId }),
      setRepo: (repoId) => set({ repoId, view: 'repo' }),
      setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
      setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
      setFilters: (patch) => set((s) => ({ filters: { ...s.filters, ...patch } })),
      clearFilters: () => set({ filters: emptyFilters }),
      setGroupBy: (groupBy) => set({ groupBy }),
      toggleCollapsed: (key) => set((s) => ({ collapsed: { ...s.collapsed, [key]: !s.collapsed[key] } })),
      setAllCollapsed: (keys, value) =>
        set((s) => ({ collapsed: { ...s.collapsed, ...Object.fromEntries(keys.map((k) => [k, value])) } })),
      setTheme: (theme) => set({ theme }),
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setBacklogLevel: (backlogLevelId) => set({ backlogLevelId, view: 'backlog' }),
      setBacklogShowParents: (backlogShowParents) => set({ backlogShowParents }),
      setBacklogShowCompleted: (backlogShowCompleted) => set({ backlogShowCompleted }),
      setNotifications: (notifications) => set({ notifications }),
      openQuery: (queryId) => set({ queryId, view: 'query' }),
      editQuery: (id) => set({ queryEditor: id ? { id } : null }),
      saveQuery: (q) =>
        set((s) => ({
          queries: s.queries.some((x) => x.id === q.id) ? s.queries.map((x) => (x.id === q.id ? q : x)) : [...s.queries, q],
          queryId: q.id,
          view: 'query',
          queryEditor: null
        })),
      deleteQuery: (id) =>
        set((s) => ({
          queries: s.queries.filter((q) => q.id !== id),
          ...(s.queryId === id ? { queryId: null, view: s.view === 'query' ? 'backlog' : s.view } : {})
        }))
    }),
    {
      name: 'ado-board-ui',
      storage: createJSONStorage(() => localStorage),
      // Only view preferences persist; the connection always comes from the main process.
      partialize: (s) => ({
        view: s.view,
        repoId: s.repoId,
        groupBy: s.groupBy,
        theme: s.theme,
        sidebarCollapsed: s.sidebarCollapsed,
        collapsed: s.collapsed,
        backlogShowParents: s.backlogShowParents,
        backlogShowCompleted: s.backlogShowCompleted,
        notifications: s.notifications,
        queries: s.queries,
        queryId: s.queryId
      })
    }
  )
)

export const isFiltering = (f: Filters) =>
  !!f.text || f.mine || f.assignees.length > 0 || f.types.length > 0 || f.tags.length > 0

export const useCanEdit = () => useUi((s) => s.writeMode !== 'off')
