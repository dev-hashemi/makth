import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff } from 'lucide-react';
import { PrivacyModal } from '@components/common';
import { AuthShell } from './AuthShell';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api/v0';

export interface RegisterPageProps {
  onRegister: (email: string, password: string, confirmPassword: string) => Promise<void>;
  onNavigateToLogin: () => void;
  onBack?: () => void;
}

export const RegisterPage: React.FC<RegisterPageProps> = ({
  onRegister,
  onNavigateToLogin,
  onBack,
}) => {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [registrationSuccess, setRegistrationSuccess] = useState(false);

  const getPasswordStrength = (pwd: string): { strength: number; label: string; color: string } => {
    if (!pwd) return { strength: 0, label: '', color: '' };

    let strength = 0;
    if (pwd.length >= 8) strength++;
    if (pwd.length >= 12) strength++;
    if (/[a-z]/.test(pwd) && /[A-Z]/.test(pwd)) strength++;
    if (/\d/.test(pwd)) strength++;
    if (/[^a-zA-Z0-9]/.test(pwd)) strength++;

    if (strength <= 2) {
      return { strength, label: t('Weak'), color: 'bg-danger' };
    }
    if (strength <= 3) {
      return { strength, label: t('Medium'), color: 'bg-brand' };
    }
    return { strength, label: t('Strong'), color: 'bg-success' };
  };

  const passwordStrength = getPasswordStrength(password);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!email || !password || !confirmPassword) {
      setError(t('Please fill in all fields'));
      return;
    }

    if (!email.includes('@') || !email.includes('.')) {
      setError(t('Please enter a valid email address'));
      return;
    }

    if (password.length < 8) {
      setError(t('Password must be at least 8 characters long'));
      return;
    }

    if (password !== confirmPassword) {
      setError(t('Passwords do not match'));
      return;
    }

    setIsLoading(true);
    try {
      await onRegister(email.toLowerCase().trim(), password, confirmPassword);
      setRegistrationSuccess(true);
    } catch (err: any) {
      setError(err.message || t('Failed to register. Please try again.'));
    } finally {
      setIsLoading(false);
    }
  };

  if (registrationSuccess) {
    const [beforeEmail, afterEmail = ''] = t('auth.verificationSent', { email: '\u0000' }).split('\u0000');
    return (
      <AuthShell onBack={onBack}>
        <h1 className="text-[24px] leading-[1.2] tracking-[-0.015em] font-semibold text-ink m-0">
          {t('Check Your Email')}
        </h1>

        <p className="text-[15px] text-muted-ink m-0 leading-[var(--lh-ui,1.6)]">
          {beforeEmail}
          <bdi dir="ltr" className="font-medium text-ink">{email}</bdi>
          {afterEmail}
        </p>

        <button
          type="button"
          onClick={onNavigateToLogin}
          className="btn-primary w-full min-h-[44px] px-5 text-[15px] font-medium cursor-pointer"
        >
          {t('Go to Sign In')}
        </button>
      </AuthShell>
    );
  }

  return (
    <AuthShell onBack={onBack}>
      <h1 className="text-[24px] leading-[1.2] tracking-[-0.015em] font-semibold text-ink m-0">
        {t('Create Account')}
      </h1>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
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
            disabled={isLoading}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="password" className="text-[13px] font-medium text-ink">
            {t('Password')}
          </label>
          <div className="relative" dir="ltr">
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              dir="ltr"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t('At least 8 characters')}
              className="input-field w-full min-h-[44px] pe-11"
              disabled={isLoading}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? t('Hide password') : t('Show password')}
              className="absolute end-1.5 top-1/2 -translate-y-1/2 w-9 h-9 inline-flex items-center justify-center rounded-control text-muted-ink hover:text-ink transition-colors bg-transparent border-0 cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {password && (
            <div className="mt-1">
              <div className="flex gap-1 mb-1">
                {[...Array(5)].map((_, i) => (
                  <div
                    key={i}
                    className={`h-1 flex-1 rounded-full transition-all ${
                      i < passwordStrength.strength
                        ? passwordStrength.color
                        : 'bg-panel'
                    }`}
                  />
                ))}
              </div>
              <p className="text-[12px] text-muted-ink m-0">
                {t('Password strength:')} <span className="font-medium text-ink">{passwordStrength.label}</span>
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="confirmPassword" className="text-[13px] font-medium text-ink">
            {t('Confirm password')}
          </label>
          <div className="relative" dir="ltr">
            <input
              id="confirmPassword"
              type={showConfirmPassword ? 'text' : 'password'}
              dir="ltr"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder={t('Re-enter your password')}
              className="input-field w-full min-h-[44px] pe-11"
              disabled={isLoading}
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword(!showConfirmPassword)}
              aria-label={showConfirmPassword ? t('Hide confirmation') : t('Show confirmation')}
              className="absolute end-1.5 top-1/2 -translate-y-1/2 w-9 h-9 inline-flex items-center justify-center rounded-control text-muted-ink hover:text-ink transition-colors bg-transparent border-0 cursor-pointer"
            >
              {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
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
              <span>{t('Creating account...')}</span>
            </>
          ) : (
            <span>{t('Create account')}</span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            window.location.href = `${API_URL}/auth/google/login`;
          }}
          className="w-full min-h-[44px] px-5 rounded-control border border-line bg-transparent text-ink hover:bg-panel transition-colors inline-flex items-center justify-center gap-2 text-[15px] font-medium cursor-pointer"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
          </svg>
          <span>{t('Continue with Google')}</span>
        </button>
      </form>

      <p className="text-[13px] text-muted-ink m-0 leading-relaxed">
        {t('Your entries remain strictly private.')}{' '}
        <button
          type="button"
          onClick={() => setShowPrivacyModal(true)}
          className="bg-transparent border-0 p-0 text-brand-text hover:underline font-medium cursor-pointer"
        >
          {t('Read Privacy Policy')}
        </button>
      </p>

      <PrivacyModal isOpen={showPrivacyModal} onClose={() => setShowPrivacyModal(false)} />

      <div className="text-[14px] text-ink">
        {t('Already have an account?')}{' '}
        <button
          type="button"
          onClick={onNavigateToLogin}
          className="bg-transparent border-0 p-0 font-medium text-brand-text hover:underline cursor-pointer"
        >
          {t('Sign In')}
        </button>
      </div>
    </AuthShell>
  );
};
