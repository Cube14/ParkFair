const localDevelopment = process.env.npm_lifecycle_event === "dev";
if (process.env.NODE_ENV !== "production") {
  require("dotenv").config({ path: localDevelopment ? ".env.development" : ".env", quiet: true });
}
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const validateEnv = require("./config/env");
const pilotStartup = require("./config/pilotStartup");

async function start() {
  let port, pilot;
  try {
    port = validateEnv(process.env, { localDevelopment });
    pilot = pilotStartup(process.env);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }

  const pilotDatabase = pilot && require("../scripts/pilot-database");
  try {
    if (pilot?.mode === "bootstrap") {
      console.log("ParkFair pilot bootstrap enabled. HTTP listener is disabled.");
      await pilotDatabase.runPilotDatabase("--apply", { ...pilot, requireScopedUser: true });
      console.log("ParkFair pilot bootstrap complete. Revoke the temporary user, delete bootstrap secrets, and finalize before serving traffic.");
      return;
    }
    const { connection } = await connectDB();
    const hello = await connection.db.command({ hello: 1 }, { timeoutMS: 3000 });
    if (!hello.isWritablePrimary || (!hello.setName && hello.msg !== "isdbgrid")) {
      console.error("ParkFair requires a writable MongoDB replica set or sharded cluster.");
      process.exitCode = 1;
      await mongoose.disconnect();
      return;
    }
    const app = require("./app");
    if (pilot) {
      await pilotDatabase.verifyPilotRuntime();
      console.log("ParkFair pilot cleanup confirmed. Runtime database verified.");
    }
    const server = app.listen(port, "0.0.0.0", () => console.log("ParkFair API listening."));
    server.on("error", async () => {
      console.error("ParkFair API could not bind its listener.");
      process.exitCode = 1;
      await mongoose.disconnect();
    });
    for (const signal of ["SIGINT", "SIGTERM"]) {
      process.once(signal, () => server.close(() => void mongoose.disconnect()));
    }
  } catch (error) {
    console.error(pilot ? pilotDatabase.pilotFailure(error) : JSON.stringify({ event: "startup_failed", category: error.constructor.name }));
    process.exitCode = 1;
    await mongoose.disconnect();
  }
}
void start();
