import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { UserDto } from '@acevector/shared';
import { AuthProvider } from '../src/auth/AuthContext';
import { Layout } from '../src/components/Layout';
import { ProtectedRoute } from '../src/components/ProtectedRoute';

function renderWithAuth(user: UserDto | null, initialEntry = '/library') {
  return render(
    <AuthProvider initialUser={user} skipInitialFetch>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/login" element={<div>Login Screen</div>} />
          <Route
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route path="/library" element={<div>Library Screen</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe('ProtectedRoute & Role Navigation (F1)', () => {
  it('redirects unauthenticated users to login', () => {
    renderWithAuth(null, '/library');
    expect(screen.getByText('Login Screen')).toBeInTheDocument();
    expect(screen.queryByText('Library Screen')).not.toBeInTheDocument();
  });

  it('shows learner navigation items for learner role', () => {
    renderWithAuth({
      id: 'u1',
      name: 'Learner One',
      email: 'learner@example.com',
      role: 'learner',
    });

    expect(screen.getByRole('link', { name: 'Library' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ask' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'My Courses' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'My Performance' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Sources' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Learners' })).not.toBeInTheDocument();
  });

  it('shows admin navigation items for admin role', () => {
    renderWithAuth({
      id: 'u2',
      name: 'Admin One',
      email: 'admin@example.com',
      role: 'admin',
    });

    expect(screen.getByRole('link', { name: 'Library' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ask' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sources' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Courses' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Learners' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Analytics' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'My Courses' })).not.toBeInTheDocument();
  });
});
