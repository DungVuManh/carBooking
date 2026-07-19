import Route from "../models/Route.js";
import asyncHandler from "../middleware/asyncHandler.js";

export const getRoutes = asyncHandler(async (req, res) => {
  const { from, to } = req.query;

  const filter = {
    ...(from && { from: { $regex: from, $options: "i" } }),
    ...(to && { to: { $regex: to, $options: "i" } }),
  };

  const data = await Route.find(filter);

  res.status(200).json({
    success: true,
    count: data.length,
    data,
  });
});

export const getRouteById = asyncHandler(async (req, res) => {
  const data = await Route.findById(req.params.id);

  if (!data) {
    res.status(404);
    throw new Error("Không tìm thấy tuyến đường");
  }

  res.json({
    success: true,
    data,
  });
});

export const createRoute = asyncHandler(async (req, res) => {
  const { from, to } = req.body;

  const duplicated = await Route.exists({ from, to });

  if (duplicated) {
    res.status(400);
    throw new Error("Tuyến đường này đã tồn tại");
  }

  const data = await new Route(req.body).save();

  res.status(201).json({
    success: true,
    data,
  });
});

export const updateRoute = asyncHandler(async (req, res) => {
  const current = await Route.findById(req.params.id);

  if (!current) {
    res.status(404);
    throw new Error("Không tìm thấy tuyến đường để cập nhật");
  }

  const nextFrom = req.body.from ?? current.from;
  const nextTo = req.body.to ?? current.to;

  const duplicated = await Route.findOne({
    from: nextFrom,
    to: nextTo,
    _id: { $ne: current._id },
  });

  if (duplicated) {
    res.status(400);
    throw new Error("Tuyến đường mới đã tồn tại trên hệ thống");
  }

  const updated = await Route.findByIdAndUpdate(
    req.params.id,
    { $set: req.body },
    {
      new: true,
      runValidators: true,
    }
  );

  res.json({
    success: true,
    data: updated,
  });
});

export const deleteRoute = asyncHandler(async (req, res) => {
  const deleted = await Route.findByIdAndDelete(req.params.id);

  if (!deleted) {
    res.status(404);
    throw new Error("Không tìm thấy tuyến đường để xóa");
  }

  res.json({
    success: true,
    message: "Đã xóa tuyến đường thành công",
  });
});