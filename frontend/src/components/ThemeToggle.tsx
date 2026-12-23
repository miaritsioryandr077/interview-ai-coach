import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

interface ThemeToggleProps {
  className?: string;
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({ className = '' }) => {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? 'Activer le thème clair' : 'Activer le thème sombre'}
      title={isDark ? 'Passer en mode clair' : 'Passer en mode sombre'}
      onClick={toggleTheme}
      className={`relative inline-flex h-9 w-16 shrink-0 items-center rounded-full border border-app-border bg-app-surface-2 p-1 transition-colors focus:outline-none focus:ring-2 focus:ring-brand-500/50 ${className}`}
    >
      <span
        aria-hidden="true"
        className={`absolute left-1 top-1 h-7 w-7 rounded-full bg-app-surface shadow-sm ring-1 ring-app-border-subtle transition-transform duration-200 ease-out ${
          isDark ? 'translate-x-7' : 'translate-x-0'
        }`}
      />
      <span className="relative z-10 flex w-full items-center justify-between px-1">
        <Sun
          aria-hidden="true"
          className={`h-4 w-4 transition-colors ${
            isDark ? 'text-app-subtle' : 'text-amber-500'
          }`}
        />
        <Moon
          aria-hidden="true"
          className={`h-4 w-4 transition-colors ${
            isDark ? 'text-brand-400' : 'text-app-subtle'
          }`}
        />
      </span>
    </button>
  );
};
