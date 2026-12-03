import { Button } from '@/shared/ui/Button'

/** Cancel and save at the right of a debt dialog's footer. */
export const footer = (onClose: () => void, onSave: () => void, cancel: string, save: string) => (
  <>
    <Button size="sm" variant="ghost" className="ml-auto px-4!" onClick={onClose}>
      {cancel}
    </Button>
    <Button size="sm" className="px-4!" onClick={onSave}>
      {save}
    </Button>
  </>
)
