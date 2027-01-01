import { providePart } from '../../parts'

// Most of the library runs when a document has code, and not in every document.
providePart('code', async (code, language) => {
  const { highlight } = await import('./highlight')
  return highlight(code, language)
})
