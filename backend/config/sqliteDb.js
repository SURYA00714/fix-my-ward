import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import initSqlJs from "sql.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, "../data");
const DB_FILE = process.env.SQLITE_DB_PATH
  ? path.resolve(process.env.SQLITE_DB_PATH)
  : path.join(DATA_DIR, "fixmyward.sqlite");
const SCHEMA_FILE = path.resolve(__dirname, "../database/schema.sql");

let dbInstance = null;

export const initSQLite = async () => {
  if (dbInstance) return dbInstance;

  if (!fs.existsSync(path.dirname(DB_FILE))) {
    fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  }

  const SQL = await initSqlJs();

  if (fs.existsSync(DB_FILE)) {
    const fileBuffer = fs.readFileSync(DB_FILE);
    dbInstance = new SQL.Database(fileBuffer);
  } else {
    dbInstance = new SQL.Database();
  }

  const schemaSql = fs.readFileSync(SCHEMA_FILE, "utf8");
  dbInstance.run(schemaSql);
  saveSQLite();

  console.log(`✅ Local SQLite SQL Database Connected: ${DB_FILE}`);
  return dbInstance;
};

export const getSQLiteDb = () => {
  if (!dbInstance) {
    throw new Error("SQLite database not initialized. Call initSQLite() first.");
  }
  return dbInstance;
};

export const saveSQLite = () => {
  if (!dbInstance) return;
  const data = dbInstance.export();
  const buffer = Buffer.from(data);
  if (!fs.existsSync(path.dirname(DB_FILE))) {
    fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  }
  fs.writeFileSync(DB_FILE, buffer);
};

export const getSQLitePath = () => DB_FILE;
