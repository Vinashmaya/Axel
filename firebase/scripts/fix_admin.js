#!/usr/bin/env node
/**
 * Update admin user UID in Firestore
 */

require("dotenv").config({ path: require("path").join(__dirname, "../.env") });
const admin = require("firebase-admin");
const path = require("path");

let serviceAccountPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
if (!path.isAbsolute(serviceAccountPath)) {
    serviceAccountPath = path.join(__dirname, "..", serviceAccountPath);
}

const serviceAccount = require(serviceAccountPath);
admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
    projectId: "guess-63e3d",
});

const { getFirestore } = require("firebase-admin/firestore");
const db = getFirestore(admin.app(), "bronze-heron");

async function updateAdmin() {
    const correctUid = "JDiLCj9lS0ftee7WhY3Fvq5taW02";
    const email = "contact@ask4trey.com";

    console.log("Updating platform admin user...");

    // Delete old placeholder
    try {
        const oldDocs = await db.collection("users").where("role", "==", "platform_admin").get();
        for (const doc of oldDocs.docs) {
            if (doc.id !== correctUid) {
                console.log(`Deleting old admin doc: ${doc.id}`);
                await doc.ref.delete();
            }
        }
    } catch (e) {
        console.log("No old docs to delete");
    }

    // Create/update correct user
    await db.collection("users").doc(correctUid).set({
        uid: correctUid,
        email: email,
        displayName: "Platform Administrator",
        role: "platform_admin",
        groupId: null,
        storeId: null,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });

    console.log(`✅ Platform Admin updated: ${email} (${correctUid})`);
    process.exit(0);
}

updateAdmin().catch(e => {
    console.error(e);
    process.exit(1);
});
