import { useState, useEffect } from 'react';
import { Alert } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import api from '../utils/api';
import { useAuth } from './useAuth';

export type PaymentStep = 'form' | 'vnpay-webview' | 'loading';

export function usePayment() {
  const router = useRouter();
  const { user } = useAuth();

  const { tripId, seatIds, totalPrice } = useLocalSearchParams<{
    tripId: string;
    seatIds: string;
    totalPrice: string;
  }>();

  const seats = seatIds?.split(',') || [];
  const price = parseInt(totalPrice || '0', 10);

  const [trip, setTrip] = useState<any>(null);
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [email, setEmail] = useState(user?.email || '');
  const [step, setStep] = useState<PaymentStep>('form');
  const [paymentUrl, setPaymentUrl] = useState<string | null>(null);
  const [ticketId, setTicketId] = useState<string | null>(null);

  const apiBaseUrl = (api.defaults.baseURL || '').replace(/\/$/, '');
  const vnpayReturnPrefix = `${apiBaseUrl}/payments/vnpay/return`;

  // Ensure fields are populated if user data loads after mount
  useEffect(() => {
    if (user) {
      if (!name && user.name) setName(user.name);
      if (!phone && user.phone) setPhone(user.phone);
      if (!email && user.email) setEmail(user.email);
    }
  }, [user]);

  useEffect(() => {
    const fetchTrip = async () => {
      try {
        const res = await api.get(`/trips/${tripId}`);
        if (res.data.success) {
          setTrip(res.data.data);
        }
      } catch (error) {
        console.error('Error fetching trip in payment:', error);
      }
    };
    if (tripId) fetchTrip();
  }, [tripId]);

  const handleVNPayCheckout = async () => {
    if (!name.trim() || !phone.trim() || !email.trim()) {
      Alert.alert('Thiếu thông tin', 'Vui lòng điền đầy đủ thông tin hành khách.');
      return;
    }

    setStep('loading');
    try {
      const res = await api.post('/payments/vnpay/create-url', {
        tripId,
        seats,
        passengerName: name,
        passengerPhone: phone,
      });

      if (res.data.success) {
        setPaymentUrl(res.data.data.paymentUrl);
        setTicketId(res.data.data.ticketId);
        setStep('vnpay-webview');
      } else {
        Alert.alert('Lỗi', 'Không thể khởi tạo thanh toán VNPay, vui lòng thử lại.');
        setStep('form');
      }
    } catch (error: any) {
      console.error('Lỗi khi tạo URL VNPay:', error.response?.data || error.message);
      Alert.alert('Lỗi', error.response?.data?.message || 'Có lỗi xảy ra khi khởi tạo thanh toán.');
      setStep('form');
    }
  };

  // Gọi từ onShouldStartLoadWithRequest của WebView. Trả về false để chặn navigation thật
  // (VNPay redirect không cần load thành công, ta chỉ cần đọc query params của nó).
  const handleWebViewNavigation = (url: string): boolean => {
    if (!url.startsWith(vnpayReturnPrefix)) {
      return true;
    }

    const queryString = url.split('?')[1] || '';
    const params = Object.fromEntries(new URLSearchParams(queryString));

    setStep('loading');
    api
      .post('/payments/vnpay/verify-return', params)
      .then((res) => {
        if (res.data.success) {
          router.replace({
            pathname: '/booking/confirmation',
            params: { ticketId: res.data.data._id || res.data.data.id },
          });
        } else {
          Alert.alert('Thanh toán thất bại', res.data.message || 'Giao dịch không thành công.');
          setStep('form');
        }
      })
      .catch((error: any) => {
        console.error('Lỗi khi xác thực VNPay:', error.response?.data || error.message);
        Alert.alert('Lỗi', error.response?.data?.message || 'Có lỗi xảy ra khi xác thực thanh toán.');
        setStep('form');
      });

    return false;
  };

  // Người dùng thoát WebView giữa chừng (chưa có redirect từ VNPay) → huỷ vé pending, trả ghế.
  const handleCancelVnpay = async () => {
    if (ticketId) {
      try {
        await api.put(`/tickets/${ticketId}`, { status: 'cancelled' });
      } catch (error) {
        console.error('Lỗi khi huỷ vé pending:', error);
      }
    }
    setPaymentUrl(null);
    setTicketId(null);
    setStep('form');
  };

  const handleBackPress = () => {
    if (step === 'vnpay-webview') {
      handleCancelVnpay();
    } else {
      router.back();
    }
  };

  return {
    trip,
    tripId,
    seats,
    price,
    name,
    setName,
    phone,
    setPhone,
    email,
    setEmail,
    step,
    setStep,
    paymentUrl,
    vnpayReturnPrefix,
    handleVNPayCheckout,
    handleWebViewNavigation,
    handleCancelVnpay,
    handleBackPress,
  };
}
