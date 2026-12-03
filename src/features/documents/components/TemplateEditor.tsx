import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Braces,
  Copy,
  GripVertical,
  Heading,
  Image,
  Minus,
  Pilcrow,
  Plus,
  QrCode,
  SeparatorHorizontal,
  Square,
  Table,
  TableProperties,
  Trash2,
  X,
} from 'lucide-react'
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import {
  BLOCK_TYPES,
  copyBlocks,
  FIELD_GROUPS,
  newBlock,
  type Align,
  type Block,
  type BlockType,
  type FieldGroup,
  type FieldKey,
} from '@/entities/documents/templates'
import type { Lang } from '@/shared/i18n/dictionaries'
import { useI18n } from '@/shared/i18n/useI18n'
import { cn } from '@/shared/lib/cn'
import { toast } from '@/shared/lib/toast'
import { Listbox, type ListOption } from '@/shared/ui/Listbox'
import { Switch } from '@/shared/ui/Switch'
import { fromEditable, toEditable } from '../lib/fieldText'

const ICONS: Record<BlockType, typeof Heading> = {
  heading: Heading,
  paragraph: Pilcrow,
  box: Square,
  table: Table,
  schedule: TableProperties,
  qr: QrCode,
  photo: Image,
  pageBreak: SeparatorHorizontal,
}

/** The text box the caret was last in, so «Maydon qoʻyish» knows where to put the field. */
type Active = { el: HTMLInputElement | HTMLTextAreaElement; set: (editable: string) => void }
const ActiveContext = createContext<((active: Active) => void) | null>(null)

const textBox =
  'w-full rounded-control border-[1.5px] border-line bg-canvas px-3 py-2 text-sm text-ink outline-none placeholder:text-ink-subtle focus:border-primary focus:ring-3 focus:ring-green-200'

/**
 * The blocks of one language of a template, as cards in document order: each edited in place,
 * dragged by its grip, copied or removed. A sticky bar adds blocks and puts a field where the
 * caret is.
 */
export function TemplateEditor({
  blocks,
  lang,
  onChange,
}: {
  blocks: Block[]
  lang: Lang
  onChange: (blocks: Block[]) => void
}) {
  const { t } = useI18n()
  const active = useRef<Active | null>(null)
  const [dragged, setDragged] = useState<string | null>(null)
  const [drop, setDrop] = useState<{ id: string; after: boolean } | null>(null)
  const [fresh, setFresh] = useState<string | null>(null)

  const remember = useCallback((next: Active) => {
    active.current = next
  }, [])
  const update = (id: string, patch: Partial<Block>) =>
    onChange(blocks.map((block) => (block.id === id ? ({ ...block, ...patch } as Block) : block)))
  const move = (id: string, target: string, after: boolean) => {
    const moved = blocks.find((block) => block.id === id)
    if (!moved || id === target) return
    const rest = blocks.filter((block) => block.id !== id)
    const at = rest.findIndex((block) => block.id === target) + (after ? 1 : 0)
    onChange([...rest.slice(0, at), moved, ...rest.slice(at)])
  }
  const add = (type: BlockType) => {
    const block = newBlock(type, lang)
    onChange([...blocks, block])
    setFresh(block.id)
    requestAnimationFrame(() =>
      document.getElementById(`block-${block.id}`)?.scrollIntoView({ block: 'center' }),
    )
  }

  const fieldOptions = useMemo<ListOption<string>[]>(
    () =>
      (Object.keys(FIELD_GROUPS) as FieldGroup[]).flatMap((group) => [
        { value: `group:${group}`, label: t(`tpl.group.${group}`), disabled: true },
        ...FIELD_GROUPS[group].map((key) => ({
          value: key,
          label: t(`tpl.field.${key}`),
          indent: true,
        })),
      ]),
    [t],
  )
  const insertField = (key: string) => {
    const target = active.current
    if (!target || !document.body.contains(target.el)) {
      toast(t('tpl.field.pickText'), 'error')
      return
    }
    const { el } = target
    const start = el.selectionStart ?? el.value.length
    const end = el.selectionEnd ?? start
    const token = `{${t(`tpl.field.${key as FieldKey}`)}}`
    target.set(el.value.slice(0, start) + token + el.value.slice(end))
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(start + token.length, start + token.length)
    })
  }

  return (
    <ActiveContext.Provider value={remember}>
      <div className="flex flex-col gap-3">
        <div className="sticky top-0 z-10 -mx-1 flex flex-wrap items-center gap-2 bg-surface/95 px-1 py-2 backdrop-blur">
          <Listbox
            options={BLOCK_TYPES.map((type) => ({ value: type, label: t(`tpl.block.${type}`) }))}
            value={'' as BlockType}
            onChange={add}
            ariaLabel={t('tpl.addBlock')}
            triggerClassName="flex h-10 items-center gap-2 rounded-control bg-primary px-4 text-sm font-semibold text-on-primary active:bg-primary-pressed"
            trigger={() => (
              <>
                <Plus size={18} />
                {t('tpl.addBlock')}
              </>
            )}
          />
          <Listbox
            options={fieldOptions}
            value=""
            onChange={insertField}
            ariaLabel={t('tpl.insertField')}
            triggerClassName="flex h-10 items-center gap-2 rounded-control border border-line bg-canvas px-4 text-sm font-semibold hover:bg-surface"
            trigger={() => (
              <>
                <Braces size={18} />
                {t('tpl.insertField')}
              </>
            )}
          />
          <span className="text-xs text-ink-muted">{t('tpl.editor.hint')}</span>
        </div>

        {blocks.length === 0 && (
          <p className="rounded-card border border-dashed border-line p-8 text-center text-sm text-ink-muted">
            {t('tpl.editor.empty')}
          </p>
        )}

        <ol className="flex flex-col gap-3">
          {blocks.map((block, i) => {
            const Icon = ICONS[block.type]
            const keyMove = (e: KeyboardEvent) => {
              if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
              e.preventDefault()
              const target = blocks[i + (e.key === 'ArrowUp' ? -1 : 1)]
              if (target) move(block.id, target.id, e.key === 'ArrowDown')
            }
            return (
              <li
                key={block.id}
                id={`block-${block.id}`}
                onDragOver={(e: DragEvent) => {
                  if (!dragged || dragged === block.id) return
                  e.preventDefault()
                  const box = e.currentTarget.getBoundingClientRect()
                  setDrop({ id: block.id, after: e.clientY > box.top + box.height / 2 })
                }}
                onDrop={() => {
                  if (dragged && drop) move(dragged, drop.id, drop.after)
                  setDragged(null)
                  setDrop(null)
                }}
                className={cn(
                  'relative flex flex-col gap-3 rounded-card border border-line bg-canvas p-4',
                  dragged === block.id && 'opacity-50',
                  fresh === block.id && 'border-primary',
                  drop?.id === block.id &&
                    (drop.after
                      ? 'after:absolute after:inset-x-0 after:-bottom-2 after:h-0.5 after:bg-primary'
                      : 'before:absolute before:inset-x-0 before:-top-2 before:h-0.5 before:bg-primary'),
                )}
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      setDragged(block.id)
                      e.dataTransfer.effectAllowed = 'move'
                      const card = document.getElementById(`block-${block.id}`)
                      if (card) e.dataTransfer.setDragImage(card, 20, 20)
                    }}
                    onDragEnd={() => {
                      setDragged(null)
                      setDrop(null)
                    }}
                    onKeyDown={keyMove}
                    aria-label={t('tpl.block.drag', { name: t(`tpl.block.${block.type}`) })}
                    className="grid size-8 cursor-grab place-items-center rounded-lg text-ink-subtle hover:bg-surface hover:text-ink active:cursor-grabbing"
                  >
                    <GripVertical size={18} />
                  </button>
                  <Icon size={18} className="text-ink-muted" />
                  <span className="flex-1 text-sm font-semibold">
                    {t(`tpl.block.${block.type}`)}
                  </span>
                  <IconButton
                    label={t('tpl.block.copy')}
                    onClick={() => {
                      const [copy] = copyBlocks([block])
                      onChange([...blocks.slice(0, i + 1), copy, ...blocks.slice(i + 1)])
                    }}
                  >
                    <Copy size={16} />
                  </IconButton>
                  <IconButton
                    label={t('tpl.block.remove')}
                    danger
                    onClick={() => onChange(blocks.filter((item) => item.id !== block.id))}
                  >
                    <Trash2 size={16} />
                  </IconButton>
                </div>
                <BlockFields block={block} update={(patch) => update(block.id, patch)} />
              </li>
            )
          })}
        </ol>
      </div>
    </ActiveContext.Provider>
  )
}

function IconButton({
  label,
  onClick,
  danger,
  children,
}: {
  label: string
  onClick: () => void
  danger?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(
        'grid size-8 place-items-center rounded-full text-ink-muted hover:bg-surface',
        danger ? 'hover:text-danger' : 'hover:text-ink',
      )}
    >
      {children}
    </button>
  )
}

/** What one block lets the admin change. */
function BlockFields({ block, update }: { block: Block; update: (patch: Partial<Block>) => void }) {
  const { t } = useI18n()
  switch (block.type) {
    case 'heading':
      return (
        <>
          <FieldText
            value={block.text}
            onChange={(text) => update({ text })}
            placeholder={t('tpl.ph.heading')}
            rows={2}
          />
          <div className="flex flex-wrap items-center gap-3">
            <AlignPicker value={block.align} onChange={(align) => update({ align })} />
            <Segment
              label={t('tpl.heading.size')}
              options={[
                { value: '1', label: t('tpl.heading.large') },
                { value: '2', label: t('tpl.heading.small') },
              ]}
              value={String(block.level)}
              onChange={(level) => update({ level: Number(level) as 1 | 2 })}
            />
          </div>
        </>
      )
    case 'paragraph':
      return (
        <>
          <FieldText
            value={block.text}
            onChange={(text) => update({ text })}
            placeholder={t('tpl.ph.paragraph')}
            rows={4}
          />
          <div className="flex flex-wrap items-center gap-4">
            <AlignPicker value={block.align} onChange={(align) => update({ align })} />
            <label className="flex items-center gap-2 text-sm font-medium">
              <Switch
                checked={block.indent}
                onChange={(indent) => update({ indent })}
                label={t('tpl.paragraph.indent')}
              />
              <span>{t('tpl.paragraph.indent')}</span>
            </label>
          </div>
        </>
      )
    case 'box':
      return (
        <>
          <FieldText
            value={block.title}
            onChange={(title) => update({ title })}
            placeholder={t('tpl.ph.boxTitle')}
            single
          />
          <FieldText
            value={block.text}
            onChange={(text) => update({ text })}
            placeholder={t('tpl.ph.box')}
            rows={5}
          />
        </>
      )
    case 'table':
      return <TableFields block={block} update={update} />
    case 'schedule':
      return (
        <>
          <p className="text-sm text-ink-muted">{t('tpl.schedule.hint')}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {block.columns.map((column, i) => (
              <FieldText
                key={i}
                value={column}
                single
                onChange={(value) =>
                  update({ columns: block.columns.map((item, j) => (j === i ? value : item)) })
                }
                placeholder={t('tpl.schedule.column', { n: String(i + 1) })}
              />
            ))}
          </div>
        </>
      )
    case 'qr':
    case 'photo':
      return (
        <>
          <p className="text-sm text-ink-muted">
            {t(block.type === 'qr' ? 'tpl.qr.hint' : 'tpl.photo.hint')}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-48 flex-1">
              <FieldText
                value={block.caption}
                single
                onChange={(caption) => update({ caption })}
                placeholder={t('tpl.ph.caption')}
              />
            </div>
            <AlignPicker value={block.align} onChange={(align) => update({ align })} />
          </div>
        </>
      )
    case 'pageBreak':
      return <p className="text-sm text-ink-muted">{t('tpl.pageBreak.hint')}</p>
  }
}

/** A table's cells, with rows and columns added or taken away. */
function TableFields({
  block,
  update,
}: {
  block: Extract<Block, { type: 'table' }>
  update: (patch: Partial<Block>) => void
}) {
  const { t } = useI18n()
  const columns = Math.max(1, ...block.rows.map((row) => row.length))
  const rows = block.rows.map((row) => Array.from({ length: columns }, (_, c) => row[c] ?? ''))
  const set = (r: number, c: number, value: string) =>
    update({
      rows: rows.map((row, i) => (i === r ? row.map((cell, j) => (j === c ? value : cell)) : row)),
    })
  return (
    <>
      <FieldText
        value={block.title}
        single
        onChange={(title) => update({ title })}
        placeholder={t('tpl.ph.tableTitle')}
      />
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-1">
          <tbody>
            {rows.map((row, r) => (
              <tr key={r}>
                {row.map((cell, c) => (
                  <td key={c} className="min-w-36 align-top">
                    <FieldText
                      value={cell}
                      rows={1}
                      onChange={(value) => set(r, c, value)}
                      placeholder={
                        block.header && r === 0 ? t('tpl.table.headerCell') : t('tpl.table.cell')
                      }
                      strong={block.header && r === 0}
                    />
                  </td>
                ))}
                <td className="w-8 align-middle">
                  {rows.length > 1 && (
                    <IconButton
                      label={t('tpl.table.removeRow')}
                      danger
                      onClick={() => update({ rows: rows.filter((_, i) => i !== r) })}
                    >
                      <X size={16} />
                    </IconButton>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SmallButton onClick={() => update({ rows: [...rows, Array(columns).fill('')] })}>
          <Plus size={16} />
          {t('tpl.table.addRow')}
        </SmallButton>
        <SmallButton onClick={() => update({ rows: rows.map((row) => [...row, '']) })}>
          <Plus size={16} />
          {t('tpl.table.addColumn')}
        </SmallButton>
        {columns > 1 && (
          <SmallButton onClick={() => update({ rows: rows.map((row) => row.slice(0, -1)) })}>
            <Minus size={16} />
            {t('tpl.table.removeColumn')}
          </SmallButton>
        )}
        <span className="ml-auto">
          <label className="flex items-center gap-2 text-sm font-medium">
            <Switch
              checked={block.header}
              onChange={(header) => update({ header })}
              label={t('tpl.table.header')}
            />
            <span>{t('tpl.table.header')}</span>
          </label>
        </span>
      </div>
    </>
  )
}

function SmallButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-9 items-center gap-1.5 rounded-control border border-line px-3 text-sm font-semibold hover:bg-surface"
    >
      {children}
    </button>
  )
}

/**
 * A block's text box. Shows fields by name («{Ariza raqami}») and keeps them by key; remembers the
 * caret for «Maydon qoʻyish».
 */
function FieldText({
  value,
  onChange,
  placeholder,
  rows = 3,
  single,
  strong,
}: {
  value: string
  onChange: (value: string) => void
  placeholder: string
  rows?: number
  single?: boolean
  strong?: boolean
}) {
  const { t } = useI18n()
  const setActive = useContext(ActiveContext)
  const labelOf = (key: FieldKey) => t(`tpl.field.${key}`)
  const keyOf = useMemo(
    () =>
      new Map(
        (Object.values(FIELD_GROUPS).flat() as FieldKey[]).map((key) => [
          t(`tpl.field.${key}`).toLowerCase(),
          key,
        ]),
      ),
    [t],
  )
  const shown = toEditable(value, labelOf)
  const set = (editable: string) => onChange(fromEditable(editable, keyOf))
  const remember = (el: HTMLInputElement | HTMLTextAreaElement) => {
    setActive?.({ el, set })
  }
  const common = {
    value: shown,
    placeholder,
    'aria-label': placeholder,
    onFocus: (e: { currentTarget: HTMLInputElement | HTMLTextAreaElement }) =>
      remember(e.currentTarget),
    className: cn(textBox, strong && 'font-semibold'),
  }
  if (single) return <input {...common} type="text" onChange={(e) => set(e.target.value)} />
  return (
    <textarea
      {...common}
      rows={Math.max(
        rows,
        Math.min(
          12,
          shown
            .split('\n')
            .reduce(
              (n, line) => n + Math.max(1, Math.ceil(line.length / (rows === 1 ? 26 : 80))),
              0,
            ),
        ),
      )}
      onChange={(e) => set(e.target.value)}
      className={cn(common.className, 'resize-y leading-relaxed')}
    />
  )
}

function AlignPicker({ value, onChange }: { value: Align; onChange: (value: Align) => void }) {
  const { t } = useI18n()
  const items = [
    ['left', AlignLeft],
    ['center', AlignCenter],
    ['right', AlignRight],
  ] as const
  return (
    <div
      role="radiogroup"
      aria-label={t('tpl.align')}
      className="flex rounded-control bg-surface p-1"
    >
      {items.map(([align, Icon]) => (
        <button
          key={align}
          type="button"
          role="radio"
          aria-checked={value === align}
          aria-label={t(`tpl.align.${align}`)}
          title={t(`tpl.align.${align}`)}
          onClick={() => onChange(align)}
          className={cn(
            'grid size-8 place-items-center rounded-lg',
            value === align ? 'bg-canvas text-ink shadow-sm' : 'text-ink-muted hover:text-ink',
          )}
        >
          <Icon size={16} />
        </button>
      ))}
    </div>
  )
}

function Segment({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: { value: string; label: string }[]
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-control bg-surface p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            'h-8 rounded-lg px-3 text-sm font-semibold',
            value === option.value
              ? 'bg-canvas text-ink shadow-sm'
              : 'text-ink-muted hover:text-ink',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
