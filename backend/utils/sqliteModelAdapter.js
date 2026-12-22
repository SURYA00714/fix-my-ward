import crypto from "crypto";
import { getSQLiteDb, saveSQLite } from "../config/sqliteDb.js";

const modelRegistry = new Map();

export const generateObjectId = () => crypto.randomBytes(12).toString("hex");

const getByPath = (obj, path) => {
  if (!obj || !path) return undefined;
  if (Object.prototype.hasOwnProperty.call(obj, path)) return obj[path];
  return path.split(".").reduce((acc, part) => (acc != null ? acc[part] : undefined), obj);
};

const setByPath = (obj, path, value) => {
  const parts = path.split(".");
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (cur[parts[i]] == null || typeof cur[parts[i]] !== "object") {
      cur[parts[i]] = {};
    }
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = value;
};

const haversineMeters = ([lng1, lat1], [lng2, lat2]) => {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const normalizeComparable = (val) => {
  if (val instanceof Date) return val.getTime();
  if (typeof val === "string" && /^\d{4}-\d{2}-\d{2}T/.test(val)) {
    const t = Date.parse(val);
    if (!Number.isNaN(t)) return t;
  }
  return val;
};

const valuesEqual = (a, b) => {
  if (a === b) return true;
  if (a == null || b == null) return a == null && b == null;
  if (a instanceof Date || b instanceof Date) {
    return normalizeComparable(a) === normalizeComparable(b);
  }
  return String(a) === String(b) && typeof a !== "object" && typeof b !== "object"
    ? a === b
    : String(a) === String(b);
};

export const matchFilter = (doc, filter = {}) => {
  if (!filter || Object.keys(filter).length === 0) return true;

  for (const [key, cond] of Object.entries(filter)) {
    if (key === "$or") {
      if (!Array.isArray(cond) || !cond.some((sub) => matchFilter(doc, sub))) return false;
      continue;
    }
    if (key === "$and") {
      if (!Array.isArray(cond) || !cond.every((sub) => matchFilter(doc, sub))) return false;
      continue;
    }

    const docVal = getByPath(doc, key);

    if (cond instanceof RegExp) {
      if (!cond.test(String(docVal ?? ""))) return false;
      continue;
    }

    if (cond && typeof cond === "object" && !Array.isArray(cond) && !(cond instanceof Date)) {
      // Check geospatial $near / $nearSphere
      const near = cond.$near || cond.$nearSphere;
      if (near && near.$geometry?.coordinates) {
        const coords = docVal?.coordinates;
        if (!Array.isArray(coords) || coords.length < 2) return false;
        const dist = haversineMeters(near.$geometry.coordinates, coords);
        if (near.$maxDistance != null && dist > near.$maxDistance) return false;
        if (near.$minDistance != null && dist < near.$minDistance) return false;
        continue;
      }

      if ("$regex" in cond) {
        const flags = cond.$options || "";
        const re = cond.$regex instanceof RegExp ? cond.$regex : new RegExp(cond.$regex, flags);
        if (!re.test(String(docVal ?? ""))) return false;
      }
      if ("$in" in cond) {
        const arr = cond.$in || [];
        if (Array.isArray(docVal)) {
          if (!docVal.some((v) => arr.some((x) => valuesEqual(v, x)))) return false;
        } else if (!arr.some((x) => valuesEqual(docVal, x))) {
          return false;
        }
      }
      if ("$nin" in cond) {
        const arr = cond.$nin || [];
        if (arr.some((x) => valuesEqual(docVal, x))) return false;
      }
      if ("$ne" in cond) {
        if (valuesEqual(docVal, cond.$ne)) return false;
      }
      if ("$eq" in cond) {
        if (!valuesEqual(docVal, cond.$eq)) return false;
      }
      if ("$exists" in cond) {
        const exists = docVal !== undefined && docVal !== null;
        if (Boolean(cond.$exists) !== exists) return false;
      }
      if ("$gt" in cond) {
        if (!(normalizeComparable(docVal) > normalizeComparable(cond.$gt))) return false;
      }
      if ("$gte" in cond) {
        if (!(normalizeComparable(docVal) >= normalizeComparable(cond.$gte))) return false;
      }
      if ("$lt" in cond) {
        if (!(normalizeComparable(docVal) < normalizeComparable(cond.$lt))) return false;
      }
      if ("$lte" in cond) {
        if (!(normalizeComparable(docVal) <= normalizeComparable(cond.$lte))) return false;
      }
      continue;
    }

    // Direct scalar or array membership match
    if (Array.isArray(docVal)) {
      if (Array.isArray(cond)) {
        if (JSON.stringify(docVal) !== JSON.stringify(cond)) return false;
      } else if (!docVal.some((v) => valuesEqual(v, cond))) {
        return false;
      }
    } else if (!valuesEqual(docVal, cond)) {
      return false;
    }
  }
  return true;
};

const applyProjection = (doc, selectStr) => {
  if (!selectStr || !doc) return doc;
  const fields = selectStr.trim().split(/\s+/).filter(Boolean);
  if (fields.length === 0) return doc;

  const isExclusion = fields.every((f) => f.startsWith("-"));
  if (isExclusion) {
    const clone = { ...doc };
    for (const f of fields) {
      delete clone[f.slice(1)];
    }
    return clone;
  }

  const clone = { _id: doc._id };
  for (const f of fields) {
    if (!f.startsWith("-")) {
      clone[f] = doc[f];
    }
  }
  return clone;
};

const evalAggExpr = (doc, expr) => {
  if (typeof expr === "string") {
    return expr.startsWith("$") ? getByPath(doc, expr.slice(1)) : expr;
  }
  if (expr == null || typeof expr !== "object") return expr;

  if ("$eq" in expr) {
    const [a, b] = expr.$eq;
    return valuesEqual(evalAggExpr(doc, a), evalAggExpr(doc, b));
  }
  if ("$ne" in expr) {
    const [a, b] = expr.$ne;
    return !valuesEqual(evalAggExpr(doc, a), evalAggExpr(doc, b));
  }
  if ("$in" in expr) {
    const [valExpr, arrExpr] = expr.$in;
    const val = evalAggExpr(doc, valExpr);
    const arr = Array.isArray(arrExpr) ? arrExpr : evalAggExpr(doc, arrExpr) || [];
    return arr.some((x) => valuesEqual(val, x));
  }
  if ("$or" in expr) {
    return (expr.$or || []).some((sub) => Boolean(evalAggExpr(doc, sub)));
  }
  if ("$and" in expr) {
    return (expr.$and || []).every((sub) => Boolean(evalAggExpr(doc, sub)));
  }
  if ("$cond" in expr) {
    const [condExpr, thenExpr, elseExpr] = expr.$cond;
    return evalAggExpr(doc, condExpr)
      ? evalAggExpr(doc, thenExpr)
      : evalAggExpr(doc, elseExpr);
  }
  if ("$dateToString" in expr) {
    const d = new Date(evalAggExpr(doc, expr.$dateToString.date));
    if (Number.isNaN(d.getTime())) return "";
    return d.toISOString().slice(0, 10);
  }
  return expr;
};

class SQLiteQuery {
  constructor(model, mode, filter = {}, projection = null) {
    this.model = model;
    this.mode = mode; // 'find' | 'findOne'
    this.filter = filter;
    this.projection = typeof projection === "string" ? projection : null;
    this._populates = [];
    this._sort = null;
    this._skip = 0;
    this._limit = null;
    this._lean = false;
  }

  populate(pathOrObj, select = null) {
    if (typeof pathOrObj === "string") {
      this._populates.push({ path: pathOrObj, select });
    } else if (pathOrObj && typeof pathOrObj === "object") {
      this._populates.push({ path: pathOrObj.path, select: pathOrObj.select || null });
    }
    return this;
  }

  select(fields) {
    this.projection = fields;
    return this;
  }

  sort(sortObj) {
    this._sort = sortObj;
    return this;
  }

  skip(n) {
    this._skip = Number(n) || 0;
    return this;
  }

  limit(n) {
    this._limit = Number(n);
    return this;
  }

  lean() {
    this._lean = true;
    return this;
  }

  async exec() {
    let docs = this.model._readAll().filter((d) => matchFilter(d, this.filter));

    if (this._sort) {
      const entries = Object.entries(this._sort);
      docs.sort((a, b) => {
        for (const [k, dir] of entries) {
          const av = normalizeComparable(getByPath(a, k));
          const bv = normalizeComparable(getByPath(b, k));
          if (av < bv) return dir < 0 ? 1 : -1;
          if (av > bv) return dir < 0 ? -1 : 1;
        }
        return 0;
      });
    }

    if (this.mode === "findOne") {
      const doc = docs[0] || null;
      if (!doc) return null;
      const populated = this.model._applyPopulates(doc, this._populates);
      const projected = applyProjection(populated, this.projection);
      return this._lean ? projected : this.model._wrapInstance(projected, false);
    }

    if (this._skip > 0) docs = docs.slice(this._skip);
    if (this._limit != null && this._limit >= 0) docs = docs.slice(0, this._limit);

    const results = docs.map((d) => {
      const populated = this.model._applyPopulates(d, this._populates);
      const projected = applyProjection(populated, this.projection);
      return this._lean ? projected : this.model._wrapInstance(projected, false);
    });
    return results;
  }

  then(resolve, reject) {
    return this.exec().then(resolve, reject);
  }
}

export function createSQLiteModel({
  name,
  tableName,
  columns,
  defaults = {},
  jsonFields = [],
  boolFields = [],
  dateFields = ["createdAt", "updatedAt"],
  refs = {},
  methods = {},
  preSave = null,
}) {
  const jsonSet = new Set(jsonFields);
  const boolSet = new Set(boolFields);
  const dateSet = new Set(dateFields);

  class SQLiteDocument {
    constructor(data = {}, isNew = true) {
      Object.assign(this, data);
      Object.defineProperty(this, "__isNew", { value: isNew, enumerable: false, writable: true });
      Object.defineProperty(this, "__initial", {
        value: JSON.parse(JSON.stringify(data)),
        enumerable: false,
        writable: true,
      });
      for (const [mName, fn] of Object.entries(methods)) {
        Object.defineProperty(this, mName, { value: fn.bind(this), enumerable: false });
      }
    }

    isModified(field) {
      if (this.__isNew) return true;
      return JSON.stringify(this[field]) !== JSON.stringify(this.__initial?.[field]);
    }

    toObject() {
      const out = {};
      for (const col of columns) {
        if (this[col] !== undefined) out[col] = this[col];
      }
      return out;
    }

    toJSON() {
      return this.toObject();
    }

    async save() {
      const now = new Date().toISOString();
      if (!this._id) this._id = generateObjectId();
      if (!this.createdAt) this.createdAt = now;
      this.updatedAt = now;

      for (const [k, defVal] of Object.entries(defaults)) {
        if (this[k] === undefined) {
          this[k] = typeof defVal === "function" ? defVal() : JSON.parse(JSON.stringify(defVal));
        }
      }

      if (preSave) {
        await preSave.call(this);
      }

      SQLiteModel._upsertRow(this.toObject());
      this.__isNew = false;
      this.__initial = JSON.parse(JSON.stringify(this.toObject()));
      return this;
    }
  }

  class SQLiteModel extends SQLiteDocument {
    static modelName = name;
    static tableName = tableName;

    static _deserializeRow(row) {
      const doc = {};
      for (const col of columns) {
        let val = row[col];
        if (jsonSet.has(col)) {
          if (typeof val === "string") {
            try {
              val = JSON.parse(val);
            } catch {
              val = defaults[col] ?? null;
            }
          }
        } else if (boolSet.has(col)) {
          val = Boolean(val);
        } else if (dateSet.has(col) && val) {
          val = new Date(val);
        }
        doc[col] = val;
      }
      return doc;
    }

    static _serializeDoc(doc) {
      return columns.map((col) => {
        let val = doc[col];
        if (val === undefined) {
          const def = defaults[col];
          val = typeof def === "function" ? def() : def ?? null;
        }
        if (jsonSet.has(col)) {
          return JSON.stringify(val ?? null);
        }
        if (boolSet.has(col)) {
          return val ? 1 : 0;
        }
        if (val instanceof Date) {
          return val.toISOString();
        }
        return val;
      });
    }

    static _readAll() {
      const db = getSQLiteDb();
      const stmt = db.prepare(`SELECT * FROM ${tableName}`);
      const rows = [];
      while (stmt.step()) {
        rows.push(this._deserializeRow(stmt.getAsObject()));
      }
      stmt.free();
      return rows;
    }

    static _upsertRow(doc) {
      const db = getSQLiteDb();
      const placeholders = columns.map(() => "?").join(", ");
      const colList = columns.join(", ");
      const values = this._serializeDoc(doc);
      db.run(`INSERT OR REPLACE INTO ${tableName} (${colList}) VALUES (${placeholders})`, values);
      saveSQLite();
    }

    static _wrapInstance(data, isNew = false) {
      return new SQLiteDocument(data, isNew);
    }

    static _applyPopulates(doc, populates = []) {
      if (!populates || populates.length === 0) return doc;
      const cloned = { ...doc };
      for (const pop of populates) {
        const refModelName = refs[pop.path];
        const targetModel = modelRegistry.get(refModelName);
        if (!targetModel) continue;
        const refId = cloned[pop.path];
        if (!refId) continue;
        if (Array.isArray(refId)) {
          const allTarget = targetModel._readAll();
          cloned[pop.path] = refId.map((id) => {
            const found = allTarget.find((t) => valuesEqual(t._id, id));
            return found ? applyProjection(found, pop.select) : id;
          });
        } else {
          const found = targetModel._readAll().find((t) => valuesEqual(t._id, refId));
          if (found) {
            cloned[pop.path] = applyProjection(found, pop.select);
          }
        }
      }
      return cloned;
    }

    static find(filter = {}, projection = null) {
      return new SQLiteQuery(this, "find", filter, projection);
    }

    static findOne(filter = {}, projection = null) {
      return new SQLiteQuery(this, "findOne", filter, projection);
    }

    static findById(id, projection = null) {
      return new SQLiteQuery(this, "findOne", { _id: id }, projection);
    }

    static async create(data) {
      if (Array.isArray(data)) {
        const created = [];
        for (const item of data) {
          const inst = new SQLiteDocument(item, true);
          await inst.save();
          created.push(inst);
        }
        return created;
      }
      const inst = new SQLiteDocument(data, true);
      await inst.save();
      return inst;
    }

    static async countDocuments(filter = {}) {
      return this._readAll().filter((d) => matchFilter(d, filter)).length;
    }

    static _applyUpdateOperators(doc, update) {
      const updated = { ...doc, updatedAt: new Date().toISOString() };
      const hasOps = Object.keys(update).some((k) => k.startsWith("$"));
      if (!hasOps) {
        for (const [k, v] of Object.entries(update)) {
          setByPath(updated, k, v);
        }
        return updated;
      }
      if (update.$set) {
        for (const [k, v] of Object.entries(update.$set)) {
          setByPath(updated, k, v);
        }
      }
      if (update.$unset) {
        for (const k of Object.keys(update.$unset)) {
          delete updated[k];
        }
      }
      if (update.$inc) {
        for (const [k, v] of Object.entries(update.$inc)) {
          updated[k] = (Number(updated[k]) || 0) + Number(v);
        }
      }
      if (update.$push) {
        for (const [k, v] of Object.entries(update.$push)) {
          if (!Array.isArray(updated[k])) updated[k] = [];
          if (v && typeof v === "object" && Array.isArray(v.$each)) {
            updated[k].push(...v.$each);
          } else {
            updated[k].push(v);
          }
        }
      }
      if (update.$addToSet) {
        for (const [k, v] of Object.entries(update.$addToSet)) {
          if (!Array.isArray(updated[k])) updated[k] = [];
          if (!updated[k].some((item) => valuesEqual(item, v))) {
            updated[k].push(v);
          }
        }
      }
      if (update.$pull) {
        for (const [k, v] of Object.entries(update.$pull)) {
          if (Array.isArray(updated[k])) {
            updated[k] = updated[k].filter((item) => !valuesEqual(item, v));
          }
        }
      }
      return updated;
    }

    static async findByIdAndUpdate(id, update, options = {}) {
      const existing = this._readAll().find((d) => valuesEqual(d._id, id));
      if (!existing) return null;
      const updated = this._applyUpdateOperators(existing, update);
      this._upsertRow(updated);
      return this._wrapInstance(options.new ? updated : existing, false);
    }

    static async findByIdAndDelete(id) {
      const existing = this._readAll().find((d) => valuesEqual(d._id, id));
      if (!existing) return null;
      const db = getSQLiteDb();
      db.run(`DELETE FROM ${tableName} WHERE _id = ?`, [String(id)]);
      saveSQLite();
      return this._wrapInstance(existing, false);
    }

    static async findOneAndDelete(filter = {}) {
      const existing = this._readAll().find((d) => matchFilter(d, filter));
      if (!existing) return null;
      return this.findByIdAndDelete(existing._id);
    }

    static async updateMany(filter = {}, update = {}) {
      const docs = this._readAll().filter((d) => matchFilter(d, filter));
      for (const doc of docs) {
        const updated = this._applyUpdateOperators(doc, update);
        this._upsertRow(updated);
      }
      return { modifiedCount: docs.length, matchedCount: docs.length };
    }

    static async updateOne(filter = {}, update = {}) {
      const doc = this._readAll().find((d) => matchFilter(d, filter));
      if (!doc) return { modifiedCount: 0, matchedCount: 0 };
      const updated = this._applyUpdateOperators(doc, update);
      this._upsertRow(updated);
      return { modifiedCount: 1, matchedCount: 1 };
    }

    static async deleteMany(filter = {}) {
      const docs = this._readAll().filter((d) => matchFilter(d, filter));
      if (docs.length === 0) return { deletedCount: 0 };
      const db = getSQLiteDb();
      for (const doc of docs) {
        db.run(`DELETE FROM ${tableName} WHERE _id = ?`, [String(doc._id)]);
      }
      saveSQLite();
      return { deletedCount: docs.length };
    }

    static async deleteOne(filter = {}) {
      const doc = this._readAll().find((d) => matchFilter(d, filter));
      if (!doc) return { deletedCount: 0 };
      await this.findByIdAndDelete(doc._id);
      return { deletedCount: 1 };
    }

    static async aggregate(pipeline = []) {
      let docs = this._readAll();
      for (const stage of pipeline) {
        if (stage.$match) {
          docs = docs.filter((d) => matchFilter(d, stage.$match));
        } else if (stage.$unwind) {
          const path = typeof stage.$unwind === "string" ? stage.$unwind.slice(1) : stage.$unwind.path.slice(1);
          const unwound = [];
          for (const d of docs) {
            const arr = getByPath(d, path);
            if (Array.isArray(arr)) {
              for (const item of arr) {
                unwound.push({ ...d, [path]: item });
              }
            }
          }
          docs = unwound;
        } else if (stage.$group) {
          const { _id: idExpr, ...accumulators } = stage.$group;
          const groups = new Map();
          for (const d of docs) {
            const groupKeyVal = idExpr === null ? null : evalAggExpr(d, idExpr);
            const mapKey = JSON.stringify(groupKeyVal);
            if (!groups.has(mapKey)) {
              const init = { _id: groupKeyVal };
              for (const [accField, accSpec] of Object.entries(accumulators)) {
                if ("$sum" in accSpec) init[accField] = 0;
                else if ("$addToSet" in accSpec) init[accField] = [];
                else if ("$push" in accSpec) init[accField] = [];
                else if ("$avg" in accSpec) init[accField] = { sum: 0, count: 0 };
                else init[accField] = null;
              }
              groups.set(mapKey, init);
            }
            const grp = groups.get(mapKey);
            for (const [accField, accSpec] of Object.entries(accumulators)) {
              if ("$sum" in accSpec) {
                const v = evalAggExpr(d, accSpec.$sum);
                grp[accField] += Number(v) || 0;
              } else if ("$addToSet" in accSpec) {
                const v = evalAggExpr(d, accSpec.$addToSet);
                if (v !== undefined && !grp[accField].some((x) => valuesEqual(x, v))) {
                  grp[accField].push(v);
                }
              } else if ("$push" in accSpec) {
                grp[accField].push(evalAggExpr(d, accSpec.$push));
              } else if ("$avg" in accSpec) {
                const v = Number(evalAggExpr(d, accSpec.$avg));
                if (!Number.isNaN(v)) {
                  grp[accField].sum += v;
                  grp[accField].count += 1;
                }
              }
            }
          }
          docs = Array.from(groups.values()).map((g) => {
            for (const [accField, accSpec] of Object.entries(accumulators)) {
              if ("$avg" in accSpec && g[accField] && typeof g[accField] === "object") {
                g[accField] = g[accField].count > 0 ? g[accField].sum / g[accField].count : 0;
              }
            }
            return g;
          });
        } else if (stage.$sort) {
          const entries = Object.entries(stage.$sort);
          docs.sort((a, b) => {
            for (const [k, dir] of entries) {
              const av = normalizeComparable(getByPath(a, k));
              const bv = normalizeComparable(getByPath(b, k));
              if (av < bv) return dir < 0 ? 1 : -1;
              if (av > bv) return dir < 0 ? -1 : 1;
            }
            return 0;
          });
        } else if (stage.$skip) {
          docs = docs.slice(Number(stage.$skip) || 0);
        } else if (stage.$limit) {
          docs = docs.slice(0, Number(stage.$limit));
        } else if (stage.$project) {
          docs = docs.map((d) => {
            const out = {};
            for (const [k, v] of Object.entries(stage.$project)) {
              if (v === 1) out[k] = d[k];
              else if (v !== 0) out[k] = evalAggExpr(d, v);
            }
            return out;
          });
        }
      }
      return docs;
    }
  }

  modelRegistry.set(name, SQLiteModel);
  return SQLiteModel;
}
