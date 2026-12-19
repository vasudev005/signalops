import api, { setCsrfToken } from './api';

export const authService = {
  async getBootstrapStatus() {
    const res = await api.get('/auth/bootstrap-status');
    return res.data.data;
  },

  async bootstrap(payload) {
    const res = await api.post('/auth/bootstrap', payload);
    return res.data.data;
  },

  async login(credentials) {
    const res = await api.post('/auth/login', credentials);
    if (res.data?.data?.csrfToken) {
      setCsrfToken(res.data.data.csrfToken);
    }
    return res.data.data;
  },

  async logout() {
    await api.post('/auth/logout');
    setCsrfToken(null);
  },

  async me() {
    const res = await api.get('/auth/me');
    if (res.data?.data?.csrfToken) {
      setCsrfToken(res.data.data.csrfToken);
    }
    return res.data.data;
  },

  async changePassword(payload) {
    const res = await api.patch('/auth/change-password', payload);
    if (res.data?.data?.csrfToken) {
      setCsrfToken(res.data.data.csrfToken);
    }
    return res.data.data;
  }
};
