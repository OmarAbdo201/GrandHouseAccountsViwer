import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ToastContainer } from './components/common/ToastContainer';
import { AccountsProvider } from './context/AccountsContext';
import { PreferencesProvider } from './context/PreferencesContext';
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
      <PreferencesProvider>
      <ToastProvider>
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
      </ToastProvider>
      </PreferencesProvider>
    </BrowserRouter>
  );
}
