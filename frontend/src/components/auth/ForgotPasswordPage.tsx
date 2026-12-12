import React, { useState } from 'react';
import { AuthShell } from './AuthShell';

export interface ForgotPasswordPageProps {
  onResetPassword: (email: string) => Promise<void>;
  onNavigateToLogin: () => void;
  onBack?: () => void;
}

export const ForgotPasswordPage: React.FC<ForgotPasswordPageProps> = ({
  onResetPassword,
  onNavigateToLogin,
  onBack,
}) => {
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [resetSent, setResetSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!email) {
      setError('Please enter your email address');
      return;
    }

    if (!email.includes('@') || !email.includes('.')) {
      setError('Please enter a valid email address');
      return;
    }

    setIsLoading(true);
    try {
      await onResetPassword(email.toLowerCase().trim());
      setResetSent(true);
    } catch (err: any) {
      setError(err.message || 'Failed to send reset email. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  if (resetSent) {
    return (
      <AuthShell onBack={onBack}>
        <h1 className="text-[24px] leading-[1.2] tracking-[-0.015em] font-semibold text-ink m-0">
          Check Your Email
        </h1>

        <p className="text-[15px] text-muted-ink m-0 leading-[1.6]">
          We sent password reset instructions to <strong className="font-medium text-ink">{email}</strong>. The link expires in 1 hour.
        </p>

        <button
          type="button"
          onClick={onNavigateToLogin}
          className="btn-primary w-full min-h-[44px] px-5 text-[15px] font-medium cursor-pointer"
        >
          Back to Sign In
        </button>

        <p className="text-[13px] text-muted-ink m-0">
          Didn&apos;t receive the email?{' '}
          <button
            type="button"
            onClick={() => setResetSent(false)}
            className="bg-transparent border-0 p-0 text-brand-text hover:underline cursor-pointer"
          >
            Try again
          </button>
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell onBack={onBack}>
      <h1 className="text-[24px] leading-[1.2] tracking-[-0.015em] font-semibold text-ink m-0">
        Reset your password
      </h1>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="email" className="text-[13px] font-medium text-ink">
            Email address
          </label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="input-field w-full min-h-[44px]"
            disabled={isLoading}
            autoFocus
          />
        </div>

        {error && (
          <p role="alert" className="text-[13px] text-danger m-0">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={isLoading}
          className="btn-primary w-full min-h-[44px] px-5 text-[15px] font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          {isLoading ? (
            <>
              <span className="w-4 h-4 border-2 border-paper border-t-transparent rounded-full animate-spin" />
              <span>Sending...</span>
            </>
          ) : (
            <span>Send reset link</span>
          )}
        </button>
      </form>

      <button
        type="button"
        onClick={onNavigateToLogin}
        className="self-start bg-transparent border-0 p-0 text-[14px] text-brand-text hover:underline cursor-pointer"
      >
        Back to Sign In
      </button>
    </AuthShell>
  );
};
