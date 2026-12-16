import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface MarkdownRendererProps {
  content: string;
  isDark: boolean;
}

function ExternalLink({ href, children }: { href?: string; children?: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

const baseClasses = 'chat-typography break-words text-muted-ink';
const preClasses = '[&_pre]:p-3 [&_pre]:rounded-control [&_pre]:overflow-x-auto [&_pre]:my-3 [&_pre]:bg-panel [&_pre]:border [&_pre]:border-line [&_pre]:text-ink [&_pre]:text-[13px] [&_pre]:[direction:ltr] [&_pre]:text-left';
const codeClasses = '[&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded [&_code]:text-[13px] [&_code]:bg-panel [&_code]:text-ink [&_code]:[unicode-bidi:plaintext] [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:border-none [&_pre_code]:text-inherit';
const typoClasses = '[&_p]:my-2.5 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_p]:[unicode-bidi:plaintext] [&_p]:text-start [&_ul]:my-2 [&_ul]:ps-5 [&_ul]:list-disc [&_ol]:my-2 [&_ol]:ps-5 [&_ol]:list-decimal [&_li]:my-1 [&_li]:[unicode-bidi:plaintext] [&_a]:text-brand-text [&_a]:underline [&_a]:underline-offset-2';
const headingClasses = '[&_h1]:text-[18px] [&_h2]:text-[16px] [&_h3]:text-[15px] [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-medium [&_h1]:text-ink [&_h2]:text-ink [&_h3]:text-ink [&_h1]:mt-4 [&_h2]:mt-3.5 [&_h3]:mt-3 [&_h1]:mb-2 [&_h2]:mb-1.5 [&_h3]:mb-1 [&_h1]:[unicode-bidi:plaintext] [&_h2]:[unicode-bidi:plaintext] [&_h3]:[unicode-bidi:plaintext]';
const blockquoteClasses = '[&_blockquote]:border-s-2 [&_blockquote]:border-line [&_blockquote]:ps-3.5 [&_blockquote]:my-2.5 [&_blockquote]:text-muted-ink [&_blockquote]:[unicode-bidi:plaintext]';
const hrClasses = '[&_hr]:my-4 [&_hr]:border-line';
const tableClasses = '[&_table]:w-full [&_th]:text-start [&_th]:font-semibold [&_th]:text-ink [&_th]:pb-1.5 [&_td]:py-1 [&_tr]:border-b [&_tr]:border-line';

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({ content, isDark: _isDark }) => {
  return (
    <div className={`${baseClasses} ${preClasses} ${codeClasses} ${typoClasses} ${headingClasses} ${blockquoteClasses} ${hrClasses} ${tableClasses}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{ a: ExternalLink }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
};
