import { useMemo } from 'react'
import { ListFilter, Pencil, RefreshCw } from 'lucide-react'
import { FilterBar } from '@/components/FilterBar'
import { Avatar, Button, EmptyState, Skeleton, StatePill, Tag, TypeIcon } from '@/components/ui'
import { matchesFilters } from '@/lib/model'
import { useIterations, useMe, useMeta, useWiqlItems } from '@/lib/queries'
import { isFiltering, useUi } from '@/lib/store'
import { cn, fmtNum, sum } from '@/lib/utils'
import { fieldCatalog, queryWiql } from '@/lib/wiql'
import { GRID, Row } from './Backlog'

/** Results of a stored query (custom view). */
export function QueryView() {
  const ui = useUi()
  const meta = useMeta()
  const me = useMe().data
  const iterations = useIterations().data
  const query = ui.queries.find((q) => q.id === ui.queryId)
  const wiql = useMemo(() => (query ? queryWiql(query, fieldCatalog(meta.data)) : null), [query, meta.data])
  const result = useWiqlItems(wiql, meta.data)

  const visible = useMemo(() => (result.data?.items ?? []).filter((w) => matchesFilters(w, ui.filters, me?.id)), [result.data, ui.filters, me?.id])
  const effort = sum(visible.map((w) => w.effort))

  if (!query) return <EmptyState icon={<ListFilter size={28} />} title="This view no longer exists" />

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-end gap-4 px-5 pt-4 pb-3">
        <div className="min-w-0">
          <div className="text-[12px] text-faint">Custom view</div>
          <h1 className="mt-1 flex items-center gap-2 text-[20px] font-semibold tracking-tight">
            <ListFilter size={18} className="text-accent" />
            <span className="truncate">{query.name}</span>
          </h1>
        </div>
        <div className="flex-1" />
        {result.data && (
          <div className="pb-1 text-[12px] text-faint tabular-nums">
            {visible.length} items{effort > 0 && ` · ${fmtNum(effort)} pts`}
          </div>
        )}
      </header>
      <div className="flex items-center gap-2 border-b border-line px-5 py-2">
        <FilterBar items={result.data?.items ?? []} meta={meta.data} />
        <div className="flex-1" />
        <Button variant="outline" onClick={() => ui.editQuery(query.id)} title="Edit query">
          <Pencil size={13} /> Edit query
        </Button>
        <Button onClick={() => result.refetch()} title="Refresh  (R)">
          <RefreshCw size={13} className={cn(result.isFetching && 'animate-spin')} />
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        <div className={cn(GRID, 'sticky top-0 z-10 border-b border-line bg-bg/90 px-5 py-2 text-[11px] font-semibold tracking-wide text-faint uppercase backdrop-blur')}>
          <span className={query.includeChildren ? 'pl-12' : 'pl-8'}>Title</span>
          <span>State</span>
          <span>Iteration</span>
          <span className="text-right">Effort</span>
          <span>Assigned</span>
        </div>
        {result.error ? (
          <EmptyState title="The query couldn’t run">
            <p className="mb-3 select-text">{(result.error as Error).message}</p>
            <Button variant="outline" onClick={() => ui.editQuery(query.id)}>
              <Pencil size={13} /> Edit query
            </Button>
          </EmptyState>
        ) : result.isPending || !meta.data ? (
          <div className="space-y-2 p-5">
            {Array.from({ length: 12 }, (_, i) => (
              <Skeleton key={i} className="h-7" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <EmptyState title={isFiltering(ui.filters) ? 'Nothing matches your filters' : 'No work items match this query'} />
        ) : query.includeChildren ? (
          <div className="pb-10">
            {visible.map((w, i) => (
              <Row key={w.id} node={{ item: w, context: false, children: [] }} depth={0} meta={meta.data!} index={i + 1} />
            ))}
          </div>
        ) : (
          <div className="pb-10">
            {visible.map((w, i) => {
              const iterationName = iterations?.find((it) => it.path === w.iterationPath)?.name ?? w.iterationPath.split('\\').slice(1).join(' / ')
              return (
                <div
                  key={w.id}
                  tabIndex={0}
                  onClick={() => ui.openItem(w.id)}
                  onKeyDown={(e) => e.key === 'Enter' && ui.openItem(w.id)}
                  className={cn(
                    GRID,
                    'group cursor-default border-b border-line/60 px-5 py-1.5 transition-colors outline-none hover:bg-surface',
                    'focus-visible:bg-surface focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-inset',
                    ui.drawerId === w.id && 'bg-accent-soft hover:bg-accent-soft'
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="w-6 text-right font-mono text-[10.5px] text-faint tabular-nums">{i + 1}</span>
                    <TypeIcon meta={meta.data} type={w.type} />
                    <span className="font-mono text-[11px] text-faint tabular-nums">{w.id}</span>
                    <span className="truncate text-[13px] font-medium">{w.title}</span>
                    <span className="hidden shrink-0 gap-1 xl:flex">
                      {w.tags.slice(0, 2).map((t) => (
                        <Tag key={t} name={t} />
                      ))}
                    </span>
                  </div>
                  <span>
                    <StatePill meta={meta.data} type={w.type} state={w.state} />
                  </span>
                  <span className="truncate text-[12px] text-muted">{iterationName}</span>
                  <span className="text-right text-[12px] text-muted tabular-nums">{w.effort !== undefined ? fmtNum(w.effort) : ''}</span>
                  <span className="flex min-w-0 items-center gap-1.5 text-[12px] text-muted">
                    <Avatar who={w.assignedTo} size={20} />
                    <span className="truncate">{w.assignedTo?.displayName ?? ''}</span>
                  </span>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
