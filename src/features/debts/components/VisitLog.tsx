import { MapPin } from 'lucide-react'
import type { Visit } from '@/entities/collections/debtCases'
import { useI18n } from '@/shared/i18n/useI18n'
import { formatDate, formatDateTime } from '@/shared/lib/format'
import { EmptyState } from '@/shared/ui/EmptyState'

/** Field visits to one late nasiya's client, newest first: result, place, note and photo. */
export function VisitLog({ visits }: { visits: Visit[] }) {
  const { t } = useI18n()
  if (visits.length === 0) return <EmptyState title={t('hard.visits.empty')} />
  return (
    <ol className="flex flex-col p-5">
      {visits.map((visit) => (
        <li key={visit.id} className="flex gap-3 pb-5 last:pb-0">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface text-ink-muted">
            <MapPin size={18} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="font-semibold">{t(`hard.visit.result.${visit.result}`)}</p>
            <p className="text-sm text-ink-muted">
              {t(`hard.place.${visit.place}`)} · {visit.address}
            </p>
            {visit.promiseDate && (
              <p className="text-sm font-medium text-success">
                {t('contact.promise', { date: formatDate(visit.promiseDate) })}
              </p>
            )}
            {visit.comment && <p className="text-sm">{visit.comment}</p>}
            {visit.photo && (
              <a href={visit.photo} target="_blank" rel="noreferrer" className="mt-1 self-start">
                <img
                  src={visit.photo}
                  alt={t('hard.visit.photo')}
                  className="h-24 w-32 rounded-control object-cover"
                />
              </a>
            )}
            <p className="text-sm text-ink-muted">
              {t(`hard.status.${visit.statusAfter}`)} · {formatDateTime(visit.at)} · {visit.by}
            </p>
          </div>
        </li>
      ))}
    </ol>
  )
}
