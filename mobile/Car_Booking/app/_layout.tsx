import React, { useEffect } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View, ActivityIndicator } from 'react-native';
import 'react-native-reanimated';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { COLORS } from '@/constants/theme';

/**
 * Auth Guard - đặt bên trong AuthProvider để dùng được context.
 * Tự động redirect khi trạng thái đăng nhập thay đổi.
 */
function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const segments = useSegments();
  const { isLoggedIn, loading } = useAuth();

  useEffect(() => {
    if (loading) return; // Chờ kiểm tra auth xong

    const inAuthGroup = segments[0] === 'auth';

    if (!isLoggedIn && !inAuthGroup) {
      // Chưa đăng nhập và không ở nhóm auth → redirect về login
      router.replace('/auth/login');
    } else if (isLoggedIn && inAuthGroup) {
      // Đã đăng nhập mà đang ở nhóm auth → redirect về trang chủ
      router.replace('/(tabs)');
    }
  }, [isLoggedIn, loading, segments]);

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.background }}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return <>{children}</>;
}

/**
 * Root Layout - Bọc toàn bộ app trong AuthProvider và AuthGuard.
 */
export default function RootLayout() {
  return (
    <AuthProvider>
      <AuthGuard>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="auth/login" options={{ headerShown: false }} />
          <Stack.Screen name="auth/register" options={{ headerShown: false }} />
          <Stack.Screen name="booking/search-results" options={{ headerShown: false }} />
          <Stack.Screen name="booking/seat-selection" options={{ headerShown: false }} />
          <Stack.Screen name="booking/payment" options={{ headerShown: false }} />
          <Stack.Screen name="booking/confirmation" options={{ headerShown: false }} />
          <Stack.Screen name="ticket/[id]" options={{ headerShown: false }} />
        </Stack>
        <StatusBar style="dark" />
      </AuthGuard>
    </AuthProvider>
  );
}
