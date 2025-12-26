import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { useAuth } from './hooks/useAuth';
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import ChatInterface from './pages/ChatInterface';
import DashboardPage from './pages/DashboardPage';
import ConsultationPage from './pages/ConsultationPage';
import BookConsultationPage from './pages/BookConsultationPage';
import LawyersPage from './pages/LawyersPage';
import LawyerRegisterPage from './pages/LawyerRegisterPage';
import PendingLawyersPage from './pages/admin/PendingLawyersPage';
import LawyerWorkspacePage from './pages/lawyer/LawyerWorkspacePage';

function AppRoutes() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/" element={!user ? <LandingPage /> : <Navigate to="/chat" />} />
      <Route path="/login" element={!user ? <LoginPage /> : <Navigate to="/chat" />} />
      <Route path="/register" element={!user ? <RegisterPage /> : <Navigate to="/chat" />} />
      <Route path="/lawyer-register" element={!user ? <LawyerRegisterPage /> : <Navigate to="/chat" />} />
      <Route
        path="/chat"
        element={user ? <ChatInterface /> : <Navigate to="/" />}
      />
      <Route
        path="/dashboard"
        element={user ? <DashboardPage /> : <Navigate to="/" />}
      />
      <Route
        path="/consultation/:id"
        element={user ? <ConsultationPage /> : <Navigate to="/" />}
      />
      <Route
        path="/book-consultation"
        element={user ? <BookConsultationPage /> : <Navigate to="/" />}
      />
      <Route
        path="/lawyers"
        element={user ? <LawyersPage /> : <Navigate to="/" />}
      />
      <Route
        path="/admin/lawyers/pending"
        element={user ? <PendingLawyersPage /> : <Navigate to="/" />}
      />
      <Route
        path="/lawyer/workspace"
        element={user ? <LawyerWorkspacePage /> : <Navigate to="/" />}
      />
    </Routes>
  );
}

function App() {
  return (
    <Router>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </Router>
  );
}

export default App;
