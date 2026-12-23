import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { trustedSourceUrl } from '../data/sourceLinks'

export function GuideText({ body }: { body: string }) {
  return <div className="guide-prose">
    <Markdown skipHtml remarkPlugins={[remarkGfm]}
      urlTransform={(value, attribute) => attribute === 'href' ? trustedSourceUrl(value) : ''}
      components={{
        a: ({ href, children }) => href
          ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>
          : <span>{children}</span>,
        img: ({ alt }) => alt ? <span>{alt}</span> : null,
        table: ({ children }) => <div className="table-scroll" tabIndex={0} role="region" aria-label="攻略表格">
          <table>{children}</table>
        </div>,
      }}
    >{body}</Markdown>
  </div>
}
