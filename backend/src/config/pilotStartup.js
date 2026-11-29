const { productionMongoOptions } = require("./env");

const secrets = ["PARKFAIR_BOOTSTRAP_MONGODB_URI", "BOOTSTRAP_ADMIN_USERNAME", "BOOTSTRAP_ADMIN_PASSWORD"];
const flags = ["PARKFAIR_PILOT_ATLAS_HOST", "PARKFAIR_PILOT_BOOTSTRAP", "PARKFAIR_PILOT_FINALIZED"];

function atlasUser(uri, host) {
  try {
    const options = productionMongoOptions(uri);
    if (options.srvHost === host && options.srvServiceName === "mongodb" && !options.srvAllowedHostsSuffix &&
        options.dbName === "parkfair_pilot" && options.credentials?.username && options.credentials.password &&
        !options.directConnection) return options.credentials.username;
  } catch {
    // The same fixed message covers parsing and validation errors.
  }
  throw new Error("Pilot MongoDB credentials must use verified Atlas SRV TLS, the pinned host and parkfair_pilot.");
}

function pilotStartup(env) {
  const hasSecrets = secrets.some(key => Object.hasOwn(env, key));
  if (!hasSecrets && !flags.some(key => Object.hasOwn(env, key)) && env.RENDER !== "true") return null;
  if (env.NODE_ENV !== "production" || env.NODE_TLS_REJECT_UNAUTHORIZED === "0") {
    throw new Error("The hosted pilot requires production settings and verified TLS.");
  }
  for (const key of flags.slice(1)) {
    if (env[key] !== undefined && !["true", "false"].includes(env[key])) {
      throw new Error("Pilot bootstrap and finalization flags must be true or false.");
    }
  }
  const host = env.PARKFAIR_PILOT_ATLAS_HOST;
  if (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+mongodb\.net$/.test(host ?? "")) {
    throw new Error("Set PARKFAIR_PILOT_ATLAS_HOST to the new cluster's Atlas SRV hostname.");
  }
  const runtimeUser = atlasUser(env.MONGODB_URI, host);
  if (env.PARKFAIR_PILOT_BOOTSTRAP === "true") {
    if (env.PARKFAIR_PILOT_FINALIZED === "true") throw new Error("A finalized pilot cannot enter bootstrap mode.");
    const uri = env.PARKFAIR_BOOTSTRAP_MONGODB_URI;
    if (atlasUser(uri, host) === runtimeUser) throw new Error("Use a separate temporary Atlas user for bootstrap.");
    if (!env.BOOTSTRAP_ADMIN_USERNAME || !env.BOOTSTRAP_ADMIN_PASSWORD) {
      throw new Error("Set the owner administrator credentials before enabling bootstrap.");
    }
    return { mode: "bootstrap", uri, username: env.BOOTSTRAP_ADMIN_USERNAME, password: env.BOOTSTRAP_ADMIN_PASSWORD };
  }
  if (hasSecrets || env.PARKFAIR_PILOT_FINALIZED !== "true") {
    throw new Error("Pilot is closed until bootstrap secrets are deleted and cleanup is confirmed.");
  }
  return { mode: "runtime" };
}

module.exports = pilotStartup;
