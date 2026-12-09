import fs from "node:fs";
import path from "node:path";
import express from "express";
import { getDb } from "./server/db.ts";
import publicRouter, { handleCreateAppointment } from "./server/routes/public.ts";
import adminRouter from "./server/routes/admin.ts";

const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";
const IS_PROD = process.env.NODE_ENV === "production";

async function startServer() {
  // Initialize persistent SQLite database and seed initial schema
  getDb();

  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  app.use(express.json({ limit: "5mb" }));

  // Serve uploaded doctor/service photos from public/uploads
  const uploadsDir = path.resolve(process.cwd(), "public", "uploads");
  fs.mkdirSync(uploadsDir, { recursive: true });
  app.use("/uploads", express.static(uploadsDir));

  // Preserve Netlify Function endpoint locally / in full-stack runtime
  app.post("/.netlify/functions/appointment", handleCreateAppointment);
  app.all("/.netlify/functions/appointment", (_req, res) => {
    res.status(405).json({ success: false, message: "Method not allowed." });
  });

  // Public & Protected Admin API routes
  app.use("/api", publicRouter);
  app.use("/api/admin", adminRouter);

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`NOVADENT server running at http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start NOVADENT server:", err);
  process.exit(1);
});
