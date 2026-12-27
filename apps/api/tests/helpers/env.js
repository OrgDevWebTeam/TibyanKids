// The settings shared/settings/env.js needs when it is imported, for a test without a server or a database.
// Import this one first. The values are made up.
process.env.NODE_ENV = "development";
process.env.DATABASE = "mongodb://x:<PASSWORD>@localhost/x";
process.env.DATABASE_PASSWORD = "x";
process.env.JWT_SECRET = "x".repeat(32);
