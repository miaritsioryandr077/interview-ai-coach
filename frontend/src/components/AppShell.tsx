import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Brand, Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { ThemeToggle } from './ThemeToggle';

const AUTH_ROUTES = ['/login', '/register'];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { user } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isAuthPage = AUTH_ROUTES.includes(location.pathname);
  const showAppChrome = Boolean(user) && !isAuthPage;

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  if (showAppChrome) {
    return (
      <div className="min-h-screen bg-app-bg text-app-text">
        <Sidebar open={mobileOpen} onClose={() => setMobileOpen(false)} />
        <div className="flex min-h-screen flex-col lg:pl-64">
          <Topbar onOpenSidebar={() => setMobileOpen(true)} />
          <main className="flex-1">{children}</main>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-app-bg text-app-text">
      {isAuthPage && (
        <header className="sticky top-0 z-30 h-16 border-b border-app-border bg-app-surface/80 backdrop-blur-md">
          <div className="flex h-full items-center justify-between px-4 sm:px-6">
            <Brand />
            <ThemeToggle />
          </div>
        </header>
      )}
      <main className="flex-1">{children}</main>
    </div>
  );
};
