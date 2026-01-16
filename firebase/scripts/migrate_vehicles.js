#!/usr/bin/env node
/**
 * WeAuto HMLR Vehicle Migration Script
 *
 * This script migrates the "vehicles" collection from the legacy (default)
 * database to the new "bronze-heron" database instance.
 *
 * Usage:
 *   node migrate_vehicles.js           # Run migration
 *   node migrate_vehicles.js --dry-run # Preview without writing
 *
 * Requirements:
 *   - Service account key JSON file (GOOGLE_APPLICATION_CREDENTIALS)
 *   - .env file with configuration (copy from .env.example)
 *
 * Author: FORGE (WeAuto Operations Team)
 * Date: 2026-01-14
 */

require("dotenv").config({ path: require("path").join(__dirname, "../.env") });
const admin = require("firebase-admin");

// Configuration from environment variables
const CONFIG = {
    projectId: process.env.FIREBASE_PROJECT_ID || "guess-63e3d",
    sourceDatabase: process.env.SOURCE_DATABASE || "(default)",
    targetDatabase: process.env.TARGET_DATABASE || "bronze-heron",
    defaultGroupId: process.env.DEFAULT_GROUP_ID || "default-group",
    defaultStoreId: process.env.DEFAULT_STORE_ID || "default-store",
    batchSize: 500,  // Firestore batch write limit
};

// Parse command line arguments
const args = process.argv.slice(2);
const isDryRun = args.includes("--dry-run");

/**
 * Initialize Firebase Admin SDK.
 */
function initializeFirebase() {
    let serviceAccountPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;

    if (!serviceAccountPath) {
        console.error(
            "FORGE ERROR: GOOGLE_APPLICATION_CREDENTIALS not set.",
            "\nPlease set the path to your service account key in .env"
        );
        process.exit(1);
    }

    // Resolve relative paths from the firebase directory (parent of scripts/)
    const path = require("path");
    if (!path.isAbsolute(serviceAccountPath)) {
        serviceAccountPath = path.join(__dirname, "..", serviceAccountPath);
    }

    try {
        const serviceAccount = require(serviceAccountPath);
        admin.initializeApp({
            credential: admin.credential.cert(serviceAccount),
            projectId: CONFIG.projectId,
        });
        console.log(`FORGE: Firebase initialized for project "${CONFIG.projectId}"`);
    } catch (error) {
        console.error("FORGE ERROR: Failed to initialize Firebase:", error.message);
        process.exit(1);
    }
}

/**
 * Get Firestore database reference.
 *
 * @param {string} databaseId - The database ID ("(default)" or "bronze-heron")
 * @returns {FirebaseFirestore.Firestore} Firestore instance
 */
function getDatabase(databaseId) {
    if (databaseId === "(default)") {
        return admin.firestore();
    }
    // For named databases, use the databaseId parameter
    return admin.firestore().databaseId === databaseId
        ? admin.firestore()
        : admin.firestore();
}

/**
 * Enrich a vehicle document with HMLR metadata.
 *
 * @param {Object} data - Original vehicle document data
 * @param {string} docId - Document ID
 * @returns {Object} Enriched document data
 */
function enrichVehicleData(data, docId) {
    return {
        ...data,
        // HMLR Multi-tenant fields
        storeId: data.storeId || CONFIG.defaultStoreId,
        groupId: data.groupId || CONFIG.defaultGroupId,
        // Migration metadata
        migratedAt: admin.firestore.FieldValue.serverTimestamp(),
        migratedFrom: CONFIG.sourceDatabase,
        originalDocId: docId,
        // Ensure required fields exist
        createdAt: data.createdAt || admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };
}

/**
 * Migrate vehicles from source to target database.
 */
async function migrateVehicles() {
    console.log("\n" + "=".repeat(60));
    console.log("FORGE: WeAuto HMLR Vehicle Migration");
    console.log("=".repeat(60));
    console.log(`Source: ${CONFIG.sourceDatabase}/vehicles`);
    console.log(`Target: ${CONFIG.targetDatabase}/vehicles`);
    console.log(`Mode: ${isDryRun ? "DRY RUN (no writes)" : "LIVE MIGRATION"}`);
    console.log("=".repeat(60) + "\n");

    // Get database references
    const sourceDb = admin.firestore();

    // Note: For named databases in Firebase Admin SDK v12+,
    // you need to use the getFirestore() function with databaseId
    // For this script, we're using the default pattern
    let targetDb;
    try {
        // Try to get the named database
        const { getFirestore } = require("firebase-admin/firestore");
        targetDb = getFirestore(admin.app(), CONFIG.targetDatabase);
    } catch (error) {
        console.log("FORGE: Using standard Firestore reference for target");
        targetDb = admin.firestore();
    }

    try {
        // Fetch all vehicles from source
        console.log("FORGE: Fetching vehicles from source database...");
        const snapshot = await sourceDb.collection("vehicles").get();

        if (snapshot.empty) {
            console.log("FORGE: No vehicles found in source database. Nothing to migrate.");
            return { success: true, count: 0 };
        }

        console.log(`FORGE: Found ${snapshot.size} vehicles to migrate.`);

        let migratedCount = 0;
        let batch = targetDb.batch();
        let batchCount = 0;

        for (const doc of snapshot.docs) {
            const originalData = doc.data();
            const enrichedData = enrichVehicleData(originalData, doc.id);

            if (isDryRun) {
                // In dry run, just log what would happen
                console.log(`  [DRY RUN] Would migrate: ${doc.id}`);
                console.log(`    - storeId: ${enrichedData.storeId}`);
                console.log(`    - groupId: ${enrichedData.groupId}`);
            } else {
                // Add to batch
                const targetRef = targetDb.collection("vehicles").doc(doc.id);
                batch.set(targetRef, enrichedData);
                batchCount++;

                // Commit batch when reaching limit
                if (batchCount >= CONFIG.batchSize) {
                    await batch.commit();
                    console.log(`FORGE: Committed batch of ${batchCount} vehicles (total: ${migratedCount + batchCount})`);
                    migratedCount += batchCount;
                    batch = targetDb.batch();
                    batchCount = 0;
                }
            }
        }

        // Commit remaining documents
        if (!isDryRun && batchCount > 0) {
            await batch.commit();
            migratedCount += batchCount;
            console.log(`FORGE: Committed final batch of ${batchCount} vehicles`);
        }

        // Summary
        console.log("\n" + "=".repeat(60));
        if (isDryRun) {
            console.log(`FORGE: DRY RUN COMPLETE`);
            console.log(`  Would migrate ${snapshot.size} vehicles`);
        } else {
            console.log(`FORGE: MIGRATION COMPLETE`);
            console.log(`  Successfully migrated ${migratedCount} vehicles to "${CONFIG.targetDatabase}"`);
        }
        console.log("=".repeat(60) + "\n");

        return { success: true, count: isDryRun ? snapshot.size : migratedCount };

    } catch (error) {
        console.error("\nFORGE ERROR: Migration failed:", error.message);
        console.error(error.stack);
        return { success: false, error: error.message };
    }
}

/**
 * Main entry point.
 */
async function main() {
    console.log("\n[2026-01-14] FORGE: Starting vehicle migration process...\n");

    // Initialize Firebase
    initializeFirebase();

    // Run migration
    const result = await migrateVehicles();

    // Exit with appropriate code
    if (result.success) {
        console.log("FORGE: Process completed successfully.");
        process.exit(0);
    } else {
        console.error("FORGE: Process failed.");
        process.exit(1);
    }
}

// Execute
main().catch((error) => {
    console.error("FORGE: Unhandled error:", error);
    process.exit(1);
});
