import { ArrowLeft, Eye, Languages, Printer, RotateCcw, Save, Send } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { logAction } from '@/entities/audit/audit'
import { docDataOfLoan } from '@/entities/documents/templateData'
import {
  copyBlocks,
  currentVersions,
  templatesStore,
  unknownFields,
  type Block,
  type DocTemplate,
  type TemplateContent,
  type TemplateVersion,
} from '@/entities/documents/templates'
import { loansStore } from '@/entities/microloans/loans'
import { useAdmin } from '@/entities/session/session'
import { brandPath, WORKSPACE_INFO, type Brand } from '@/shared/config/workspaces'
import { LANGS, type Lang } from '@/shared/i18n/dictionaries'
import { useI18n } from '@/shared/i18n/useI18n'
import { cn } from '@/shared/lib/cn'
import { parseDate, startOfDay } from '@/shared/lib/dates'
import { formatDate, formatDateTime } from '@/shared/lib/format'
import { toast } from '@/shared/lib/toast'
import { Alert } from '@/shared/ui/Alert'
import { Button } from '@/shared/ui/Button'
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog'
import { DateField } from '@/shared/ui/DateField'
import { EmptyState } from '@/shared/ui/EmptyState'
import { Modal } from '@/shared/ui/Modal'
import { SelectField } from '@/shared/ui/SelectField'
import { StatusBadge } from '@/shared/ui/StatusBadge'
import { Switch } from '@/shared/ui/Switch'
import { TextAreaField } from '@/shared/ui/TextAreaField'
import { UnderlineTabs } from '@/shared/ui/UnderlineTabs'
import { dateText } from '@/features/debts/lib/rows'
import { footer } from '@/features/debts/lib/dialogFooter'
import { DocumentView } from '../components/DocumentView'
import { printDocument } from '../lib/print'
import { TemplateEditor } from '../components/TemplateEditor'

/** The moment a change is saved. */
const stamp = () => new Date()

const latestContent = (template: DocTemplate) =>
  template.versions[template.versions.length - 1].content

/**
 * One document template of a brand: the blocks of each language on the left, the document filled
 * with a real loan on the right. Edits are a draft until published as a new version from a date;
 * every version stays in the history, and borrowers keep the one they got.
 */
export function TemplatePage({ brand }: { brand: Brand }) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { id } = useParams()
  const admin = useAdmin()
  const template = templatesStore.useAll().find((item) => item.id === id && item.brand === brand)
  const [today] = useState(() => new Date())
  const [work, setWork] = useState<TemplateContent | null>(() =>
    template ? structuredClone(template.draft ?? latestContent(template)) : null,
  )
  const [dirty, setDirty] = useState(false)
  const [lang, setLang] = useState<Lang>('uz')
  const [showFields, setShowFields] = useState(false)
  const loans = loansStore.useAll()
  const brandLoans = useMemo(
    () => loans.filter((loan) => loan.brand === brand).slice(0, 12),
    [loans, brand],
  )
  const [sampleId, setSampleId] = useState(brandLoans[0]?.id ?? '')
  const [publishing, setPublishing] = useState(false)
  const [discarding, setDiscarding] = useState(false)
  const [viewing, setViewing] = useState<TemplateVersion | null>(null)
  const page = useRef<HTMLDivElement>(null)

  const back = (
    <button
      type="button"
      onClick={() => navigate(`${brandPath(brand, 'documents')}?tab=templates`)}
      className="flex items-center gap-1.5 self-start text-sm font-semibold text-ink-muted hover:text-ink"
    >
      <ArrowLeft size={18} />
      {t('tpl.title')}
    </button>
  )
  if (!template || !work) {
    return (
      <div className="mx-auto flex w-full max-w-page flex-col gap-6 px-4 py-8 lg:px-8">
        {back}
        <EmptyState title={t('tpl.notFound')} />
      </div>
    )
  }

  const { current, upcoming } = currentVersions(template, today)
  const latest = template.versions[template.versions.length - 1]
  const hasDraft = !!template.draft || dirty
  const blocks = work[lang]
  const sample = brandLoans.find((loan) => loan.id === sampleId) ?? brandLoans[0]
  const data = sample
    ? docDataOfLoan(sample, lang)
    : { values: {}, schedule: [], offerUrl: 'https://birzumnasiya.uz' }
  const name = t(`tpl.kind.${template.kind}`)
  const logTarget = `${name} · ${WORKSPACE_INFO[brand].name}`
  const href = `${brandPath(brand, 'documents')}/templates/${template.id}`

  const edit = (next: Block[] | null) => {
    setWork({ ...work, [lang]: next })
    setDirty(true)
  }
  const saveDraft = () => {
    templatesStore.update(template.id, {
      draft: work,
      draftSavedAt: stamp(),
      draftBy: admin?.name ?? '—',
    })
    setDirty(false)
    logAction({
      section: 'mlDocuments',
      kind: 'update',
      action: 'audit.a.templateDraft',
      target: logTarget,
      href,
    })
    toast(t('tpl.draft.saved'))
  }
  const discard = () => {
    templatesStore.update(template.id, { draft: null, draftSavedAt: undefined, draftBy: undefined })
    setWork(structuredClone(latestContent(template)))
    setDirty(false)
    setDiscarding(false)
    toast(t('tpl.draft.discarded'))
  }

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-5 px-4 py-8 lg:px-8">
      {back}

      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold">{name}</h1>
            <StatusBadge tone="success">
              {t('tpl.version.inForce', { n: String(current.n) })}
            </StatusBadge>
            {upcoming && (
              <StatusBadge tone="info">
                {t('tpl.version.upcoming', {
                  n: String(upcoming.n),
                  date: formatDate(upcoming.effectiveFrom),
                })}
              </StatusBadge>
            )}
            {hasDraft && <StatusBadge tone="warning">{t('tpl.draft')}</StatusBadge>}
          </div>
          <p className="text-sm text-ink-muted">
            {t(`tpl.place.${template.kind}`)}
            {template.draftSavedAt &&
              ` · ${t('tpl.draft.savedBy', { date: formatDateTime(template.draftSavedAt), name: template.draftBy ?? '—' })}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {hasDraft && (
            <Button size="sm" variant="ghost" onClick={() => setDiscarding(true)}>
              <RotateCcw size={18} />
              {t('tpl.draft.discard')}
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={saveDraft} disabled={!dirty}>
            <Save size={18} />
            {t('tpl.draft.save')}
          </Button>
          <Button size="sm" onClick={() => setPublishing(true)} disabled={!hasDraft}>
            <Send size={18} />
            {t('tpl.publish')}
          </Button>
        </div>
      </div>

      <UnderlineTabs
        label={t('tpl.lang')}
        options={LANGS.map((value) => ({
          value,
          label: t(`tpl.lang.${value}`) + (work[value] ? '' : ` · ${t('tpl.lang.none')}`),
        }))}
        value={lang}
        onChange={setLang}
      />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          {blocks ? (
            <TemplateEditor key={lang} blocks={blocks} lang={lang} onChange={edit} />
          ) : (
            <section className="flex flex-col items-center gap-4 rounded-card border border-dashed border-line bg-canvas p-8 text-center">
              <span className="grid size-12 place-items-center rounded-full bg-surface text-brand">
                <Languages size={24} />
              </span>
              <div className="flex flex-col gap-1">
                <h2 className="text-lg font-bold">
                  {t('tpl.lang.missing', { lang: t(`tpl.lang.${lang}`) })}
                </h2>
                <p className="max-w-md text-sm text-ink-muted">{t('tpl.lang.missing.hint')}</p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                {LANGS.filter((other) => other !== lang && work[other]).map((other) => (
                  <Button key={other} size="sm" onClick={() => edit(copyBlocks(work[other]!))}>
                    {t('tpl.lang.copyFrom', { lang: t(`tpl.lang.${other}`) })}
                  </Button>
                ))}
                <Button size="sm" variant="secondary" onClick={() => edit([])}>
                  {t('tpl.lang.blank')}
                </Button>
              </div>
            </section>
          )}
          {blocks && lang !== 'uz' && (
            <button
              type="button"
              onClick={() => edit(null)}
              className="self-start text-sm font-semibold text-danger hover:underline"
            >
              {t('tpl.lang.remove', { lang: t(`tpl.lang.${lang}`) })}
            </button>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-3 xl:sticky xl:top-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-60 flex-1">
              <SelectField
                label={t('tpl.preview.source')}
                options={brandLoans.map((loan) => ({
                  value: loan.id,
                  label: `${loan.number} · ${loan.borrower.name}`,
                }))}
                value={sample?.id ?? ''}
                onChange={setSampleId}
              />
            </div>
            <div className="flex h-13 items-center gap-3">
              <label className="flex items-center gap-2 text-sm font-medium">
                <Switch
                  checked={showFields}
                  onChange={setShowFields}
                  label={t('tpl.preview.fields')}
                />
                <span>{t('tpl.preview.fields')}</span>
              </label>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => printDocument(page.current, name)}
                disabled={!blocks}
              >
                <Printer size={18} />
                {t('tpl.print')}
              </Button>
            </div>
          </div>
          <div className="max-h-[calc(100dvh-10rem)] overflow-auto rounded-card border border-line bg-surface p-4">
            <div ref={page}>
              {blocks ? (
                <DocumentView blocks={blocks} data={data} showFields={showFields} />
              ) : (
                <p className="p-10 text-center text-sm text-ink-muted">
                  {t('tpl.lang.missing', { lang: t(`tpl.lang.${lang}`) })}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      <section className="flex flex-col rounded-card border border-line bg-canvas">
        <h2 className="px-5 pt-5 pb-3 text-lg font-bold">{t('tpl.versions')}</h2>
        <ol className="flex flex-col border-t border-line">
          {[...template.versions].reverse().map((version) => {
            const state =
              version === current ? 'inForce' : version.effectiveFrom > today ? 'upcoming' : 'old'
            return (
              <li
                key={version.n}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-5 py-3 last:border-b-0"
              >
                <span className="w-10 font-bold tabular-nums">v{version.n}</span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-medium">{version.note}</span>
                  <span className="text-xs text-ink-muted">
                    {t('tpl.version.from', { date: formatDate(version.effectiveFrom) })} ·{' '}
                    {t('tpl.version.published', {
                      date: formatDateTime(version.publishedAt),
                      name: version.publishedBy,
                    })}{' '}
                    ·{' '}
                    {LANGS.filter((l) => version.content[l])
                      .map((l) => l.toUpperCase())
                      .join(', ')}
                  </span>
                </div>
                <StatusBadge
                  tone={state === 'inForce' ? 'success' : state === 'upcoming' ? 'info' : 'neutral'}
                >
                  {t(`tpl.version.state.${state}`)}
                </StatusBadge>
                <Button size="sm" variant="ghost" onClick={() => setViewing(version)}>
                  <Eye size={18} />
                  {t('tpl.version.view')}
                </Button>
              </li>
            )
          })}
        </ol>
      </section>

      {publishing && (
        <PublishModal
          template={template}
          work={work}
          next={latest.n + 1}
          today={today}
          onClose={() => setPublishing(false)}
          onPublished={() => setDirty(false)}
          logTarget={logTarget}
          href={href}
        />
      )}
      {viewing && (
        <VersionModal
          version={viewing}
          name={name}
          data={(l) => (sample ? docDataOfLoan(sample, l) : data)}
          onClose={() => setViewing(null)}
        />
      )}
      <ConfirmDialog
        open={discarding}
        onClose={() => setDiscarding(false)}
        title={t('tpl.draft.discard.title')}
        confirmLabel={t('tpl.draft.discard')}
        tone="danger"
        onConfirm={discard}
      >
        {t('tpl.draft.discard.text', { n: String(latest.n) })}
      </ConfirmDialog>
    </div>
  )
}

/** Publishes the draft as the next version: from which day, and what changed. */
function PublishModal({
  template,
  work,
  next,
  today,
  onClose,
  onPublished,
  logTarget,
  href,
}: {
  template: DocTemplate
  work: TemplateContent
  next: number
  today: Date
  onClose: () => void
  onPublished: () => void
  logTarget: string
  href: string
}) {
  const { t } = useI18n()
  const admin = useAdmin()
  const [from, setFrom] = useState(dateText(today))
  const [note, setNote] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const day = parseDate(from)
  const unknown = LANGS.flatMap((l) => unknownFields(work[l] ?? []))
  const errors = {
    from: !day
      ? t('tpl.publish.badDate')
      : day < startOfDay(today)
        ? t('tpl.publish.fromPast')
        : undefined,
    note: note.trim() ? undefined : t('error.required'),
  }
  const blocking = !work.uz?.length
    ? t('tpl.publish.uzEmpty')
    : unknown.length
      ? t('tpl.publish.unknown', { fields: unknown.join(', ') })
      : undefined

  const publish = () => {
    setSubmitted(true)
    if (errors.from || errors.note || blocking || !day) return
    const version: TemplateVersion = {
      n: next,
      content: structuredClone(work),
      effectiveFrom: day,
      publishedAt: stamp(),
      publishedBy: admin?.name ?? '—',
      note: note.trim(),
    }
    templatesStore.update(template.id, {
      versions: [...template.versions, version],
      draft: null,
      draftSavedAt: undefined,
      draftBy: undefined,
    })
    logAction({
      section: 'mlDocuments',
      kind: 'update',
      action: 'audit.a.templatePublished',
      params: { n: String(next), date: from },
      target: logTarget,
      href,
    })
    onPublished()
    toast(t('tpl.publish.done', { n: String(next) }))
    onClose()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t('tpl.publish.title', { n: String(next) })}
      footer={footer(onClose, publish, t('common.cancel'), t('tpl.publish'))}
    >
      {submitted && blocking && <Alert message={blocking} />}
      {!work.ru && (
        <p className="rounded-control bg-warning-soft px-4 py-3 text-sm font-medium text-warning">
          {t('tpl.publish.noRu')}
        </p>
      )}
      <DateField
        label={t('tpl.publish.from')}
        value={from}
        onChange={setFrom}
        hint={t('tpl.publish.from.hint')}
        error={submitted ? errors.from : undefined}
      />
      <TextAreaField
        label={t('tpl.publish.note')}
        placeholder={t('tpl.publish.note.placeholder')}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={3}
        error={submitted ? errors.note : undefined}
      />
    </Modal>
  )
}

/** An earlier (or later) version, read only, in either language. */
function VersionModal({
  version,
  name,
  data,
  onClose,
}: {
  version: TemplateVersion
  name: string
  data: (lang: Lang) => ReturnType<typeof docDataOfLoan>
  onClose: () => void
}) {
  const { t } = useI18n()
  const [lang, setLang] = useState<Lang>('uz')
  const page = useRef<HTMLDivElement>(null)
  const blocks = version.content[lang]
  return (
    <Modal
      open
      onClose={onClose}
      size="wide"
      eyebrow={name}
      title={t('tpl.version.title', { n: String(version.n) })}
      footer={
        <>
          <Button variant="secondary" onClick={() => printDocument(page.current, name)}>
            <Printer size={18} />
            {t('tpl.print')}
          </Button>
          <Button onClick={onClose}>{t('common.close')}</Button>
        </>
      }
    >
      <div className="shrink-0">
        <UnderlineTabs
          label={t('tpl.lang')}
          options={LANGS.map((value) => ({ value, label: t(`tpl.lang.${value}`) }))}
          value={lang}
          onChange={setLang}
        />
      </div>
      <div ref={page} className={cn('rounded-card bg-surface p-3')}>
        {blocks ? (
          <DocumentView blocks={blocks} data={data(lang)} />
        ) : (
          <p className="p-8 text-center text-sm text-ink-muted">
            {t('tpl.lang.missing', { lang: t(`tpl.lang.${lang}`) })}
          </p>
        )}
      </div>
    </Modal>
  )
}
