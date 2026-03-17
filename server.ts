import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import mongoose from "mongoose";
import dotenv from "dotenv";

dotenv.config();

const MONGODB_URI = process.env.MONGODB_URI || "mongodb://localhost:27017/voxlog";

// --- MongoDB Models ---
const logSchema = new mongoose.Schema({
  timestamp: { type: String, required: true },
  senderId: { type: String, required: true },
  senderName: { type: String, required: true },
  rawTranscript: { type: String, required: true },
  aiStructuredData: {
    shift_summary: String,
    structured_log: {
      issues: [String],
      actions: [String],
      pending: [String]
    },
    smart_routing: {
      maintenance: Boolean,
      inventory: Boolean,
      management: Boolean,
      next_shift: Boolean
    },
    severity_level: String,
    tags: [String]
  },
  notifiedPersonnel: [{
    name: String,
    role: String,
    deliveryChannel: String
  }]
});

const userSchema = new mongoose.Schema({
  uid: { type: String, required: true, unique: true },
  employeeId: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  role: { type: String, enum: ['Manager', 'Employee'], default: 'Employee' },
  email: { type: String, required: true },
  phone: String,
  password: { type: String, required: true }
});

const Log = mongoose.model("Log", logSchema);
const User = mongoose.model("User", userSchema);

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Connect to MongoDB
  try {
    await mongoose.connect(MONGODB_URI);
    console.log("Connected to MongoDB");
    
    // Seed default manager if no users exist
    const userCount = await User.countDocuments();
    if (userCount === 0) {
      await User.create({
        uid: "admin-1",
        employeeId: "E001",
        name: "Admin Manager",
        role: "Manager",
        email: "admin@voxlog.com",
        password: "admin"
      });
      console.log("Default manager created: E001 / admin");
    }
  } catch (err) {
    console.error("MongoDB connection error:", err);
  }

  app.use(express.json());

  // --- API Routes ---

  // Health check
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", database: mongoose.connection.readyState === 1 ? "connected" : "disconnected" });
  });

  // Logs
  app.get("/api/logs", async (req, res) => {
    try {
      const logs = await Log.find().sort({ timestamp: -1 }).limit(50);
      res.json(logs);
    } catch (err) {
      res.status(500).json({ error: "Failed to fetch logs" });
    }
  });

  app.post("/api/logs", async (req, res) => {
    try {
      const newLog = new Log(req.body);
      await newLog.save();
      res.status(201).json(newLog);
    } catch (err) {
      res.status(500).json({ error: "Failed to save log" });
    }
  });

  // Users & Auth
  app.post("/api/auth/login", async (req, res) => {
    const { employeeId, password } = req.body;
    try {
      const user = await User.findOne({ employeeId, password });
      if (user) {
        res.json(user);
      } else {
        res.status(401).json({ error: "Invalid Employee ID or Access Key" });
      }
    } catch (err) {
      res.status(500).json({ error: "Login failed" });
    }
  });

  app.get("/api/users", async (req, res) => {
    try {
      const users = await User.find({}, { password: 0 });
      res.json(users);
    } catch (err) {
      res.status(500).json({ error: "Failed to fetch users" });
    }
  });

  app.post("/api/users", async (req, res) => {
    try {
      const newUser = new User(req.body);
      await newUser.save();
      res.status(201).json(newUser);
    } catch (err) {
      res.status(500).json({ error: "Failed to create user" });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
