import jwt from "jsonwebtoken";
import asyncHandler from "./asyncHandler.js";
import User from "../models/User.js";

const protect = asyncHandler(async (req, res, next) => {
  const authHeader = req.get("Authorization");

  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401);
    throw new Error("Không được phép, không có token");
  }

  const token = authHeader.replace("Bearer ", "").trim();

  if (["", "null", "undefined"].includes(token)) {
    res.status(401);
    throw new Error("Không được phép, token không hợp lệ");
  }

  try {
    const { id } = jwt.verify(
      token,
      process.env.JWT_SECRET || "fallback_secret"
    );

    const user = await User.findById(id, "-password");

    if (!user) {
      res.status(401);
      throw new Error("Người dùng không tồn tại hoặc đã bị xóa");
    }

    req.user = user;
    return next();
  } catch (err) {
    console.error(err);
    res.status(401);
    throw new Error("Không được phép, token bị lỗi");
  }
});

const admin = (req, res, next) => {
  const isAdmin = req.user?.role === "admin";

  if (!isAdmin) {
    res.status(401);
    throw new Error("Không được phép, bạn không phải admin");
  }

  next();
};

export { protect, admin };