import fs from "node:fs";
import path from "node:path";
import express from "express";
import { getAllowedCorsOrigins, getDb, getUploadsDir } from "./server/db.ts";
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

  const allowedCorsOrigins = getAllowedCorsOrigins();
  app.use((req, res, next) => {
    const originHeader = String(req.headers.origin || "").trim();
    const normalizedOrigin = originHeader.replace(/\/+$/, "");
    const isAllowed =
      Boolean(normalizedOrigin) && allowedCorsOrigins.includes(normalizedOrigin);

    if (isAllowed) {
      res.setHeader("Access-Control-Allow-Origin", normalizedOrigin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader(
        "Access-Control-Allow-Methods",
        "GET,POST,PATCH,PUT,DELETE,OPTIONS"
      );
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type,Authorization,X-Requested-With"
      );
      res.setHeader("Access-Control-Max-Age", "86400");
    }

    if (req.method === "OPTIONS") {
      if (isAllowed || !originHeader) {
        return res.status(204).end();
      }
      return res.status(403).json({ error: "Origin not allowed." });
    }

    next();
  });

  app.use(express.json({ limit: "5mb" }));

  // Serve uploaded doctor/service photos from configurable storage directory
  const uploadsDir = getUploadsDir();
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
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });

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
