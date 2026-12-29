import { request } from '../messages'
import { hidePage, showPage } from '../view/curtain'
import { isMarkdownPage } from './detect'

if (isMarkdownPage({ url: location.href, contentType: document.contentType })) {
  hidePage()
  void request('view', {}).then((loaded) => loaded ?? showPage())
}
