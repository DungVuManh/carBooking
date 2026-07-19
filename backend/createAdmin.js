import mongoose from "mongoose";
import dotenv from "dotenv";
import User from "./models/User.js";

dotenv.config();

async function createAdmin() {
  const { MONGO_URI } = process.env;

  try {
    await mongoose.connect(MONGO_URI);
    console.log("Kết nối database thành công...");

    const exists = await User.countDocuments({
      email: "admin@gmail.com",
    });

    if (exists > 0) {
      console.log("Tài khoản admin đã tồn tại! (admin@gmail.com)");
      return;
    }

    const admin = new User({
      name: "Quản trị viên",
      email: "admin@gmail.com",
      password: "Admin2026",
      phone: "0987654321",
      role: "admin",
    });

    await admin.save();

    console.log("Khởi tạo tài khoản admin thành công!");
  } catch (err) {
    console.error("Lỗi khởi tạo admin:", err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.connection.close();
  }
}

createAdmin();