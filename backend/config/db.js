import mongoose from "mongoose";
import { autoSeedDefaults } from "../utils/autoSeed.js";
import { isSQLiteMode } from "./dbMode.js";
import { initSQLite } from "./sqliteDb.js";

const connectDB = async () => {
  try {
    if (isSQLiteMode()) {
      await initSQLite();
      await autoSeedDefaults();
      return;
    }

    const conn = await mongoose.connect(process.env.MONGO_URI);
    console.log(`✅ MongoDB Connected: ${conn.connection.host}`);
    await autoSeedDefaults();
  } catch (error) {
    console.error("❌ Database Connection Error:", error.message);
    process.exit(1);
  }
};

export default connectDB;
