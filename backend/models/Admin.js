import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { isSQLiteMode } from "../config/dbMode.js";
import { createSQLiteModel } from "../utils/sqliteModelAdapter.js";

const adminSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: [true, "Password is required"],
      minlength: [6, "Password must be at least 6 characters long"],
    },
    role: {
      type: String,
      default: "admin",
    },
    department: {
      type: String,
      default: "General Administration",
      trim: true,
    },
    designation: {
      type: String,
      default: "Municipal Administrator",
      trim: true,
    },
    avatar: {
      type: String,
      default: "",
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    lastLogin: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// 🔐 Pre-save hook: Hash password before saving if modified
adminSchema.pre("save", async function () {
  if (!this.isModified("password")) return;

  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

// 🔑 Helper method: Match entered password with hashed password
adminSchema.methods.matchPassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

const Admin = isSQLiteMode()
  ? createSQLiteModel({
      name: "Admin",
      tableName: "admins",
      columns: ["_id", "name", "email", "password", "role", "department", "designation", "avatar", "isActive", "lastLogin", "createdAt", "updatedAt"],
      defaults: { role: "admin", department: "General Administration", designation: "Municipal Administrator", avatar: "", isActive: true, lastLogin: null },
      boolFields: ["isActive"],
      dateFields: ["createdAt", "updatedAt", "lastLogin"],
      methods: {
        async matchPassword(enteredPassword) {
          return await bcrypt.compare(enteredPassword, this.password);
        },
      },
      async preSave() {
        if (this.email) this.email = this.email.toLowerCase().trim();
        if (this.name) this.name = this.name.trim();
        if (this.isModified("password") && this.password && !this.password.startsWith("$2")) {
          const salt = await bcrypt.genSalt(10);
          this.password = await bcrypt.hash(this.password, salt);
        }
      },
    })
  : mongoose.model("Admin", adminSchema);

export default Admin;
