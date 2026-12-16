import React from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Check } from 'lucide-react';

interface CopyButtonProps {
  messageId: string;
  content: string;
  copiedId: string | null;
  onCopy: (id: string, content: string) => void;
}

export const CopyButton: React.FC<CopyButtonProps> = ({ messageId, content, copiedId, onCopy }) => {
  const { t } = useTranslation();

  return (
    <button
      type="button"
      onClick={() => onCopy(messageId, content)}
      aria-label={t('Copy message')}
      title={t('Copy')}
      className="md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 transition-opacity p-1.5 rounded-control hover:bg-panel text-muted-ink hover:text-ink"
    >
      {copiedId === messageId ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
    </button>
  );
};
