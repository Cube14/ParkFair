const mongoose = require("mongoose");

module.exports = (uri = process.env.MONGODB_URI) => mongoose.connect(uri, {
  serverSelectionTimeoutMS: 10000,
  // Index rollouts against existing data are an explicit deployment step.
  autoIndex: process.env.NODE_ENV !== "production",
  autoCreate: process.env.NODE_ENV !== "production",
});
