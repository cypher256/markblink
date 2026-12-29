export function download(name: string, html: string): void {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }))
  link.download = name
  // The page lets go of the file when it closes. Nothing tells when Chrome is done with it before.
  link.click()
}
