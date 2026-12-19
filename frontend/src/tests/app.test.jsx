import { describe, expect, test, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import { AppRoutes } from '../App';
import { authService } from '../services/authService';
import {
  alertService,
  dashboardService,
  incidentService,
  notificationService,
  serviceService
} from '../services/domainServices';

vi.mock('../services/authService', () => ({
  authService: {
    getBootstrapStatus: vi.fn(),
    bootstrap: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
    me: vi.fn(),
    changePassword: vi.fn()
  }
}));

vi.mock('../services/domainServices', () => ({
  dashboardService: {
    getStats: vi.fn(),
    getTrends: vi.fn()
  },
  serviceService: {
    list: vi.fn(),
    getById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    deactivate: vi.fn(),
    rotateKey: vi.fn()
  },
  alertService: {
    list: vi.fn(),
    getById: vi.fn(),
    getEvents: vi.fn(),
    submitManual: vi.fn()
  },
  incidentService: {
    list: vi.fn(),
    getById: vi.fn(),
    getRecommendations: vi.fn(),
    assign: vi.fn(),
    acknowledge: vi.fn(),
    updateStatus: vi.fn(),
    resolve: vi.fn()
  },
  userService: {
    list: vi.fn(),
    create: vi.fn(),
    getById: vi.fn(),
    update: vi.fn(),
    listEngineers: vi.fn()
  },
  escalationService: {
    listPolicies: vi.fn(),
    createPolicy: vi.fn(),
    updatePolicy: vi.fn(),
    checkNow: vi.fn()
  },
  notificationService: {
    list: vi.fn(),
    markRead: vi.fn(),
    markAllRead: vi.fn()
  },
  activityService: {
    list: vi.fn()
  },
  organizationService: {
    getCurrent: vi.fn(),
    updateCurrent: vi.fn()
  }
}));

function renderApp(initialPath = '/') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <ToastProvider>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>
  );
}

describe('SignalOps Frontend Flows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    notificationService.list.mockResolvedValue({ items: [], unreadCount: 0 });
  });

  test('Redirects unauthenticated users to /login and performs login flow', async () => {
    authService.me.mockRejectedValueOnce(new Error('Unauthorized'));
    authService.getBootstrapStatus.mockResolvedValue({ needsBootstrap: false });
    authService.login.mockResolvedValue({
      user: {
        id: 'u1',
        name: 'Priya Nair',
        email: 'priya@signalops.io',
        role: 'ENGINEER'
      },
      organization: { id: 'o1', name: 'Acme SRE', slug: 'acme-sre' },
      csrfToken: 'csrf-123'
    });
    dashboardService.getStats.mockResolvedValue({
      summary: {
        totalAlerts: 4,
        activeAlerts: 2,
        openIncidents: 1,
        criticalIncidents: 1,
        resolvedIncidents: 0,
        avgAcknowledgementTimeMinutes: null,
        avgResolutionTimeMinutes: null
      },
      distributions: {
        incidentsByPriority: [{ priority: 'P1', count: 1 }],
        incidentsByStatus: [{ status: 'OPEN', count: 1 }],
        alertsBySeverity: [{ severity: 'CRITICAL', count: 2 }]
      },
      serviceHealth: []
    });
    dashboardService.getTrends.mockResolvedValue({ timeline: [] });
    serviceService.list.mockResolvedValue({ items: [] });

    renderApp('/incidents');

    await waitFor(() => {
      expect(screen.getByText(/Sign in to Console/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Work Email/i), {
      target: { value: 'priya@signalops.io' }
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: 'StrongPassword!1' }
    });
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));

    await waitFor(() => {
      expect(authService.login).toHaveBeenCalledWith({
        email: 'priya@signalops.io',
        password: 'StrongPassword!1'
      });
      expect(screen.getByText(/Operational Dashboard/i)).toBeInTheDocument();
    });
  });

  test('Enforces role-protected routing on /users for ENGINEER role', async () => {
    authService.me.mockResolvedValue({
      user: { id: 'u1', name: 'Eng User', email: 'eng@acme.io', role: 'ENGINEER' },
      organization: { id: 'o1', name: 'Acme', slug: 'acme' }
    });
    dashboardService.getStats.mockResolvedValue({
      summary: {},
      distributions: {},
      serviceHealth: []
    });
    dashboardService.getTrends.mockResolvedValue({ timeline: [] });
    serviceService.list.mockResolvedValue({ items: [] });

    renderApp('/users');

    await waitFor(() => {
      expect(screen.getByText(/Operational Dashboard/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Add User/i)).not.toBeInTheDocument();
  });

  test('Submits manual alert through modal and refreshes alerts list', async () => {
    authService.me.mockResolvedValue({
      user: { id: 'u1', name: 'Ops Mgr', email: 'mgr@acme.io', role: 'MANAGER' },
      organization: { id: 'o1', name: 'Acme', slug: 'acme' }
    });
    alertService.list.mockResolvedValue({
      items: [],
      pagination: { page: 1, totalPages: 1, total: 0 }
    });
    serviceService.list.mockResolvedValue({
      items: [{ _id: 'svc1', name: 'checkout-api', environment: 'PRODUCTION' }]
    });
    alertService.submitManual.mockResolvedValue({
      alert: { _id: 'a1', occurrenceCount: 1 },
      deduplicated: false
    });

    renderApp('/alerts');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Submit Manual Alert/i })).toBeEnabled();
    });

    fireEvent.click(screen.getByRole('button', { name: /Submit Manual Alert/i }));

    fireEvent.change(screen.getByPlaceholderText(/High error rate on \/checkout/i), {
      target: { value: 'Elevated 503 responses' }
    });
    fireEvent.click(screen.getByRole('button', { name: /^Submit Alert$/i }));

    await waitFor(() => {
      expect(alertService.submitManual).toHaveBeenCalledWith(
        expect.objectContaining({
          serviceId: 'svc1',
          title: 'Elevated 503 responses'
        })
      );
    });
  });

  test('Handles incident lifecycle actions and API error/retry states', async () => {
    authService.me.mockResolvedValue({
      user: { id: 'u1', name: 'Ops Mgr', email: 'mgr@acme.io', role: 'MANAGER' },
      organization: { id: 'o1', name: 'Acme', slug: 'acme' }
    });

    // First call fails to verify API error state + retry
    incidentService.getById.mockRejectedValueOnce({
      response: { data: { message: 'Temporary database timeout' } }
    });
    incidentService.getRecommendations.mockResolvedValue({ items: [] });

    renderApp('/incidents/inc1');

    await waitFor(() => {
      expect(screen.getByText(/Unable to load view/i)).toBeInTheDocument();
      expect(screen.getByText(/Temporary database timeout/i)).toBeInTheDocument();
    });

    // Second call succeeds with OPEN incident
    incidentService.getById.mockResolvedValue({
      incident: {
        _id: 'inc1',
        incidentNumber: 'INC-0001',
        title: 'Database Pool Saturation',
        priority: 'P1',
        severity: 'CRITICAL',
        status: 'OPEN',
        environment: 'PRODUCTION',
        priorityReason: 'P1 assigned: CRITICAL alert on CRITICAL PRODUCTION service.',
        escalationLevel: 0,
        createdAt: new Date().toISOString(),
        serviceId: { _id: 'svc1', name: 'orders-db' }
      },
      alerts: [],
      timeline: [],
      escalations: []
    });
    incidentService.acknowledge.mockResolvedValue({
      incident: { _id: 'inc1', status: 'ACKNOWLEDGED' }
    });

    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));

    await waitFor(() => {
      expect(screen.getByText(/INC-0001: Database Pool Saturation/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Acknowledge Incident/i }));

    await waitFor(() => {
      expect(incidentService.acknowledge).toHaveBeenCalledWith('inc1', '');
    });
  });
});
