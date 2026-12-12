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

const baseClasses = 'content-typography chat-typography break-words text-muted-ink';
const preClasses = '[&_pre]:p-3 [&_pre]:rounded-control [&_pre]:overflow-x-auto [&_pre]:my-3 [&_pre]:bg-panel [&_pre]:border [&_pre]:border-line [&_pre]:text-ink';
const codeClasses = '[&_code]:px-1 [&_code]:py-0.5 [&_code]:rounded [&_code]:text-sm [&_code]:bg-panel [&_code]:text-ink [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:border-none [&_pre_code]:text-inherit';
const typoClasses = '[&_p]:my-2 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_ul]:my-2 [&_ol]:my-2 [&_li]:my-0.5 [&_a]:text-brand-text [&_a]:underline [&_a]:underline-offset-2';
const headingClasses = '[&_h1]:text-xl [&_h2]:text-lg [&_h3]:text-base [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-medium [&_h1]:text-ink [&_h2]:text-ink [&_h3]:text-ink [&_h1]:mt-4 [&_h2]:mt-3 [&_h3]:mt-2 [&_h1]:mb-2 [&_h2]:mb-1.5 [&_h3]:mb-1';
const blockquoteClasses = '[&_blockquote]:border-s-2 [&_blockquote]:border-line [&_blockquote]:ps-3 [&_blockquote]:my-2 [&_blockquote]:text-muted-ink [&_blockquote]:italic';
const hrClasses = '[&_hr]:my-4 [&_hr]:border-line';
const tableClasses = '[&_table]:w-full [&_th]:text-start [&_th]:font-semibold [&_th]:pb-1 [&_td]:py-0.5 [&_tr]:border-b [&_tr]:border-line';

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
