export const notFound = (req, res, next) => {
  res.status(404);
  next(new Error(`Không tìm thấy đường dẫn - ${req.originalUrl}`));
};

export const errorHandler = (err, req, res, next) => {
  const { name, kind, code, keyValue, errors, message: errMessage, stack } = err;

  let status = res.statusCode !== 200 ? res.statusCode : 500;
  let message = errMessage;

  switch (true) {
    case name === "CastError" && kind === "ObjectId":
      status = 400;
      message = "ID không hợp lệ hoặc không đúng định dạng";
      break;

    case code === 11000: {
      const duplicatedField = Object.keys(keyValue ?? {})[0];
      status = 400;
      message = `Dữ liệu đã tồn tại hoặc bị trùng lặp: ${duplicatedField ?? ""}`;
      break;
    }

    case name === "ValidationError":
      status = 400;
      message = Object.values(errors).map(e => e.message).join(", ");
      break;
  }

  return res.status(status).json({
    success: false,
    message,
    stack: process.env.NODE_ENV === "production" ? undefined : stack,
  });
};