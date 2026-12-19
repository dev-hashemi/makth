import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { WaitMark } from '@components/common';
import { AuthShell } from './AuthShell';

export interface EmailVerificationPageProps {
  verificationToken?: string;
  onVerifyEmail: (token: string) => Promise<void>;
  onResendVerification: (email: string) => Promise<void>;
  onNavigateToLogin: () => void;
  onBack?: () => void;
}

type VerificationStatus = 'verifying' | 'success' | 'error' | 'expired';

export const EmailVerificationPage: React.FC<EmailVerificationPageProps> = ({
  verificationToken,
  onVerifyEmail,
  onResendVerification,
  onNavigateToLogin,
  onBack,
}) => {
  const { t } = useTranslation();
  const [status, setStatus] = useState<VerificationStatus>('verifying');
  const [email, setEmail] = useState('');
  const [isResending, setIsResending] = useState(false);
  const [resendSuccess, setResendSuccess] = useState(false);
  const [error, setError] = useState('');
  const verifiedRef = useRef(false);

  const verifyEmail = useCallback(async (token: string) => {
    setStatus('verifying');
    try {
      await onVerifyEmail(token);
      setStatus('success');
    } catch (err: any) {
      if (err.message?.includes('expired')) {
        setStatus('expired');
      } else {
        setStatus('error');
        setError(err.message || t('Verification failed'));
      }
    }
  }, [onVerifyEmail, t]);

  useEffect(() => {
    if (verificationToken && !verifiedRef.current) {
      verifiedRef.current = true;
      verifyEmail(verificationToken);
    }
  }, [verificationToken, verifyEmail]);

  const handleResendVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!email || !email.includes('@')) {
      setError(t('Please enter a valid email address'));
      return;
    }

    setIsResending(true);
    try {
      await onResendVerification(email);
      setResendSuccess(true);
    } catch (err: any) {
      setError(err.message || t('Failed to resend verification email'));
    } finally {
      setIsResending(false);
    }
  };

  const renderContent = () => {
    switch (status) {
      case 'verifying':
        return (
          <>
            <h1 className="text-[24px] leading-[1.2] tracking-[-0.015em] font-semibold text-ink m-0">
              {t('Verifying Your Email')}
            </h1>
            <WaitMark size={24} label={t('Please wait while we verify your email address...')} />
          </>
        );

      case 'success':
        return (
          <>
            <h1 className="text-[24px] leading-[1.2] tracking-[-0.015em] font-semibold text-ink m-0">
              {t('Email Verified')}
            </h1>
            <p className="text-[15px] text-muted-ink m-0 leading-[var(--lh-ui,1.6)]">
              {t('Your email has been verified. You can now sign in to your account.')}
            </p>
            <button
              type="button"
              onClick={onNavigateToLogin}
              className="btn-primary w-full min-h-[44px] px-5 text-[15px] font-medium cursor-pointer"
            >
              {t('Sign In')}
            </button>
          </>
        );

      case 'expired':
        return (
          <>
            <h1 className="text-[24px] leading-[1.2] tracking-[-0.015em] font-semibold text-ink m-0">
              {t('Link Expired')}
            </h1>
            <p className="text-[15px] text-muted-ink m-0 leading-[var(--lh-ui,1.6)]">
              {t('This verification link has expired. Enter your email to request a new one.')}
            </p>

            {resendSuccess ? (
              <p className="text-[14px] text-success m-0">
                {t('Verification email sent. Check your inbox.')}
              </p>
            ) : (
              <form onSubmit={handleResendVerification} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="email" className="text-[13px] font-medium text-ink">
                    {t('Email address')}
                  </label>
                  <input
                    id="email"
                    type="email"
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t('you@example.com')}
                    className="input-field w-full min-h-[44px]"
                    disabled={isResending}
                  />
                </div>

                {error && (
                  <p role="alert" className="text-[13px] text-danger m-0">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={isResending}
                  className="btn-primary w-full min-h-[44px] px-5 text-[15px] font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {isResending ? (
                    <>
                      <span className="w-4 h-4 border-2 border-paper border-t-transparent rounded-full animate-spin" />
                      <span>{t('Sending...')}</span>
                    </>
                  ) : (
                    <span>{t('Resend verification')}</span>
                  )}
                </button>
              </form>
            )}

            <button
              type="button"
              onClick={onNavigateToLogin}
              className="self-start bg-transparent border-0 p-0 text-[14px] text-brand-text hover:underline cursor-pointer"
            >
              {t('Back to Sign In')}
            </button>
          </>
        );

      case 'error':
      default:
        return (
          <>
            <h1 className="text-[24px] leading-[1.2] tracking-[-0.015em] font-semibold text-ink m-0">
              {t('Verification Failed')}
            </h1>
            <p className="text-[15px] text-muted-ink m-0 leading-[var(--lh-ui,1.6)]">
              {t("We couldn't verify your email address. The link may be invalid or has already been used.")}
            </p>
            <button
              type="button"
              onClick={onNavigateToLogin}
              className="btn-primary w-full min-h-[44px] px-5 text-[15px] font-medium cursor-pointer"
            >
              {t('Back to Sign In')}
            </button>
            <p className="text-[13px] text-muted-ink m-0">
              {t('Need help?')}{' '}
              {/* Placeholder support email until the final domain is configured */}
              <a href="mailto:support@makth.example.com" className="text-brand-text hover:underline">
                {t('Contact support')}
              </a>
            </p>
          </>
        );
    }
  };

  return <AuthShell onBack={onBack}>{renderContent()}</AuthShell>;
};
