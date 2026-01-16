#!/usr/bin/env node
/**
 * WeAuto HMLR Initial Setup Script
 *
 * Creates the initial organizational structure in the bronze-heron database:
 * - Platform Admin user
 * - Primary Dealer Group
 * - Primary Store
 *
 * Run this ONCE after migration to set up the initial admin.
 *
 * Usage:
 *   node setup_initial_admin.js --email your@email.com
 *
 * Author: SENTINEL (WeAuto Operations Team)
 * Date: 2026-01-14
 */

require("dotenv").config({ path: require("path").join(__dirname, "../.env") });
const admin = require("firebase-admin");
const path = require("path");

// Configuration from environment variables
const CONFIG = {
    projectId: process.env.FIREBASE_PROJECT_ID || "guess-63e3d",
    targetDatabase: process.env.TARGET_DATABASE || "bronze-heron",
    defaultGroupId: process.env.DEFAULT_GROUP_ID || "weauto-primary-group",
    defaultStoreId: process.env.DEFAULT_STORE_ID || "weauto-primary-store",
};

// Parse command line arguments
const args = process.argv.slice(2);
let adminEmail = null;
for (let i = 0; i < args.length; i++) {
    if (args[i] === "--email" && args[i + 1]) {
        adminEmail = args[i + 1];
        break;
    }
}

if (!adminEmail) {
    console.error("SENTINEL ERROR: Please provide the platform admin email.");
    console.error("Usage: node setup_initial_admin.js --email your@email.com");
    process.exit(1);
}

/**
 * Initialize Firebase Admin SDK.
 */
function initializeFirebase() {
    let serviceAccountPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;

    if (!serviceAccountPath) {
        console.error("SENTINEL ERROR: GOOGLE_APPLICATION_CREDENTIALS not set.");
        process.exit(1);
    }

    // Resolve relative paths from the firebase directory
    if (!path.isAbsolute(serviceAccountPath)) {
        serviceAccountPath = path.join(__dirname, "..", serviceAccountPath);
    }

    try {
        const serviceAccount = require(serviceAccountPath);
        admin.initializeApp({
            credential: admin.credential.cert(serviceAccount),
            projectId: CONFIG.projectId,
        });
        console.log(`SENTINEL: Firebase initialized for project "${CONFIG.projectId}"`);
    } catch (error) {
        console.error("SENTINEL ERROR: Failed to initialize Firebase:", error.message);
        process.exit(1);
    }
}

/**
 * Set up initial organization structure.
 */
async function setupInitialAdmin() {
    console.log("\n" + "=".repeat(60));
    console.log("SENTINEL: WeAuto HMLR Initial Admin Setup");
    console.log("=".repeat(60));
    console.log(`Platform Admin Email: ${adminEmail}`);
    console.log(`Group ID: ${CONFIG.defaultGroupId}`);
    console.log(`Store ID: ${CONFIG.defaultStoreId}`);
    console.log("=".repeat(60) + "\n");

    // Get database reference
    let db;
    try {
        const { getFirestore } = require("firebase-admin/firestore");
        db = getFirestore(admin.app(), CONFIG.targetDatabase);
    } catch (error) {
        db = admin.firestore();
    }

    try {
        // 1. Create the Dealer Group
        console.log("SENTINEL: Creating primary dealer group...");
        await db.collection("groups").doc(CONFIG.defaultGroupId).set({
            id: CONFIG.defaultGroupId,
            name: "WeAuto Primary Group",
            description: "Initial dealer group created during HMLR setup",
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        console.log(`  ✓ Group created: ${CONFIG.defaultGroupId}`);

        // 2. Create the Store
        console.log("SENTINEL: Creating primary store...");
        await db.collection("stores").doc(CONFIG.defaultStoreId).set({
            id: CONFIG.defaultStoreId,
            name: "WeAuto Primary Store",
            groupId: CONFIG.defaultGroupId,
            description: "Initial store created during HMLR setup",
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        console.log(`  ✓ Store created: ${CONFIG.defaultStoreId}`);

        // 3. Create or update the Platform Admin user
        // Note: The user must already exist in Firebase Auth (email/password)
        // This creates their profile with platform_admin role
        console.log("SENTINEL: Creating platform admin user profile...");

        // Try to find existing user by email in Firebase Auth
        let userId;
        try {
            const userRecord = await admin.auth().getUserByEmail(adminEmail);
            userId = userRecord.uid;
            console.log(`  Found existing user: ${userId}`);
        } catch (error) {
            // User doesn't exist in Auth, create a placeholder UID
            userId = `admin-${Date.now()}`;
            console.log(`  Note: No Firebase Auth user found for ${adminEmail}`);
            console.log(`  Creating profile with placeholder ID: ${userId}`);
            console.log(`  You should create the user in Firebase Auth and update the UID.`);
        }

        await db.collection("users").doc(userId).set({
            uid: userId,
            email: adminEmail,
            displayName: "Platform Administrator",
            role: "platform_admin",
            groupId: null,  // Platform admins don't need a group
            storeId: null,  // Platform admins don't need a store
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            createdBy: "HMLR_SETUP",
        }, { merge: true });
        console.log(`  ✓ Platform Admin profile created for: ${adminEmail}`);

        // Summary
        console.log("\n" + "=".repeat(60));
        console.log("SENTINEL: INITIAL SETUP COMPLETE");
        console.log("=".repeat(60));
        console.log("\nCreated Resources:");
        console.log(`  • Group: ${CONFIG.defaultGroupId}`);
        console.log(`  • Store: ${CONFIG.defaultStoreId}`);
        console.log(`  • Platform Admin: ${adminEmail}`);
        console.log("\nNext Steps:");
        console.log("  1. Create the admin user in Firebase Auth (Email/Password)");
        console.log("  2. Update the UID in the users collection if needed");
        console.log("  3. Test login in the Playground UI");
        console.log("=".repeat(60) + "\n");

        return { success: true };

    } catch (error) {
        console.error("\nSENTINEL ERROR: Setup failed:", error.message);
        console.error(error.stack);
        return { success: false, error: error.message };
    }
}

/**
 * Main entry point.
 */
async function main() {
    console.log("\n[2026-01-14] SENTINEL: Starting initial admin setup...\n");

    // Initialize Firebase
    initializeFirebase();

    // Run setup
    const result = await setupInitialAdmin();

    // Exit with appropriate code
    if (result.success) {
        console.log("SENTINEL: Process completed successfully.");
        process.exit(0);
    } else {
        console.error("SENTINEL: Process failed.");
        process.exit(1);
    }
}

// Execute
main().catch((error) => {
    console.error("SENTINEL: Unhandled error:", error);
    process.exit(1);
});
