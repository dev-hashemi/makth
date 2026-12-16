import { useTranslation } from 'react-i18next';
import { FileText, Sparkles, MessageCircle, Minus, Meh, Bot, EyeOff } from 'lucide-react';
import { VisualSelect, VisualMultiSelect } from './SurveyControls';

export function FeaturesStep({ answers, setAnswer }: { answers: Record<string, unknown>; setAnswer: (k: string, v: unknown) => void }) {
  const { t } = useTranslation();

  return (
    <div className="space-y-4">
      <VisualMultiSelect
        label={t('Which of these did you try?')}
        options={[
          { value: 'Writing entries', label: t('Writing entries'), icon: FileText },
          { value: 'Chat', label: t('Chat'), icon: MessageCircle },
          { value: 'None beyond journaling', label: t('None beyond'), icon: Minus },
        ]}
        value={answers.features_tried as string[] | undefined}
        onChange={v => setAnswer('features_tried', v)}
      />
      <VisualSelect
        label={t('Of the ones you tried, which felt most useful?')}
        options={[
          { value: 'Writing entries', label: t('Writing entries'), icon: FileText },
          { value: 'Chat', label: t('Chat'), icon: MessageCircle },
          { value: 'None beyond journaling', label: t('None beyond'), icon: Minus },
        ]}
        value={answers.features_most_useful as string | undefined}
        onChange={v => setAnswer('features_most_useful', v)}
      />
      <VisualSelect
        label={t("Did the AI's responses feel specific to you or generic?")}
        options={[
          { value: 'Specific to me', label: t('Specific to me'), icon: Sparkles },
          { value: 'Somewhat personal', label: t('Somewhat personal'), icon: Meh },
          { value: 'Generic boilerplate', label: t('Generic'), icon: Bot },
          { value: "Didn't try AI", label: t("Didn't try AI"), icon: EyeOff },
        ]}
        value={answers.ai_personalization as string | undefined}
        onChange={v => setAnswer('ai_personalization', v)}
      />
      <VisualSelect
        label={t('Did the AI chat feel like a real conversation or more like a scripted bot?')}
        options={[
          { value: 'Real conversation', label: t('Real convo'), icon: MessageCircle },
          { value: 'Somewhere in between', label: t('In between'), icon: Meh },
          { value: 'Scripted', label: t('Scripted'), icon: Bot },
          { value: "Didn't try it", label: t("Didn't try it"), icon: EyeOff },
        ]}
        value={answers.chat_realism as string | undefined}
        onChange={v => setAnswer('chat_realism', v)}
      />
    </div>
  );
}
