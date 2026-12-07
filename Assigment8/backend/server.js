require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");

const authRoutes = require("./routes/auth");
const usersRoutes = require("./routes/users");
const userDetailRoutes = require("./routes/user-detail");

const app = express();
const PORT = process.env.PORT || 3001;

app.use(express.json());

app.use(
  cors({
    origin: (
      process.env.CORS_ORIGINS || "http://localhost:5500,http://127.0.0.1:5500"
    )
      .split(",")
      .map((origin) => origin.trim()),
    exposedHeaders: ["Location"],
  }),
);

// Kiểm tra trạng thái Backend
app.get("/api/v1/health", (req, res) => {
  res.json({
    status: "ok",
    database:
      mongoose.connection.readyState === 1 ? "connected" : "disconnected",
  });
});

// API xác thực
app.use("/api/v1", authRoutes);

// API chi tiết, cập nhật và xóa người dùng
app.use("/api/v1/users", userDetailRoutes);

// API danh sách và tạo người dùng
app.use("/api/v1/users", usersRoutes);

// API không tồn tại
app.use((req, res) => {
  return res.status(404).json({
    error: {
      code: "NOT_FOUND",
      message: "API không tồn tại.",
    },
  });
});

// Xử lý lỗi
app.use((error, req, res, next) => {
  if (error.type === "entity.parse.failed") {
    return res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Dữ liệu JSON không hợp lệ.",
      },
    });
  }

  console.error(error.message);

  return res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "Lỗi hệ thống.",
    },
  });
});

// Khởi động Backend
async function startServer() {
  try {
    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is missing");
    }

    await mongoose.connect(process.env.MONGO_URI);

    console.log("MongoDB connected successfully!");

    app.listen(PORT, () => {
      console.log(`Server running at http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("Server startup failed:", error.message);

    process.exit(1);
  }
}

startServer();
