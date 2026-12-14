import React, { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { LoginPage } from './LoginPage';
import { RegisterPage } from './RegisterPage';
import { EmailVerificationPage } from './EmailVerificationPage';

export type AuthView = 'login' | 'register' | 'verify-email';

export interface AuthContainerProps {
  onAuthSuccess: () => void;
  onBack?: () => void;
  initialView?: AuthView;
  verificationToken?: string;
}

export const AuthContainer: React.FC<AuthContainerProps> = ({
  onAuthSuccess,
  onBack,
  initialView = 'login',
  verificationToken,
}) => {
  const [currentView, setCurrentView] = useState<AuthView>(
    verificationToken ? 'verify-email' : initialView
  );

  const { login, register, verifyEmail, resendVerification } = useAuth();

  const handleLogin = async (email: string, password: string) => {
    await login(email, password);
    onAuthSuccess();
  };

  const handleRegister = async (email: string, password: string, confirmPassword: string) => {
    await register(email, password, confirmPassword);
  };

  const handleVerifyEmail = async (token: string) => {
    await verifyEmail(token);
  };

  const handleResendVerification = async (email: string) => {
    await resendVerification(email);
  };

  const renderView = () => {
    switch (currentView) {
      case 'login':
        return (
          <LoginPage
            onLogin={handleLogin}
            onNavigateToRegister={() => setCurrentView('register')}
            onBack={onBack}
          />
        );

      case 'register':
        return (
          <RegisterPage
            onRegister={handleRegister}
            onNavigateToLogin={() => setCurrentView('login')}
            onBack={onBack}
          />
        );

      case 'verify-email':
        return (
          <EmailVerificationPage
            verificationToken={verificationToken}
            onVerifyEmail={handleVerifyEmail}
            onResendVerification={handleResendVerification}
            onNavigateToLogin={() => setCurrentView('login')}
            onBack={onBack}
          />
        );

      default:
        return null;
    }
  };

  return <>{renderView()}</>;
};
