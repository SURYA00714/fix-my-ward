import { isSQLiteMode } from "./dbMode.js";

/**
 * 🔒 Environment variable verification on startup
 */
export const validateEnv = () => {
  if (isSQLiteMode()) {
    if (!process.env.PORT) process.env.PORT = "5000";
    if (!process.env.JWT_SECRET) process.env.JWT_SECRET = "fixmyward_local_dev_jwt_secret_key";
    console.log("✅ Local SQLite environment configuration validated.");
    return;
  }

  const requiredEnvVars = ["PORT", "MONGO_URI", "JWT_SECRET"];
  const missing = requiredEnvVars.filter((key) => !process.env[key]);

  if (missing.length > 0) {
    console.error(`❌ CRITICAL: Missing required environment variables: ${missing.join(", ")}`);
    process.exit(1);
  }

  console.log("✅ Environment configuration validated.");
};
