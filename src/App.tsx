import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AccessGate } from './components/auth/AccessGate';
import { ToastContainer } from './components/common/ToastContainer';
import { AccountsProvider } from './context/AccountsContext';
import { ToastProvider } from './context/ToastContext';
import { AppLayout } from './layouts/AppLayout';
import { ActivityHistoryPage } from './pages/ActivityHistoryPage';
import { AssignAccountPage } from './pages/AssignAccountPage';
import { CustomersPage } from './pages/CustomersPage';
import { DashboardPage } from './pages/DashboardPage';
import { ManageAccountsPage } from './pages/ManageAccountsPage';
import { SettingsPage } from './pages/SettingsPage';

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AccessGate>
        <AccountsProvider>
          <AppLayout>
            <Routes>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/assign" element={<AssignAccountPage />} />
              <Route path="/accounts" element={<ManageAccountsPage />} />
              <Route path="/customers" element={<CustomersPage />} />
              <Route path="/history" element={<ActivityHistoryPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </AppLayout>
          <ToastContainer />
        </AccountsProvider>
        </AccessGate>
      </ToastProvider>
    </BrowserRouter>
  );
}
