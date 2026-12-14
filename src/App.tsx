import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AccountsProvider } from './context/AccountsContext';
import { AppLayout } from './layouts/AppLayout';
import { DashboardPage } from './pages/DashboardPage';
import { AssignAccountPage } from './pages/AssignAccountPage';
import { ManageAccountsPage } from './pages/ManageAccountsPage';
import { CustomersPage } from './pages/CustomersPage';
import { ActivityHistoryPage } from './pages/ActivityHistoryPage';
import { SettingsPage } from './pages/SettingsPage';

export default function App() {
  return (
    <BrowserRouter>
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
      </AccountsProvider>
    </BrowserRouter>
  );
}
