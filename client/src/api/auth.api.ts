import type { LoginInput, LoginResponse, PublicUser } from '@shared/orders';
import { request } from './http';

export const authApi = {
  login: (credentials: LoginInput) => request<LoginResponse>('/auth/login', { method: 'POST', body: credentials }),
  me: () => request<PublicUser>('/auth/me'),
};
