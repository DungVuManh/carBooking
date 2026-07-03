import axios from "axios";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

const getBaseUrl = () => {
 const mobileUrl = process.env.EXPO_PUBLIC_API_URL_MOBILE;
 const webUrl = process.env.EXPO_PUBLIC_API_URL_WEB;

 if (Platform.OS === "web") {
  return webUrl || "http://localhost:3000/api";
 }
 return mobileUrl;
};

const api = axios.create({
 baseURL: getBaseUrl(),
 headers: {
  "Content-Type": "application/json",
 },
});

// Interceptor to inject token
api.interceptors.request.use(
 async (config) => {
  const token = await AsyncStorage.getItem("userToken");
  if (token) {
   config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
 },
 (error) => {
  return Promise.reject(error);
 },
);

export default api;
