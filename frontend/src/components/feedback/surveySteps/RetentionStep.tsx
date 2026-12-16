import { useTranslation } from 'react-i18next';
import { ThumbsUp, Meh, ThumbsDown } from 'lucide-react';
import { VisualTernary } from './SurveyControls';

export function RetentionStep({ answers, setAnswer }: { answers: Record<string, unknown>; setAnswer: (k: string, v: unknown) => void }) {
  const { t } = useTranslation();

  return (
    <div className="space-y-4">
      <VisualTernary
        label={t('Would you keep using this if it were free?')}
        options={[
          { value: 'Yes', label: t('Yes'), icon: ThumbsUp },
          { value: 'Maybe', label: t('Maybe'), icon: Meh },
          { value: 'No', label: t('No'), icon: ThumbsDown },
        ]}
        value={answers.would_use_free as string | undefined}
        onChange={v => setAnswer('would_use_free', v)}
      />
      <VisualTernary
        label={t('Would you pay for it?')}
        options={[
          { value: 'Yes', label: t('Yes'), icon: ThumbsUp },
          { value: 'Maybe, depends on price', label: t('Depends'), icon: Meh },
          { value: 'No', label: t('No'), icon: ThumbsDown },
        ]}
        value={answers.would_pay as string | undefined}
        onChange={v => setAnswer('would_pay', v)}
      />
    </div>
  );
}
