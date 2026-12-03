import { ChevronRight, FileText, Printer } from 'lucide-react'
import { useRef, useState } from 'react'
import { docDataOfApplication, docDataOfLoan } from '@/entities/documents/templateData'
import {
  templatesStore,
  versionAt,
  type TemplateKind,
  type TemplateVersion,
} from '@/entities/documents/templates'
import type { LoanApplication } from '@/entities/microloans/applications'
import type { Loan } from '@/entities/microloans/loans'
import type { Brand } from '@/shared/config/workspaces'
import { LANGS, type Lang } from '@/shared/i18n/dictionaries'
import { useI18n } from '@/shared/i18n/useI18n'
import { formatDate } from '@/shared/lib/format'
import { Button } from '@/shared/ui/Button'
import { Modal } from '@/shared/ui/Modal'
import { UnderlineTabs } from '@/shared/ui/UnderlineTabs'
import { printDocument } from '../lib/print'
import { DocumentView } from './DocumentView'

type Doc = { kind: TemplateKind; version: TemplateVersion; day: Date }

/**
 * The documents a borrower got, filled with their own ariza and loan, each in the template
 * version in force on the day: the info sheet when the ariza was sent, the contract when it was
 * signed (only once it is).
 */
export function LoanDocumentsCard({
  brand,
  app,
  loan,
}: {
  brand: Brand
  app?: LoanApplication
  loan?: Loan
}) {
  const { t } = useI18n()
  const templates = templatesStore.useAll().filter((item) => item.brand === brand)
  const [open, setOpen] = useState<Doc | null>(null)
  const signedAt =
    app?.history.find((entry) => entry.status === 'signed')?.at ?? loan?.issuedAt ?? undefined
  const docs: Doc[] = []
  const info = templates.find((item) => item.kind === 'infoSheet')
  const contract = templates.find((item) => item.kind === 'contract')
  const sentAt = app?.createdAt ?? loan?.issuedAt
  if (info && sentAt)
    docs.push({ kind: 'infoSheet', version: versionAt(info, sentAt), day: sentAt })
  if (contract && signedAt)
    docs.push({ kind: 'contract', version: versionAt(contract, signedAt), day: signedAt })

  return (
    <section className="flex flex-col gap-3 rounded-card border border-line bg-canvas p-5">
      <h2 className="font-bold">{t('tpl.loanDocs')}</h2>
      {docs.length === 0 ? (
        <p className="text-sm text-ink-muted">{t('tpl.loanDocs.none')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {docs.map((doc) => (
            <li key={doc.kind}>
              <button
                type="button"
                onClick={() => setOpen(doc)}
                className="flex w-full items-center gap-3 rounded-control bg-surface px-3 py-2.5 text-left hover:bg-navy-100"
              >
                <FileText size={20} className="shrink-0 text-brand" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-semibold">{t(`tpl.kind.${doc.kind}`)}</span>
                  <span className="text-xs text-ink-muted">
                    v{doc.version.n} ·{' '}
                    {t(doc.kind === 'contract' ? 'tpl.loanDocs.signed' : 'tpl.loanDocs.shown', {
                      date: formatDate(doc.day),
                    })}
                  </span>
                </span>
                <ChevronRight size={18} className="text-ink-subtle" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && (
        <DocumentModal
          doc={open}
          data={(lang) =>
            loan ? docDataOfLoan(loan, lang) : docDataOfApplication(app!, lang, undefined)
          }
          onClose={() => setOpen(null)}
        />
      )}
    </section>
  )
}

function DocumentModal({
  doc,
  data,
  onClose,
}: {
  doc: Doc
  data: (lang: Lang) => ReturnType<typeof docDataOfLoan>
  onClose: () => void
}) {
  const { t } = useI18n()
  const [lang, setLang] = useState<Lang>('uz')
  const page = useRef<HTMLDivElement>(null)
  const name = t(`tpl.kind.${doc.kind}`)
  const blocks = doc.version.content[lang] ?? doc.version.content.uz ?? []
  return (
    <Modal
      open
      onClose={onClose}
      size="wide"
      eyebrow={t('tpl.version.title', { n: String(doc.version.n) })}
      title={name}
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
      {!doc.version.content[lang] && (
        <p className="text-sm text-ink-muted">{t('tpl.loanDocs.fallback')}</p>
      )}
      <div ref={page} className="rounded-card bg-surface p-3">
        <DocumentView blocks={blocks} data={data(lang)} />
      </div>
    </Modal>
  )
}
