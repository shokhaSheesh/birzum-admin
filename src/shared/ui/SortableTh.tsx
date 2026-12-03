import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { cn } from '@/shared/lib/cn'

export type SortDirection = 'asc' | 'desc'

/**
 * A table header that sorts the table by its column. A click sorts by it (biggest first), a second
 * click turns the order around. The sorted column shows an arrow; the others a faint pair.
 */
export function SortableTh<K extends string>({
  label,
  column,
  sort,
  onSort,
  align = 'left',
}: {
  label: string
  column: K
  sort: { by: K; direction: SortDirection }
  onSort: (next: { by: K; direction: SortDirection }) => void
  align?: 'left' | 'right'
}) {
  const active = sort.by === column
  const Icon = !active ? ArrowUpDown : sort.direction === 'asc' ? ArrowUp : ArrowDown
  return (
    <th
      aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={cn('px-4 py-3', align === 'right' ? 'text-right' : 'text-left')}
    >
      <button
        type="button"
        onClick={() =>
          onSort({
            by: column,
            direction: active && sort.direction === 'desc' ? 'asc' : 'desc',
          })
        }
        className={cn(
          'inline-flex items-center gap-1 text-xs font-semibold tracking-wide uppercase hover:text-ink',
          active ? 'text-ink' : 'text-ink-muted',
          align === 'right' && 'flex-row-reverse',
        )}
      >
        {label}
        <Icon size={14} className={cn('shrink-0', !active && 'opacity-40')} />
      </button>
    </th>
  )
}
