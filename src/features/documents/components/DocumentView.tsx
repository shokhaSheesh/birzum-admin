import { QRCodeSVG } from 'qrcode.react'
import { Fragment, type ReactNode } from 'react'
import { FIELD_KEYS, type Block, type FieldKey } from '@/entities/documents/templates'
import type { DocData } from '@/entities/documents/templateData'
import { useI18n } from '@/shared/i18n/useI18n'
import { cn } from '@/shared/lib/cn'
import { formatDate, groupDigits } from '@/shared/lib/format'

const ALIGN = { left: 'text-left', center: 'text-center', right: 'text-right' } as const
const JUSTIFY = { left: 'justify-start', center: 'justify-center', right: 'justify-end' } as const

/**
 * A document as the borrower sees it: the blocks on an A4-like page, filled from `data`. With
 * `showFields` the fields show as named chips instead of values, to see where each one sits.
 */
export function DocumentView({
  blocks,
  data,
  showFields = false,
}: {
  blocks: Block[]
  data: DocData
  showFields?: boolean
}) {
  return (
    <div className="doc-page mx-auto flex w-full max-w-[794px] flex-col gap-3 bg-white px-10 py-10 font-serif text-[13px] leading-relaxed text-black">
      {blocks.map((block) => (
        <BlockView key={block.id} block={block} data={data} showFields={showFields} />
      ))}
    </div>
  )
}

function BlockView({
  block,
  data,
  showFields,
}: {
  block: Block
  data: DocData
  showFields: boolean
}) {
  const { t } = useI18n()
  const text = (value: string) => <RichText text={value} data={data} showFields={showFields} />
  switch (block.type) {
    case 'heading':
      return (
        <h2
          className={cn(
            'font-bold',
            block.level === 1 ? 'mt-2 text-[15px]' : 'mt-1 text-[13px]',
            ALIGN[block.align],
          )}
        >
          {text(block.text)}
        </h2>
      )
    case 'paragraph':
      return (
        <p className={cn(ALIGN[block.align], block.indent && 'indent-8')}>{text(block.text)}</p>
      )
    case 'box':
      return (
        <div className="flex flex-col border border-black">
          {block.title && (
            <p className="border-b border-black px-3 py-1 text-center font-bold">
              {text(block.title)}
            </p>
          )}
          <p className="px-3 py-1.5">{text(block.text)}</p>
        </div>
      )
    case 'table': {
      const columns = Math.max(1, ...block.rows.map((row) => row.length))
      return (
        <table className="w-full border-collapse">
          {block.title && (
            <caption className="border border-b-0 border-black px-2 py-1 font-bold">
              {text(block.title)}
            </caption>
          )}
          <tbody>
            {block.rows.map((row, r) => (
              <tr key={r}>
                {Array.from({ length: columns }, (_, c) => (
                  <td
                    key={c}
                    className={cn(
                      'border border-black px-2 py-1 align-top',
                      block.header && r === 0 && 'font-bold',
                      columns === 3 && c === 0 && 'w-10',
                    )}
                  >
                    {text(row[c] ?? '')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )
    }
    case 'schedule':
      return (
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr>
              {block.columns.map((column, i) => (
                <th key={i} className="border border-black px-1.5 py-1 align-bottom font-bold">
                  {text(column)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.schedule.map((row) => (
              <tr key={row.n} className="tabular-nums">
                {[
                  String(row.n),
                  formatDate(row.due),
                  groupDigits(Math.round(row.principal)),
                  groupDigits(Math.round(row.interest)),
                  groupDigits(row.amount),
                  groupDigits(Math.round(row.before)),
                  groupDigits(Math.round(row.after)),
                ]
                  .slice(0, block.columns.length)
                  .map((cell, i) => (
                    <td
                      key={i}
                      className={cn(
                        'border border-black px-1.5 py-0.5',
                        i < 2 ? 'text-left' : 'text-right',
                      )}
                    >
                      {cell}
                    </td>
                  ))}
              </tr>
            ))}
            {data.schedule.length === 0 && (
              <tr>
                <td
                  colSpan={block.columns.length}
                  className="border border-black px-2 py-2 text-center text-neutral-500"
                >
                  {t('tpl.schedule.empty')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )
    case 'qr':
      return (
        <div className={cn('flex', JUSTIFY[block.align])}>
          <figure className="flex flex-col items-center gap-1">
            <QRCodeSVG value={data.offerUrl} size={88} />
            <figcaption className="text-[11px]">{text(block.caption)}</figcaption>
          </figure>
        </div>
      )
    case 'photo':
      return (
        <div className={cn('flex', JUSTIFY[block.align])}>
          {data.photoUrl ? (
            <img src={data.photoUrl} alt={block.caption} className="h-36 w-28 object-cover" />
          ) : (
            <div className="grid h-36 w-28 place-items-center bg-neutral-300 px-2 text-center text-[12px]">
              {text(block.caption)}
            </div>
          )}
        </div>
      )
    case 'pageBreak':
      return (
        <div className="doc-break my-2 flex items-center gap-3 font-sans text-[11px] text-neutral-400">
          <span className="h-px flex-1 border-t border-dashed border-neutral-300" />
          {t('tpl.block.pageBreak')}
          <span className="h-px flex-1 border-t border-dashed border-neutral-300" />
        </div>
      )
  }
}

/**
 * Block text: `**bold**` parts, line breaks, and `{{field}}` replaced by its value (or a blank
 * line when there is none, the way a paper form looks).
 */
export function RichText({
  text,
  data,
  showFields,
}: {
  text: string
  data: DocData
  showFields: boolean
}) {
  const { t } = useI18n()
  const field = (key: string, i: number): ReactNode => {
    const known = FIELD_KEYS.includes(key as FieldKey)
    if (showFields || !known)
      return (
        <span
          key={i}
          className={cn(
            'rounded px-1 font-sans text-[0.85em] font-semibold whitespace-nowrap',
            known ? 'bg-brand/10 text-brand' : 'bg-danger/10 text-danger',
          )}
        >
          {known ? t(`tpl.field.${key as FieldKey}`) : `{{${key}}}`}
        </span>
      )
    const value = data.values[key as FieldKey]
    return value ? (
      <Fragment key={i}>{value}</Fragment>
    ) : (
      <span key={i} className="inline-block w-24 border-b border-black align-baseline">
        &nbsp;
      </span>
    )
  }
  const withFields = (part: string, base: number) =>
    part.split(/(\{\{[a-zA-Z]+\}\})/).map((piece, i) => {
      const match = /^\{\{([a-zA-Z]+)\}\}$/.exec(piece)
      return match ? field(match[1], base + i) : piece
    })
  return (
    <>
      {text.split('\n').map((line, l) => (
        <Fragment key={l}>
          {l > 0 && <br />}
          {line
            .split(/(\*\*[^*]+\*\*)/)
            .map((part, i) =>
              part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
                <strong key={i}>{withFields(part.slice(2, -2), i * 100)}</strong>
              ) : (
                <Fragment key={i}>{withFields(part, i * 100)}</Fragment>
              ),
            )}
        </Fragment>
      ))}
    </>
  )
}
