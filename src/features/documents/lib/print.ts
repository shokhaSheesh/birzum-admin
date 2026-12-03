/** Opens the document alone in a new window and prints it (or saves it as PDF). */
export function printDocument(node: HTMLElement | null, title: string) {
  if (!node) return
  const win = window.open('', '_blank', 'width=900,height=1000')
  if (!win) return
  const styles = [...document.querySelectorAll('style, link[rel="stylesheet"]')]
    .map((item) => item.outerHTML)
    .join('')
  win.document.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>${styles}<style>@page{size:A4;margin:14mm}body{background:#fff}.doc-page{padding:0!important;max-width:none!important}.doc-break{break-after:page;visibility:hidden;margin:0!important}</style></head><body>${node.innerHTML}</body></html>`,
  )
  win.document.close()
  // Give the copied styles a moment to apply
  win.setTimeout(() => {
    win.focus()
    win.print()
  }, 300)
}
