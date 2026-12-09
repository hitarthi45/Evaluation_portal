import { apiClient } from './api.client.js';
import { User } from '../types/index.js';

export interface LoginResponse {
  accessToken: string;
  user: User;
}

export class AuthService {
  static async login(email: string, password: string): Promise<LoginResponse> {
    const res = await apiClient.post<LoginResponse>('/auth/login', {
      email,
      password,
    });
    return res.data;
  }

  static async getMe(): Promise<User> {
    const res = await apiClient.get<{ user: User }>('/auth/me');
    return res.data.user;
  }

  static async logout(): Promise<void> {
    await apiClient.post('/auth/logout');
  }
}
