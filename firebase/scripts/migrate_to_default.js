#!/usr/bin/env node
/**
 * Migrate vehicles from bronze-heron database to default database.
 * The web app compat SDK can only connect to the default database.
 */

require("dotenv").config();
const admin = require("firebase-admin");
const path = require("path");

// Initialize Firebase
let keyPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
if (!path.isAbsolute(keyPath)) {
    keyPath = path.join(__dirname, "..", keyPath);
}

admin.initializeApp({ credential: admin.credential.cert(require(keyPath)) });

// Source: bronze-heron (named database)
// Target: default database
const sourceDb = admin.firestore();
sourceDb.settings({ databaseId: "bronze-heron" });

const targetDb = admin.firestore();
// Default database has no databaseId setting

async function migrateVehicles() {
    console.log("Fetching vehicles from bronze-heron...");

    // Get vehicles from bronze-heron
    const snapshot = await sourceDb.collection("vehicles").get();
    console.log(`Found ${snapshot.size} vehicles to migrate.`);

    // Write to default database in batches
    const batchSize = 500;
    let batch = targetDb.batch();
    let count = 0;

    for (const doc of snapshot.docs) {
        batch.set(targetDb.collection("vehicles").doc(doc.id), doc.data());
        count++;

        if (count % batchSize === 0) {
            console.log(`Writing batch (${count} docs)...`);
            await batch.commit();
            batch = targetDb.batch();
        }
    }

    // Commit remaining
    if (count % batchSize !== 0) {
        await batch.commit();
    }

    console.log(`✓ Migrated ${count} vehicles to default database.`);
}

async function migrateUsers() {
    console.log("\nFetching users from bronze-heron...");

    const snapshot = await sourceDb.collection("users").get();
    console.log(`Found ${snapshot.size} users to migrate.`);

    for (const doc of snapshot.docs) {
        await targetDb.collection("users").doc(doc.id).set(doc.data());
    }

    console.log(`✓ Migrated ${snapshot.size} users to default database.`);
}

async function migrateGroups() {
    console.log("\nFetching groups from bronze-heron...");

    const snapshot = await sourceDb.collection("groups").get();
    console.log(`Found ${snapshot.size} groups to migrate.`);

    for (const doc of snapshot.docs) {
        await targetDb.collection("groups").doc(doc.id).set(doc.data());
    }

    console.log(`✓ Migrated ${snapshot.size} groups to default database.`);
}

async function migrateStores() {
    console.log("\nFetching stores from bronze-heron...");

    const snapshot = await sourceDb.collection("stores").get();
    console.log(`Found ${snapshot.size} stores to migrate.`);

    for (const doc of snapshot.docs) {
        await targetDb.collection("stores").doc(doc.id).set(doc.data());
    }

    console.log(`✓ Migrated ${snapshot.size} stores to default database.`);
}

async function main() {
    console.log("=== Migration: bronze-heron → default database ===\n");

    await migrateVehicles();
    await migrateUsers();
    await migrateGroups();
    await migrateStores();

    console.log("\n=== Migration complete! ===");
    console.log("Next: Deploy firestore.rules to default database.");
    process.exit(0);
}

main().catch(e => {
    console.error("Migration failed:", e);
    process.exit(1);
});
