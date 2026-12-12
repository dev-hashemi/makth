import React, { createContext, useContext, useState, useRef, useCallback, useMemo } from 'react';

type BeforeLeaveFn = () => Promise<void>;

interface ShellContextValue {
  isWriting: boolean;
  setIsWriting: (writing: boolean) => void;
  registerBeforeLeave: (fn: BeforeLeaveFn | null) => void;
  runBeforeLeave: () => Promise<void>;
}

const ShellContext = createContext<ShellContextValue>({
  isWriting: false,
  setIsWriting: () => {},
  registerBeforeLeave: () => {},
  runBeforeLeave: async () => {},
});

export const ShellProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isWriting, setIsWriting] = useState(false);
  const beforeLeaveRef = useRef<BeforeLeaveFn | null>(null);

  const registerBeforeLeave = useCallback((fn: BeforeLeaveFn | null) => {
    beforeLeaveRef.current = fn;
  }, []);

  const runBeforeLeave = useCallback(async () => {
    if (beforeLeaveRef.current) {
      await beforeLeaveRef.current();
    }
  }, []);

  const value = useMemo<ShellContextValue>(
    () => ({
      isWriting,
      setIsWriting,
      registerBeforeLeave,
      runBeforeLeave,
    }),
    [isWriting, registerBeforeLeave, runBeforeLeave],
  );

  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
};

export function useShell(): ShellContextValue {
  return useContext(ShellContext);
}
