import dotenv from "dotenv";
dotenv.config();

export const isSQLiteMode = () =>
  String(process.env.DB_MODE || "").toLowerCase() === "sqlite";
