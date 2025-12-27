import React from 'react';
import {
  createBrowserRouter,
  Navigate,
  Outlet,
  RouterProvider,
} from 'react-router-dom';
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

function LoadingScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
    </div>
  );
}

function PublicOnly({ children }: { children: React.ReactElement }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <LoadingScreen />;
  }

  return !user ? children : <Navigate to="/chat" replace />;
}

function RequireAuth({ children }: { children: React.ReactElement }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <LoadingScreen />;
  }

  return user ? children : <Navigate to="/" replace />;
}

function RootLayout() {
  return (
    <AuthProvider>
      <Outlet />
    </AuthProvider>
  );
}

const router = createBrowserRouter(
  [
    {
      element: <RootLayout />,
      children: [
        {
          path: '/',
          element: (
            <PublicOnly>
              <LandingPage />
            </PublicOnly>
          ),
        },
        {
          path: '/login',
          element: (
            <PublicOnly>
              <LoginPage />
            </PublicOnly>
          ),
        },
        {
          path: '/register',
          element: (
            <PublicOnly>
              <RegisterPage />
            </PublicOnly>
          ),
        },
        {
          path: '/lawyer-register',
          element: (
            <PublicOnly>
              <LawyerRegisterPage />
            </PublicOnly>
          ),
        },
        {
          path: '/chat',
          element: (
            <RequireAuth>
              <ChatInterface />
            </RequireAuth>
          ),
        },
        {
          path: '/dashboard',
          element: (
            <RequireAuth>
              <DashboardPage />
            </RequireAuth>
          ),
        },
        {
          path: '/consultation/:id',
          element: (
            <RequireAuth>
              <ConsultationPage />
            </RequireAuth>
          ),
        },
        {
          path: '/book-consultation',
          element: (
            <RequireAuth>
              <BookConsultationPage />
            </RequireAuth>
          ),
        },
        {
          path: '/lawyers',
          element: (
            <RequireAuth>
              <LawyersPage />
            </RequireAuth>
          ),
        },
        {
          path: '/admin/lawyers/pending',
          element: (
            <RequireAuth>
              <PendingLawyersPage />
            </RequireAuth>
          ),
        },
        {
          path: '/lawyer/workspace',
          element: (
            <RequireAuth>
              <LawyerWorkspacePage />
            </RequireAuth>
          ),
        },
      ],
    },
  ],
  {
    future: {
      v7_startTransition: true,
      v7_relativeSplatPath: true,
    } as any,
  },
);

function App() {
  return (
    <RouterProvider
      router={router}
      future={
        {
          v7_startTransition: true,
          v7_relativeSplatPath: true,
        } as any
      }
    />
  );
}

export default App;
