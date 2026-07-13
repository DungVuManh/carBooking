/**
 * UC05 - Màn hình Đặt vé & Thanh toán
 *
 * Người dùng nhập thông tin hành khách và thanh toán bằng QR.
 * LUỒNG: seat-selection → payment → confirmation
 */

import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Platform,
  StatusBar,
  ActivityIndicator,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import {
  COLORS,
  SPACING,
  RADIUS,
  SHADOWS,
  FONT_SIZE,
  FONT_WEIGHT,
} from '@/constants/theme';
import { formatPrice, formatDate } from '../data/mockData';
import { usePayment } from '../../hooks/usePayment';

// ─── COMPONENT CON: InputField ────────────────────────────────────────────────
function InputField({
  label,
  value,
  onChangeText,
  icon,
  placeholder,
  keyboardType = 'default',
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  icon: keyof typeof Ionicons.glyphMap;
  placeholder: string;
  keyboardType?: 'default' | 'phone-pad' | 'email-address';
}) {
  return (
    <View style={inputStyles.wrapper}>
      <Text style={inputStyles.label}>{label}</Text>
      <View style={inputStyles.inputRow}>
        <Ionicons name={icon} size={18} color={COLORS.primary} style={inputStyles.icon} />
        <TextInput
          style={inputStyles.input}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={COLORS.textTertiary}
          keyboardType={keyboardType}
        />
      </View>
    </View>
  );
}

const inputStyles = StyleSheet.create({
  wrapper: { marginBottom: SPACING.md },
  label: {
    fontSize: FONT_SIZE.sm,
    fontWeight: FONT_WEIGHT.semibold,
    color: COLORS.textPrimary,
    marginBottom: 6,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceSecondary,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    height: 50,
  },
  icon: { marginRight: SPACING.sm },
  input: {
    flex: 1,
    fontSize: FONT_SIZE.md,
    color: COLORS.textPrimary,
  },
});

// ─── MÀN HÌNH CHÍNH ──────────────────────────────────────────────────────────
export default function PaymentScreen() {
  // Lấy dữ liệu và sự kiện từ hook
  const {
    trip,
    seats,
    price,
    name,
    setName,
    phone,
    setPhone,
    email,
    setEmail,
    step,
    paymentUrl,
    vnpayReturnPrefix,
    handleVNPayCheckout,
    handleWebViewNavigation,
    handleBackPress,
  } = usePayment();

  if (!trip) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <Text style={{ color: COLORS.error }}>Không tìm thấy chuyến xe!</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* ── HEADER ── */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={handleBackPress}
          style={styles.backBtn}
        >
          <Ionicons name="arrow-back" size={24} color={COLORS.white} />
        </TouchableOpacity>
        <Text style={styles.headerText}>
          {step === 'form' ? 'Thông tin đặt vé' : 'Thanh toán VNPay'}
        </Text>
        <View style={{ width: 40 }} />
      </View>

      {/* ── BƯỚC 1: FORM NHẬP THÔNG TIN ── */}
      {step === 'form' && (
        <ScrollView showsVerticalScrollIndicator={false}>
          {/* Thông tin chuyến xe */}
          <View style={styles.tripSummaryCard}>
            <Text style={styles.cardTitle}>Thông tin chuyến xe</Text>
            <View style={styles.tripRow}>
              <Text style={styles.tripLabel}>Tuyến đường</Text>
              <Text style={styles.tripValue}>{trip.from} → {trip.to}</Text>
            </View>
            <View style={styles.tripRow}>
              <Text style={styles.tripLabel}>Ngày đi</Text>
              <Text style={styles.tripValue}>{formatDate(trip.date)}</Text>
            </View>
            <View style={styles.tripRow}>
              <Text style={styles.tripLabel}>Giờ khởi hành</Text>
              <Text style={styles.tripValue}>{trip.departureTime}</Text>
            </View>
            <View style={styles.tripRow}>
              <Text style={styles.tripLabel}>Ghế đã chọn</Text>
              <Text style={styles.tripValue}>{seats.join(', ')}</Text>
            </View>
            <View style={styles.tripRow}>
              <Text style={styles.tripLabel}>Nhà xe</Text>
              <Text style={styles.tripValue}>{trip.company}</Text>
            </View>
          </View>

          {/* Form thông tin hành khách */}
          <View style={styles.formCard}>
            <Text style={styles.cardTitle}>Thông tin hành khách</Text>
            <InputField
              label="Họ và tên"
              value={name}
              onChangeText={setName}
              icon="person-outline"
              placeholder="Nhập họ và tên"
            />
            <InputField
              label="Số điện thoại"
              value={phone}
              onChangeText={setPhone}
              icon="call-outline"
              placeholder="Nhập số điện thoại"
              keyboardType="phone-pad"
            />
            <InputField
              label="Email (nhận vé)"
              value={email}
              onChangeText={setEmail}
              icon="mail-outline"
              placeholder="Nhập địa chỉ email"
              keyboardType="email-address"
            />
          </View>

          {/* Tổng tiền và nút xác nhận */}
          <View style={styles.totalCard}>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Giá vé ({seats.length} ghế)</Text>
              <Text style={styles.totalValue}>{formatPrice(price)}</Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.totalRow}>
              <Text style={styles.grandTotalLabel}>Tổng cộng</Text>
              <Text style={styles.grandTotalValue}>{formatPrice(price)}</Text>
            </View>
          </View>

          <TouchableOpacity style={styles.primaryBtn} onPress={handleVNPayCheckout}>
            <Ionicons name="card-outline" size={20} color={COLORS.white} />
            <Text style={styles.primaryBtnText}>Thanh toán qua VNPay</Text>
          </TouchableOpacity>

          <View style={{ height: 40 }} />
        </ScrollView>
      )}

      {/* ── BƯỚC 2: WEBVIEW THANH TOÁN VNPAY ── */}
      {step === 'vnpay-webview' && paymentUrl && (
        <WebView
          source={{ uri: paymentUrl }}
          onShouldStartLoadWithRequest={(request) => handleWebViewNavigation(request.url)}
          startInLoadingState
          renderLoading={() => (
            <View style={styles.webviewLoading}>
              <ActivityIndicator color={COLORS.primary} size="large" />
            </View>
          )}
          style={{ flex: 1 }}
        />
      )}

      {/* ── ĐANG XỬ LÝ KẾT QUẢ THANH TOÁN ── */}
      {step === 'loading' && (
        <View style={styles.webviewLoading}>
          <ActivityIndicator color={COLORS.primary} size="large" />
          <Text style={{ marginTop: SPACING.md, color: COLORS.textSecondary }}>
            Đang xử lý thanh toán...
          </Text>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
  },
  backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'center' },
  headerText: {
    flex: 1,
    textAlign: 'center',
    fontSize: FONT_SIZE.lg,
    fontWeight: FONT_WEIGHT.bold,
    color: COLORS.white,
  },
  tripSummaryCard: {
    backgroundColor: COLORS.white,
    margin: SPACING.md,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    ...SHADOWS.small,
  },
  cardTitle: {
    fontSize: FONT_SIZE.md,
    fontWeight: FONT_WEIGHT.bold,
    color: COLORS.textPrimary,
    marginBottom: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingBottom: SPACING.sm,
  },
  tripRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  tripLabel: { fontSize: FONT_SIZE.sm, color: COLORS.textSecondary },
  tripValue: {
    fontSize: FONT_SIZE.sm,
    fontWeight: FONT_WEIGHT.semibold,
    color: COLORS.textPrimary,
    maxWidth: '60%',
    textAlign: 'right',
  },
  formCard: {
    backgroundColor: COLORS.white,
    marginHorizontal: SPACING.md,
    marginBottom: SPACING.md,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    ...SHADOWS.small,
  },
  totalCard: {
    backgroundColor: COLORS.white,
    marginHorizontal: SPACING.md,
    marginBottom: SPACING.md,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    ...SHADOWS.small,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  divider: { height: 1, backgroundColor: COLORS.border, marginVertical: SPACING.sm },
  totalLabel: { fontSize: FONT_SIZE.sm, color: COLORS.textSecondary },
  totalValue: { fontSize: FONT_SIZE.sm, color: COLORS.textPrimary },
  grandTotalLabel: { fontSize: FONT_SIZE.md, fontWeight: FONT_WEIGHT.bold, color: COLORS.textPrimary },
  grandTotalValue: { fontSize: FONT_SIZE.xl, fontWeight: FONT_WEIGHT.bold, color: COLORS.primary },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary,
    marginHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.lg,
    gap: 8,
  },
  primaryBtnText: {
    fontSize: FONT_SIZE.md,
    fontWeight: FONT_WEIGHT.bold,
    color: COLORS.white,
  },
  btnLoading: { backgroundColor: COLORS.textSecondary },
  webviewLoading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
