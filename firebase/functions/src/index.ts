/**
 * WeAuto HMLR Cloud Functions
 *
 * onChat: Callable function for AI Playground with Gemini and vehicle RAG
 *
 * Author: CANVAS (WeAuto Operations Team)
 * Date: 2026-01-14
 */

import * as functions from "firebase-functions";
import * as admin from "firebase-admin";
import { GoogleGenAI } from "@google/genai";

// Initialize Firebase Admin with bronze-heron database
admin.initializeApp();
const db = admin.firestore();
db.settings({ databaseId: "bronze-heron" });

// Get Gemini API key from Firebase config/secrets
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || functions.config().gemini?.apikey;

/**
 * System prompt for the HMLR automotive AI assistant
 */
const SYSTEM_PROMPT = `You are an expert automotive sales consultant for a CDJR (Chrysler, Dodge, Jeep, Ram) dealership.

You have access to detailed specifications for vehicles in inventory. When answering questions about vehicles:
- Use the specific data provided in the context
- Be accurate about specs, features, and capabilities
- Compare vehicles when asked
- Be helpful and consultative, not pushy

If vehicle data is provided in the context, use it to give accurate answers.
If asked about vehicles not in the context, say you need to check the inventory.

Memory System: You are part of the HMLR (Hierarchical Memory with Long-term Retention) system.
- Short-Term: Current conversation context
- Long-Term: User preferences and past interactions
- Reflective: Insights from successful sales interactions

Use any provided user memory to personalize responses.`;

/**
 * Search vehicles in bronze-heron database for RAG context
 */
async function searchVehicles(query: string): Promise<string> {
    const queryLower = query.toLowerCase();

    // Extract potential vehicle identifiers from query
    const years: string[] = query.match(/\b(19|20)\d{2}\b/g) || [];
    const makes = ["chrysler", "dodge", "jeep", "ram"];
    const foundMakes = makes.filter((m) => queryLower.includes(m));

    // Common model names
    const models = [
        "durango",
        "challenger",
        "charger",
        "wrangler",
        "grand cherokee",
        "cherokee",
        "compass",
        "gladiator",
        "1500",
        "2500",
        "3500",
        "pacifica",
        "300",
    ];
    const foundModels = models.filter((m) => queryLower.includes(m));

    if (years.length === 0 && foundMakes.length === 0 && foundModels.length === 0) {
        return "";
    }

    try {
        // Get matching vehicles
        let vehiclesRef = db.collection("vehicles");
        const results: admin.firestore.QueryDocumentSnapshot[] = [];

        // Query by year if specified
        const snapshot = await vehiclesRef.limit(50).get();

        snapshot.forEach((doc) => {
            const data = doc.data();
            const identity = data.identity || {};
            const yearMatch = years.length === 0 || years.includes(identity.year?.toString());
            const makeMatch =
                foundMakes.length === 0 ||
                foundMakes.some((m) => identity.make?.toLowerCase().includes(m));
            const modelMatch =
                foundModels.length === 0 ||
                foundModels.some((m) => identity.model?.toLowerCase().includes(m));

            if (yearMatch && makeMatch && modelMatch) {
                results.push(doc);
            }
        });

        if (results.length === 0) {
            return "";
        }

        // Build context from matching vehicles (limit to 3 for token efficiency)
        const vehicleContext = results.slice(0, 3).map((doc) => {
            const data = doc.data();
            const identity = data.identity || {};
            const capabilities = data.capabilities || {};
            const powertrain = data.powertrain?.engine || {};
            const notes = data.notes || {};

            return `
## ${identity.year} ${identity.make} ${identity.model} ${identity.trim || ""}

**Key Features:** ${notes.key_features || "N/A"}
**Sales Tip:** ${notes.sales_tip || "N/A"}

**Powertrain:**
- Engine: ${powertrain.name || "N/A"}
- Horsepower: ${powertrain.horsepower || "N/A"} hp
- Torque: ${powertrain.torque || "N/A"} lb-ft
- Transmission: ${powertrain.transmission || "N/A"}
- Drivetrain: ${powertrain.drivetrain || "N/A"}

**Capabilities:**
- Towing: ${capabilities.towing_max_lbs ? capabilities.towing_max_lbs.toLocaleString() + " lbs" : "N/A"}
- Payload: ${capabilities.payload_max_lbs ? capabilities.payload_max_lbs.toLocaleString() + " lbs" : "N/A"}
- MPG Combined: ${capabilities.fuel_economy_combined || "N/A"}
- 0-60 mph: ${capabilities["0_60_time"] ? capabilities["0_60_time"] + "s" : "N/A"}
`;
        });

        return `
---
## VEHICLE DATA FROM INVENTORY

${vehicleContext.join("\n")}
---
`;
    } catch (error) {
        console.error("Error searching vehicles:", error);
        return "";
    }
}

/**
 * Load user memory from Firestore
 */
async function loadUserMemory(userId: string): Promise<string> {
    try {
        const memoryRef = db.collection("users").doc(userId).collection("memory").doc("preferences");
        const memoryDoc = await memoryRef.get();

        if (!memoryDoc.exists) {
            return "";
        }

        const memory = memoryDoc.data();
        return `
---
## USER MEMORY (HMLR Long-Term)

**Preferences:** ${JSON.stringify(memory?.preferences || {})}
**Recent Vehicles Viewed:** ${(memory?.recentVehicles || []).join(", ")}
---
`;
    } catch (error) {
        console.error("Error loading user memory:", error);
        return "";
    }
}

/**
 * Save chat message to Firestore
 */
async function saveChatMessage(
    userId: string,
    sessionId: string,
    role: string,
    content: string,
    metadata?: any
): Promise<void> {
    try {
        const chatRef = db
            .collection("chat_logs")
            .doc(userId)
            .collection("sessions")
            .doc(sessionId);

        const messageData: any = {
            role,
            content,
            timestamp: new Date().toISOString(),
        };

        if (metadata) {
            messageData.metadata = metadata;
        }

        await chatRef.set(
            {
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                messages: admin.firestore.FieldValue.arrayUnion(messageData),
            },
            { merge: true }
        );
    } catch (error) {
        console.error("Error saving chat message:", error);
    }
}

/**
 * Save generated media to user's gallery
 * Images are uploaded to Firebase Storage to avoid Firestore 1MB limit
 */
async function saveToGallery(
    userId: string,
    type: "image" | "video" | "audio",
    prompt: string,
    model: string,
    base64Data?: string,
    url?: string
): Promise<string> {
    try {
        const assetId = `${type}-${Date.now()}`;
        const assetRef = db.collection("media").doc(userId).collection("assets").doc(assetId);

        let storageUrl = url || null;

        // If base64 data provided (images), upload to Storage
        if (base64Data && type === "image") {
            try {
                // Use the specific bucket found via gcloud
                const bucket = admin.storage().bucket("guess-63e3d.firebasestorage.app");
                const filePath = `media/${userId}/generated/${assetId}.png`;
                const file = bucket.file(filePath);

                // Convert base64 to buffer
                const buffer = Buffer.from(base64Data, 'base64');

                // Upload to Storage
                await file.save(buffer, {
                    metadata: {
                        contentType: 'image/png',
                        metadata: {
                            prompt,
                            model,
                            generatedAt: new Date().toISOString()
                        }
                    }
                });

                // Make file publicly readable
                await file.makePublic();

                // Get public URL
                storageUrl = `https://storage.googleapis.com/${bucket.name}/${filePath}`;

                console.log(`✅ Uploaded image to Storage: ${storageUrl}`);
            } catch (storageError) {
                console.error("Error uploading to Storage:", storageError);
                // Fall back to saving in Firestore if Storage fails (will fail for large images)
                // This is just for debugging
            }
        }

        await assetRef.set({
            id: assetId,
            type,
            source: "generated",
            name: prompt.substring(0, 50) + (prompt.length > 50 ? "..." : ""),
            prompt,
            model,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            url: storageUrl,
            tags: [],
            collectionIds: [],
            metadata: {
                generatedAt: new Date().toISOString()
            }
        });

        console.log(`✅ Saved ${type} to gallery: ${assetId}`);
        return assetId;
    } catch (error) {
        console.error("Error saving to gallery:", error);
        return "";
    }
}

/**
 * onChat - Callable Cloud Function for AI Playground
 *
 * Request body:
 *   - message: string (user's message)
 *   - sessionId: string (chat session ID)
 *   - history: array of {role, content} (conversation history)
 *   - config: optional generation config
 */
export const onChat = functions.https.onCall(async (data, context) => {
    // Verify authentication
    if (!context.auth) {
        throw new functions.https.HttpsError("unauthenticated", "Authentication required");
    }

    const userId = context.auth.uid;
    const { message, sessionId, history = [], config = {} } = data;

    if (!message || typeof message !== "string") {
        throw new functions.https.HttpsError("invalid-argument", "Message is required");
    }

    if (!GEMINI_API_KEY) {
        throw new functions.https.HttpsError(
            "failed-precondition",
            "Gemini API key not configured. Set GEMINI_API_KEY in environment."
        );
    }

    // Get model from config (default to gemini-2.5-flash)
    const selectedModel = config.model || "gemini-2.5-flash";

    // Initialize the GenAI client
    const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });

    // Helper: Refine prompt if history exists
    let refinedPrompt = message;
    if (history.length > 0 && (selectedModel.includes("imagen") || selectedModel.includes("veo"))) {
        try {
            const contextMsg = history.map((m: any) => `${m.role}: ${m.content}`).join("\n");
            const refinementPrompt = `
                You are an expert prompt engineer for AI image/video generation.
                The user is having a conversation. Convert their latest request into a single, detailed, standalone prompt that captures the full context of the previous conversation.
                
                Conversation History:
                ${contextMsg}
                
                Latest Request: "${message}"
                
                Output ONLY the refined prompt text. Do not include "Here is the prompt" or markdown.
            `;

            const refinerModel = "gemini-1.5-flash"; // Fast & cheap
            const refinerResponse = await ai.models.generateContent({
                model: refinerModel,
                contents: [{ role: "user", parts: [{ text: refinementPrompt }] }]
            });

            const refined = refinerResponse.text?.trim();
            if (refined) {
                console.log(`✨ Refined Prompt: "${message}" -> "${refined}"`);
                refinedPrompt = refined;
            }
        } catch (err) {
            console.warn("Prompt refinement failed, using original prompt:", err);
        }
    }

    try {
        // ===== IMAGEN IMAGE GENERATION =====
        if (selectedModel.includes("imagen")) {
            const response = await ai.models.generateImages({
                model: selectedModel,
                prompt: refinedPrompt,
                config: {
                    numberOfImages: config.numResults || 1,
                    aspectRatio: config.aspectRatio || "1:1"
                }
            });

            // Get the first generated image
            const imageData = response.generatedImages?.[0]?.image?.imageBytes;
            if (!imageData) {
                throw new Error("Image generation failed - no image returned");
            }

            // Save to gallery FIRST to get the assetId
            const assetId = await saveToGallery(userId, "image", message, selectedModel, imageData);

            // Save to chat history with the assetId in metadata
            await saveChatMessage(userId, sessionId || "default", "user", message);
            await saveChatMessage(userId, sessionId || "default", "assistant", "[Generated Image]", {
                type: "image",
                assetId: assetId
            });

            return {
                success: true,
                imageBase64: imageData,
                assetId,
                response: null,
                vehiclesFound: false
            };
        }

        // ===== VEO VIDEO GENERATION =====
        if (selectedModel.includes("veo")) {
            let operation = await ai.models.generateVideos({
                model: selectedModel,
                prompt: refinedPrompt,
                config: {
                    numberOfVideos: 1,
                    resolution: config.resolution || "720p",
                    aspectRatio: config.aspectRatio || "16:9"
                }
            });

            // Poll for completion (video generation takes time)
            let attempts = 0;
            while (!operation.done && attempts < 60) {
                await new Promise(resolve => setTimeout(resolve, 5000));
                operation = await ai.operations.getVideosOperation({ operation });
                attempts++;
            }

            if (!operation.done) {
                throw new Error("Video generation timed out");
            }

            const videoUri = operation.response?.generatedVideos?.[0]?.video?.uri;
            if (!videoUri) {
                throw new Error("Video generation failed - no video returned");
            }

            // Save to gallery FIRST to get the assetId
            const videoFullUrl = `${videoUri}&key=${GEMINI_API_KEY}`;
            const assetId = await saveToGallery(userId, "video", message, selectedModel, undefined, videoFullUrl);

            // Save to chat history with the assetId in metadata
            await saveChatMessage(userId, sessionId || "default", "user", message);
            await saveChatMessage(userId, sessionId || "default", "assistant", "[Generated Video]", {
                type: "video",
                assetId: assetId
            });

            return {
                success: true,
                videoUrl: videoFullUrl,
                assetId,
                response: null,
                vehiclesFound: false
            };
        }

        // ===== STANDARD GEMINI TEXT CHAT =====
        // Build RAG context
        const vehicleContext = await searchVehicles(message);
        const userMemory = await loadUserMemory(userId);

        // Build system instruction (custom or default)
        const systemInst = config.systemInstruction && config.systemInstruction.trim()
            ? config.systemInstruction
            : SYSTEM_PROMPT;

        // Build full context for injection
        const contextParts = [message];
        if (vehicleContext || userMemory || systemInst) {
            contextParts.push("\n\n[System context - use this to answer accurately:]");
            contextParts.push(systemInst);
            if (userMemory) contextParts.push(userMemory);
            if (vehicleContext) contextParts.push(vehicleContext);
        }
        const messageWithContext = contextParts.join("\n");

        // Convert history to Gemini format
        const chatHistory = history.map((msg: { role: string; content: string }) => ({
            role: msg.role === "user" ? "user" : "model",
            parts: [{ text: msg.content }],
        }));

        // Use generateContent for text models
        const response = await ai.models.generateContent({
            model: selectedModel,
            contents: [
                ...chatHistory,
                { role: "user", parts: [{ text: messageWithContext }] }
            ],
            config: {
                temperature: config.temperature || 0.7,
                topP: config.topP || 0.95,
                topK: config.topK || 40,
                maxOutputTokens: config.maxOutputTokens || 2048,
            }
        });

        const responseText = response.text || "";

        // Save to chat history
        await saveChatMessage(userId, sessionId || "default", "user", message);
        await saveChatMessage(userId, sessionId || "default", "assistant", responseText);

        return {
            success: true,
            response: responseText,
            vehiclesFound: vehicleContext.length > 0,
        };
    } catch (error: any) {
        console.error("Generation API error:", error);
        throw new functions.https.HttpsError("internal", error.message || "Failed to generate response");
    }
});

/**
 * Health check function
 */
export const healthCheck = functions.https.onRequest(async (req, res) => {
    res.json({
        status: "ok",
        database: "bronze-heron",
        timestamp: new Date().toISOString(),
    });
});
