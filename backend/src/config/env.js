const { mongo } = require("mongoose");

function productionMongoOptions(uri) {
  try {
    const options = new mongo.MongoClient(uri).options;
    if (options.tls === true && options.rejectUnauthorized !== false && !options.checkServerIdentity && options.dbName !== "test") {
      return options;
    }
  } catch {
    // Driver diagnostics can include connection details. Report the setting only.
  }
  throw new Error("MONGODB_URI must select an explicit database and use verified TLS.");
}

function validateEnv(env, { localDevelopment = false } = {}) {
  const invalid = [];
  const production = env.NODE_ENV === "production";
  const mongoPattern = localDevelopment
    ? /^mongodb:\/\/(?:127\.0\.0\.1|localhost):\d{1,5}\/parkfair_dev(?:_[a-z0-9_]+)?(?:\?.*)?$/
    : /^mongodb(?:\+srv)?:\/\//;
  if (!mongoPattern.test(env.MONGODB_URI ?? "")) invalid.push("MONGODB_URI");
  else if (production) {
    try { productionMongoOptions(env.MONGODB_URI); } catch { invalid.push("MONGODB_URI"); }
  }
  if (Buffer.byteLength(env.JWT_SECRET ?? "", "utf8") < 32) invalid.push("JWT_SECRET");
  const port = Number(env.PORT ?? 5000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) invalid.push("PORT");
  if ((localDevelopment && env.NODE_ENV !== "development") ||
      (env.NODE_ENV && !["development", "test", "production"].includes(env.NODE_ENV))) {
    invalid.push("NODE_ENV");
  }
  for (const key of ["WHATSAPP_ENABLED", "WHATSAPP_SEND_APPROVED", "ENABLE_DEV_RESETS"]) {
    if ((env[key] !== undefined && !["true", "false"].includes(env[key])) || (production && env[key] === "true")) invalid.push(key);
  }
  if (production && env.NODE_TLS_REJECT_UNAUTHORIZED === "0") invalid.push("NODE_TLS_REJECT_UNAUTHORIZED");
  if (env.TRUST_PROXY_HOPS !== undefined && !["0", "1"].includes(env.TRUST_PROXY_HOPS)) invalid.push("TRUST_PROXY_HOPS");
  if ((production && !env.WEB_ORIGINS) || env.WEB_ORIGINS?.split(",").some((entry) => {
    try {
      const url = new URL(entry.trim());
      return !(production ? ["https:"] : ["http:", "https:"]).includes(url.protocol) || url.origin !== entry.trim();
    } catch {
      return true;
    }
  })) invalid.push("WEB_ORIGINS");

  if (invalid.length) throw new Error(`Invalid or missing environment settings: ${invalid.join(", ")}.`);
  return port;
}
module.exports = validateEnv;
module.exports.productionMongoOptions = productionMongoOptions;
