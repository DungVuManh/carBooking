import React, { createContext, useContext, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import api from '../utils/api';
import { User } from '../app/data/mockData';

// ─── Auth Context ──────────────────────────────────────────────────────────────
type AuthContextType = {
  user: User | null;
  isLoggedIn: boolean;
  loading: boolean;
  login: (email: string, password: string) => Promise<{ success: boolean; message?: string }>;
  register: (name: string, email: string, phone: string, password: string) => Promise<{ success: boolean; message?: string }>;
  logout: () => Promise<void>;
  updateProfile: (name: string, email: string, phone: string) => Promise<{ success: boolean; message?: string }>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<{ success: boolean; message?: string }>;
  setUser: (user: User | null) => void;
};

const AuthContext = createContext<AuthContextType | null>(null);

// ─── Auth Provider ─────────────────────────────────────────────────────────────
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    checkLoginStatus();
  }, []);

  const checkLoginStatus = async () => {
    try {
      setLoading(true);
      const token = await AsyncStorage.getItem('userToken');
      if (token) {
        const res = await api.get('/users/profile');
        if (res.data.success) {
          setUser(res.data.data);
          setIsLoggedIn(true);
        } else {
          await _clearAuth();
        }
      } else {
        setIsLoggedIn(false);
      }
    } catch (error) {
      console.error('Error checking login status:', error);
      await _clearAuth();
    } finally {
      setLoading(false);
    }
  };

  const _clearAuth = async () => {
    await AsyncStorage.removeItem('userToken');
    setUser(null);
    setIsLoggedIn(false);
  };

  const login = async (email: string, password: string) => {
    try {
      const res = await api.post('/auth/login', { email, password });
      if (res.data.success) {
        await AsyncStorage.setItem('userToken', res.data.data.token);
        setUser(res.data.data);
        setIsLoggedIn(true); // AuthGuard sẽ tự redirect về /(tabs)
        return { success: true };
      }
      return { success: false, message: 'Đăng nhập thất bại' };
    } catch (error: any) {
      return {
        success: false,
        message: error.response?.data?.message || 'Có lỗi xảy ra khi kết nối máy chủ',
      };
    }
  };

  const register = async (name: string, email: string, phone: string, password: string) => {
    try {
      const res = await api.post('/auth/register', { name, email, phone, password });
      if (res.data.success) {
        await AsyncStorage.setItem('userToken', res.data.data.token);
        setUser(res.data.data);
        setIsLoggedIn(true); // AuthGuard sẽ tự redirect về /(tabs)
        return { success: true };
      }
      return { success: false, message: 'Đăng ký thất bại' };
    } catch (error: any) {
      return {
        success: false,
        message: error.response?.data?.message || 'Có lỗi xảy ra khi kết nối máy chủ',
      };
    }
  };

  const logout = async () => {
    await _clearAuth(); // AuthGuard sẽ tự redirect về /auth/login
  };

  const updateProfile = async (name: string, email: string, phone: string) => {
    try {
      const res = await api.put('/users/profile', { name, email, phone });
      if (res.data.success) {
        setUser(res.data.data);
        return { success: true };
      }
      return { success: false, message: 'Cập nhật thất bại' };
    } catch (error: any) {
      return {
        success: false,
        message: error.response?.data?.message || 'Lỗi kết nối khi cập nhật',
      };
    }
  };

  const changePassword = async (currentPassword: string, newPassword: string) => {
    try {
      const res = await api.put('/users/change-password', { currentPassword, newPassword });
      if (res.data.success) {
        return { success: true, message: res.data.message };
      }
      return { success: false, message: 'Đổi mật khẩu thất bại' };
    } catch (error: any) {
      return {
        success: false,
        message: error.response?.data?.message || 'Lỗi kết nối khi đổi mật khẩu',
      };
    }
  };

  return (
    <AuthContext.Provider value={{ user, setUser, isLoggedIn, loading, login, register, logout, updateProfile, changePassword }}>
      {children}
    </AuthContext.Provider>
  );
}

// ─── useAuth hook ──────────────────────────────────────────────────────────────
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}
