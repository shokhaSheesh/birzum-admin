import { FIELD_KEYS, type FieldKey } from '@/entities/documents/templates'

/**
 * Admins edit block text with fields shown by name, «{Ariza raqami}», while it is kept with the
 * field's key, «{{applicationNumber}}». The two convert both ways without loss, so the caret stays
 * put while typing.
 */
export function toEditable(text: string, labelOf: (key: FieldKey) => string) {
  return text.replace(/\{\{([a-zA-Z]+)\}\}/g, (whole, key: string) =>
    FIELD_KEYS.includes(key as FieldKey) ? `{${labelOf(key as FieldKey)}}` : whole,
  )
}

export function fromEditable(text: string, keyOf: Map<string, FieldKey>) {
  return text.replace(/(?<!\{)\{([^{}\n]+)\}(?!\})/g, (whole, label: string) => {
    const key = keyOf.get(label.trim().toLowerCase())
    return key ? `{{${key}}}` : whole
  })
}
