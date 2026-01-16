#!/usr/bin/env node
/**
 * Check vehicle document structure in Firestore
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

async function main() {
    console.log("Fetching sample vehicles...\n");
    const snap = await db.collection("vehicles").limit(5).get();

    snap.forEach(doc => {
        console.log("DOC ID:", doc.id);
        console.log("FIELDS:", JSON.stringify(doc.data(), null, 2));
        console.log("---");
    });

    process.exit(0);
}

main().catch(e => {
    console.error(e);
    process.exit(1);
});
