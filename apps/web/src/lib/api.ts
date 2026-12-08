import axios from 'axios';

const defaultBaseURL =
  typeof window !== 'undefined' && window.location.pathname.startsWith('/licitaweb')
    ? '/licitaweb/api'
    : '/api';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || defaultBaseURL,
});

// Interceptor para injetar token JWT e x-empresa-id
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('@licitaweb:token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  const empresaAtivaId = localStorage.getItem('@licitaweb:empresa_ativa_id');
  if (empresaAtivaId) {
    config.headers['x-empresa-id'] = empresaAtivaId;
  }

  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('@licitaweb:token');
      // Redireciona ou notifica se necessário
    }
    return Promise.reject(error);
  }
);
