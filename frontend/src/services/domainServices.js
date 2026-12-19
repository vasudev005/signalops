import api from './api';

export const dashboardService = {
  async getStats(params = {}) {
    const res = await api.get('/dashboard/stats', { params });
    return res.data.data;
  },
  async getTrends(params = {}) {
    const res = await api.get('/dashboard/trends', { params });
    return res.data.data;
  }
};

export const serviceService = {
  async list(params = {}) {
    const res = await api.get('/services', { params });
    return res.data.data;
  },
  async getById(id) {
    const res = await api.get(`/services/${id}`);
    return res.data.data;
  },
  async create(payload) {
    const res = await api.post('/services', payload);
    return res.data.data;
  },
  async update(id, payload) {
    const res = await api.patch(`/services/${id}`, payload);
    return res.data.data;
  },
  async deactivate(id) {
    const res = await api.delete(`/services/${id}`);
    return res.data.data;
  },
  async rotateKey(id) {
    const res = await api.post(`/services/${id}/rotate-key`);
    return res.data.data;
  }
};

export const alertService = {
  async list(params = {}) {
    const res = await api.get('/alerts', { params });
    return res.data.data;
  },
  async getById(id) {
    const res = await api.get(`/alerts/${id}`);
    return res.data.data;
  },
  async getEvents(id, params = {}) {
    const res = await api.get(`/alerts/${id}/events`, { params });
    return res.data.data;
  },
  async submitManual(payload) {
    const res = await api.post('/alerts/manual', payload);
    return res.data.data;
  }
};

export const incidentService = {
  async list(params = {}) {
    const res = await api.get('/incidents', { params });
    return res.data.data;
  },
  async getById(id) {
    const res = await api.get(`/incidents/${id}`);
    return res.data.data;
  },
  async getRecommendations(id) {
    const res = await api.get(`/incidents/${id}/recommendations`);
    return res.data.data;
  },
  async assign(id, assigneeId) {
    const res = await api.patch(`/incidents/${id}/assign`, { assigneeId });
    return res.data.data;
  },
  async acknowledge(id, note = '') {
    const res = await api.patch(`/incidents/${id}/acknowledge`, { note });
    return res.data.data;
  },
  async updateStatus(id, status, note = '') {
    const res = await api.patch(`/incidents/${id}/status`, { status, note });
    return res.data.data;
  },
  async resolve(id, resolutionNotes) {
    const res = await api.patch(`/incidents/${id}/resolve`, { resolutionNotes });
    return res.data.data;
  }
};

export const userService = {
  async list(params = {}) {
    const res = await api.get('/users', { params });
    return res.data.data;
  },
  async create(payload) {
    const res = await api.post('/users', payload);
    return res.data.data;
  },
  async getById(id) {
    const res = await api.get(`/users/${id}`);
    return res.data.data;
  },
  async update(id, payload) {
    const res = await api.patch(`/users/${id}`, payload);
    return res.data.data;
  },
  async listEngineers(params = {}) {
    const res = await api.get('/users/engineers', { params });
    return res.data.data;
  }
};

export const escalationService = {
  async listPolicies() {
    const res = await api.get('/escalation-policies');
    return res.data.data;
  },
  async createPolicy(payload) {
    const res = await api.post('/escalation-policies', payload);
    return res.data.data;
  },
  async updatePolicy(id, payload) {
    const res = await api.patch(`/escalation-policies/${id}`, payload);
    return res.data.data;
  },
  async checkNow() {
    const res = await api.post('/escalations/check');
    return res.data.data;
  }
};

export const notificationService = {
  async list(params = {}) {
    const res = await api.get('/notifications', { params });
    return res.data.data;
  },
  async markRead(id) {
    const res = await api.patch(`/notifications/${id}/read`);
    return res.data.data;
  },
  async markAllRead() {
    const res = await api.patch('/notifications/read-all');
    return res.data.data;
  }
};

export const activityService = {
  async list(params = {}) {
    const res = await api.get('/activity-logs', { params });
    return res.data.data;
  }
};

export const organizationService = {
  async getCurrent() {
    const res = await api.get('/organizations/current');
    return res.data.data;
  },
  async updateCurrent(payload) {
    const res = await api.patch('/organizations/current', payload);
    return res.data.data;
  }
};
