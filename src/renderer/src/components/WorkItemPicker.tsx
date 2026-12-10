import { useMemo, useState, type ReactNode } from 'react'
import { Search } from 'lucide-react'
import { useCachedItems, useMeta, useRelatedItems, useWiqlItems } from '@/lib/queries'
import type { WorkItem } from '@/lib/types'
import { cn, useDebounced } from '@/lib/utils'
import { Popover, Spinner, StatePill, TypeIcon } from './ui'

const wiqlText = (s: string) => `'${s.replace(/'/g, "''")}'`

/**
 * Popover to pick an existing work item: type `#id`/an id, or words of the title. Shows loaded
 * items instantly and searches the project by title (WIQL) as you type.
 */
export function WorkItemPicker({
  trigger,
  onPick,
  exclude = [],
  placeholder = 'Search by title or #id',
  align = 'end'
}: {
  trigger: (open: boolean, toggle: () => void) => ReactNode
  onPick(w: WorkItem): void
  exclude?: number[]
  placeholder?: string
  align?: 'start' | 'end'
}) {
  return (
    <Popover width={420} align={align} trigger={trigger}>
      {(close) => <PickerBody onPick={(w) => (close(), onPick(w))} exclude={exclude} placeholder={placeholder} />}
    </Popover>
  )
}

function PickerBody({ onPick, exclude, placeholder }: { onPick(w: WorkItem): void; exclude: number[]; placeholder: string }) {
  const meta = useMeta().data
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const text = useDebounced(q.trim(), 300)
  const idMatch = /^#?(\d+)$/.exec(text)
  const byId = useRelatedItems(idMatch ? [Number(idMatch[1])] : [], meta)
  const words = !idMatch && text.length >= 2 ? text : ''
  const wiql = words
    ? `SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.Title] CONTAINS ${wiqlText(words)} ORDER BY [System.ChangedDate] DESC`
    : null
  const search = useWiqlItems(wiql, meta, { top: 30 })
  const cached = useCachedItems(true)

  const results = useMemo(() => {
    const skip = new Set(exclude)
    const needle = q.trim().toLowerCase().replace(/^#/, '')
    const local = cached
      .filter((w) => !needle || `${w.id} ${w.title}`.toLowerCase().includes(needle))
      .sort((a, b) => (b.changedDate ?? '').localeCompare(a.changedDate ?? ''))
    const seen = new Set<number>()
    const out: WorkItem[] = []
    for (const w of [...(byId.data ?? []), ...(search.data?.items ?? []), ...local]) {
      if (skip.has(w.id) || seen.has(w.id)) continue
      seen.add(w.id)
      out.push(w)
    }
    return out.slice(0, 30)
  }, [cached, byId.data, search.data, q, exclude])

  const busy = q.trim() !== text || byId.isFetching || search.isFetching
  const pick = (i: number) => results[i] && onPick(results[i])

  return (
    <div className="flex min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <Search size={13} className="text-faint" />
        <input
          autoFocus
          value={q}
          onChange={(e) => (setQ(e.target.value), setActive(0))}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') (e.preventDefault(), setActive((a) => Math.min(a + 1, results.length - 1)))
            if (e.key === 'ArrowUp') (e.preventDefault(), setActive((a) => Math.max(a - 1, 0)))
            if (e.key === 'Enter') (e.preventDefault(), pick(active))
          }}
          placeholder={placeholder}
          className="min-w-0 flex-1 bg-transparent text-[12.5px] outline-none select-text placeholder:text-faint"
        />
        {busy && <Spinner size={12} />}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-1">
        {search.error && <div className="px-2 py-2 text-[11.5px] text-red-600">{(search.error as Error).message}</div>}
        {results.length === 0 && !busy && <div className="px-2 py-4 text-center text-faint">No matching work items</div>}
        {results.map((w, i) => (
          <button
            key={w.id}
            onMouseEnter={() => setActive(i)}
            onClick={() => pick(i)}
            className={cn('flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left', i === active && 'bg-surface-2')}
          >
            <TypeIcon meta={meta} type={w.type} />
            <span className="font-mono text-[11px] text-faint tabular-nums">{w.id}</span>
            <span className="min-w-0 flex-1 truncate">{w.title}</span>
            <StatePill meta={meta} type={w.type} state={w.state} />
          </button>
        ))}
      </div>
    </div>
  )
}
