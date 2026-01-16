#!/usr/bin/env node
/**
 * Upgrade user to Platform Admin in bronze-heron database
 */

require("dotenv").config();
const admin = require("firebase-admin");
const path = require("path");

let keyPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
if (!path.isAbsolute(keyPath)) {
    keyPath = path.join(__dirname, "..", keyPath);
}

admin.initializeApp({ credential: admin.credential.cert(require(keyPath)) });
const db = admin.firestore();
db.settings({ databaseId: "bronze-heron" });

async function main() {
    const email = "innovations@gallatincdjr.com";

    console.log(`Searching for user: ${email}`);

    // Find user by email
    const usersRef = db.collection("users");
    const snapshot = await usersRef.where("email", "==", email).get();

    if (snapshot.empty) {
        console.log("User not found, creating new admin profile...");
        // Get UID from Firebase Auth
        const authUser = await admin.auth().getUserByEmail(email);
        await usersRef.doc(authUser.uid).set({
            uid: authUser.uid,
            email: email,
            role: "platform_admin",
            displayName: "Platform Administrator",
            groupId: "gallatin-cdjr",
            storeId: "gallatin-main",
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        console.log(`✓ Created platform_admin profile for ${email}`);
    } else {
        // Update existing user
        const doc = snapshot.docs[0];
        await usersRef.doc(doc.id).update({
            role: "platform_admin",
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        console.log(`✓ Upgraded ${email} to platform_admin`);
    }

    process.exit(0);
}

main().catch(e => {
    console.error("Error:", e.message);
    process.exit(1);
});
