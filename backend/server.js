import dotenv from "dotenv";
dotenv.config();

import express from "express";
import cors from "cors";
import "./config/db.js"; // Tự động kết nối MongoDB khi import

// Import Routes
import userRoutes from "./routes/userRoutes.js";
import routeRoutes from "./routes/routeRoutes.js";
import tripRoutes from "./routes/tripRoutes.js";
import ticketRoutes from "./routes/ticketRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import paymentRoutes from "./routes/paymentRoutes.js";

// Import Middlewares
import { notFound, errorHandler } from "./middleware/errorMiddleware.js";

const app = express();

// Middleware parse JSON
app.use(
 cors({
  origin: process.env.CLIENT_URL || "*",
 }),
);
app.use(express.json());
// Routes API
app.use("/api/users", userRoutes);
app.use("/api/routes", routeRoutes);
app.use("/api/trips", tripRoutes);
app.use("/api/tickets", ticketRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/payments", paymentRoutes);

// Route chính kiểm tra server
app.get("/", (req, res) => {
 res.status(200).json({
  success: true,
  message: "Chào mừng bạn đến với API Car Booking!",
 });
});

// Middleware xử lý 404 và Error
app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
 console.log(
  `Server is running in ${process.env.NODE_ENV || "development"} mode on port ${PORT}`,
 );
 console.log(`URL check: http://localhost:${PORT}`);
});
