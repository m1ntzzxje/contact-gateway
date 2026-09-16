const mongoose = require("mongoose");
const crypto = require("node:crypto");
const logger = require("../utils/logger");
const Admin = require("../models/Admin");
const Site = require("../models/Site");

// PBKDF2 password hashing.
function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = crypto.pbkdf2Sync(password, salt, 1000, 64, "sha512").toString("hex");
    return `${salt}:${hash}`;
}

// Seeder tài khoản Admin và Sites.
async function seedDatabase() {
    try {
        // Seed Admin
        const { DEFAULT_ADMIN_PASS } = require("./secrets");
        const defaultUser = process.env.ADMIN_USER || "admin";
        const defaultPass = process.env.ADMIN_PASS || DEFAULT_ADMIN_PASS;

        await Admin.findOneAndUpdate(
            { username: defaultUser },
            {
                $set: {
                    password: hashPassword(defaultPass),
                    role: "superadmin",
                    assignedSites: [] // Superadmin không giới hạn site
                }
            },
            { upsert: true }
        );
        logger.info(`[Seeder] Synchronized admin user: "${defaultUser}" (role: superadmin, PBKDF2 Hashed from env)`);

        // Seed Siteadmin (Operator)
        const adminAlphaExists = await Admin.findOne({ username: "admin_alpha" });
        if (!adminAlphaExists) {
            const pass = process.env.ADMIN_ALPHA_PASS || crypto.randomBytes(12).toString("hex");
            await Admin.create({
                username: "admin_alpha",
                password: hashPassword(pass),
                role: "siteadmin",
                assignedSites: ["SiteAlpha"]
            });
            logger.info(`[Seeder] Seeded siteadmin user: "admin_alpha" (role: siteadmin, assigned: ["SiteAlpha"], pass: "${pass}")`);
        }

        const adminBetaExists = await Admin.findOne({ username: "admin_beta" });
        if (!adminBetaExists) {
            const pass = process.env.ADMIN_BETA_PASS || crypto.randomBytes(12).toString("hex");
            await Admin.create({
                username: "admin_beta",
                password: hashPassword(pass),
                role: "siteadmin",
                assignedSites: ["SiteBeta"]
            });
            logger.info(`[Seeder] Seeded siteadmin user: "admin_beta" (role: siteadmin, assigned: ["SiteBeta"], pass: "${pass}")`);
        }

        const adminGammaExists = await Admin.findOne({ username: "admin_gamma" });
        if (!adminGammaExists) {
            const pass = process.env.ADMIN_GAMMA_PASS || crypto.randomBytes(12).toString("hex");
            await Admin.create({
                username: "admin_gamma",
                password: hashPassword(pass),
                role: "siteadmin",
                assignedSites: ["SiteGamma"]
            });
            logger.info(`[Seeder] Seeded siteadmin user: "admin_gamma" (role: siteadmin, assigned: ["SiteGamma"], pass: "${pass}")`);
        }

        // Seed Sites
        const siteCount = await Site.countDocuments();
        if (siteCount === 0) {
            const { DEFAULT_ALPHA_KEY, DEFAULT_BETA_KEY, DEFAULT_GAMMA_KEY } = require("./secrets");
            const defaultSites = [
                { name: "SiteAlpha", apiKey: process.env.SITE_ALPHA_KEY || DEFAULT_ALPHA_KEY },
                { name: "SiteBeta", apiKey: process.env.SITE_BETA_KEY || DEFAULT_BETA_KEY },
                { name: "SiteGamma", apiKey: process.env.SITE_GAMMA_KEY || DEFAULT_GAMMA_KEY }
            ];

            await Site.insertMany(defaultSites);
            logger.info("[Seeder] Seeded default sites: Alpha, Beta, Gamma");
        }
    } catch (err) {
        logger.error(`[Seeder] Error during database seeding: ${err.message}`);
    }
}

let isFirstConnection = true;

async function connectDB() {
    const uri = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/contact_gateway";

    // Register connection events
    mongoose.connection.on("connected", async () => {
        logger.info(`MongoDB connected successfully to ${uri}`);
        // Seed database khi connect thành công
        await seedDatabase();
    });

    mongoose.connection.on("error", (err) => {
        logger.error(`MongoDB connection error event: ${err.message}`);
    });

    mongoose.connection.on("disconnected", () => {
        logger.warn("MongoDB disconnected. Attempting to reconnect...");
    });

    const connectWithRetry = async () => {
        try {
            await mongoose.connect(uri);
        } catch (err) {
            if (isFirstConnection) {
                logger.warn(`Initial MongoDB connection failed: ${err.message}. Retrying in 5 seconds...`);
                setTimeout(connectWithRetry, 5000);
            }
        }
    };

    await connectWithRetry();
    isFirstConnection = false;
}

module.exports = connectDB;