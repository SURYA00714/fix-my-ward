import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { isSQLiteMode } from "../config/dbMode.js";
import { createSQLiteModel } from "../utils/sqliteModelAdapter.js";

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
    },
    password: {
      type: String,
      required: true,
      minlength: 6,
    },
    role: {
      type: String,
      enum: ["citizen", "admin"],
      default: "citizen",
      index: true,
    },
    phone: {
      type: String,
      default: "",
    },
    ward: {
      type: String,
      default: "",
      index: true,
    },
    avatar: {
      type: String,
      default: "",
    },
    status: {
      type: String,
      enum: ["Active", "Inactive", "Suspended"],
      default: "Active",
      index: true,
    },
  },
  { timestamps: true }
);

userSchema.index({ role: 1, createdAt: -1 });

// 🔐 Hash password before saving
userSchema.pre("save", async function () {
  if (!this.isModified("password")) return;

  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

// 🔑 Compare password
userSchema.methods.matchPassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

const User = isSQLiteMode()
  ? createSQLiteModel({
      name: "User",
      tableName: "users",
      columns: ["_id", "name", "email", "password", "role", "phone", "ward", "avatar", "status", "createdAt", "updatedAt"],
      defaults: { role: "citizen", phone: "", ward: "", avatar: "", status: "Active" },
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
  : mongoose.model("User", userSchema);
export default User;
