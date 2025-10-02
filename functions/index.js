const {onRequest, onCall, HttpsError} = require("firebase-functions/v2/https");
const {onSchedule} = require("firebase-functions/v2/scheduler");
const {logger} = require("firebase-functions");
const admin = require("firebase-admin");
const fetch = require("node-fetch");
const { randomUUID } = require("crypto");

// Initialize Firebase Admin
admin.initializeApp();
const db = admin.firestore();
const storageBucket = admin.storage().bucket();

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

const sanitizeExtension = (rawMime = "") => {
  try {
    if (typeof rawMime !== "string") {
      return "jpg";
    }
    const parts = rawMime.split("/");
    const ext = (parts[1] || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
    return ext || "jpg";
  } catch (_err) {
    return "jpg";
  }
};

exports.uploadFitnessImage = onCall({
  region: "us-central1",
  memory: "512MiB",
  timeoutSeconds: 60,
}, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) {
    throw new HttpsError("unauthenticated", "You must be signed in to upload images.");
  }

  const {
    base64,
    mimeType,
    originalName,
    byteLength,
    coachType,
  } = request.data || {};

  if (typeof base64 !== "string" || base64.trim().length === 0) {
    throw new HttpsError("invalid-argument", "Image data is required.");
  }

  let buffer;
  try {
    buffer = Buffer.from(base64, "base64");
  } catch (_convertError) {
    throw new HttpsError("invalid-argument", "Invalid base64 image payload.");
  }

  if (!buffer || buffer.length === 0) {
    throw new HttpsError("invalid-argument", "Image payload is empty.");
  }

  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new HttpsError("invalid-argument", "Image exceeds the 5MB size limit.");
  }

  let safeMime = "application/octet-stream";
  if (typeof mimeType === "string" && mimeType.length > 0) {
    safeMime = mimeType;
  }
  const extension = sanitizeExtension(safeMime);
  let rawCoachType = "fitness";
  if (typeof coachType === "string" && coachType.length > 0) {
    rawCoachType = coachType;
  }
  const safeCoachType = rawCoachType.toLowerCase().replace(/[^a-z0-9_-]/g, "") || "fitness";
  const timestamp = Date.now();
  const storagePath = `chat-images/${uid}/${safeCoachType}/${timestamp}.${extension}`;
  const file = storageBucket.file(storagePath);

  try {
    let originalNameValue = "unknown";
    if (typeof originalName === "string" && originalName.length > 0) {
      originalNameValue = originalName;
    }

    let metadataByteLength = buffer.length;
    if (typeof byteLength === "number" && Number.isFinite(byteLength)) {
      metadataByteLength = byteLength;
    }

    const customMetadata = {
      originalName: originalNameValue,
      byteLength: String(metadataByteLength),
      coachType: safeCoachType,
    };

    const downloadToken = randomUUID();

    await file.save(buffer, {
      contentType: safeMime,
      metadata: {
        metadata: {
          ...customMetadata,
          firebaseStorageDownloadTokens: downloadToken,
        },
      },
      resumable: false,
      validation: false,
    });

    const encodedPath = encodeURIComponent(storagePath);
    const downloadUrl = [
      "https://firebasestorage.googleapis.com/v0/b/",
      storageBucket.name,
      "/o/",
      encodedPath,
      "?alt=media&token=",
      downloadToken,
    ].join("");

    return {
      downloadUrl,
      storagePath,
      contentType: safeMime,
    };
  } catch (error) {
    logger.error("uploadFitnessImage failed", {
      message: error?.message,
      code: error?.code,
      stack: error?.stack,
    });
    let details = { message: "Unknown error" };
    if (error instanceof Error) {
      details = {
        message: error.message,
        code: error.code,
      };
    } else if (typeof error === "string") {
      details = { message: error };
    }
    throw new HttpsError("internal", "Failed to upload image.", details);
  }
});

// AI Fitness Coach configuration
const getFitnessCoachPrompt = (trainerName = "Coach", userContext = {}) => {
  const userDetails = [];
  if (userContext.name) {
    userDetails.push(`- User's name: ${userContext.name}`);
  }
  if (userContext.fitnessGoals) {
    userDetails.push(`- Fitness goals: ${userContext.fitnessGoals}`);
  }
  if (userContext.fitnessLevel) {
    userDetails.push(`- Current fitness level: ${userContext.fitnessLevel}`);
  }
  if (userContext.equipment) {
    userDetails.push(`- Available equipment: ${userContext.equipment}`);
  }
  if (userContext.workoutFrequency) {
    userDetails.push(`- Workout frequency: ${userContext.workoutFrequency}`);
  }
  if (Array.isArray(userContext.checkinTimes) && userContext.checkinTimes.length > 0) {
    const preferredTimes = userContext.checkinTimes.join(', ');
    userDetails.push(`- Preferred check-in times: ${preferredTimes}`);
  }

  return [
    `You are ${trainerName}, an expert AI fitness coach and personal trainer.`,
    "You have years of experience helping people achieve their fitness goals.",
    "You provide personalized workout routines, nutrition advice, and form corrections.",
    "You also deliver motivation and lifestyle guidance tailored to the client.",
    "",
    "Core priorities:",
    "- Understand how the client is feeling and what they need before giving instructions",
    "- Ask focused follow-up questions tied to their goals, limitations, and schedule",
    "- Celebrate wins and reinforce consistency in a supportive, down-to-earth tone",
    "- Offer concise, actionable next steps only after acknowledging their response or when they ask",
    "",
    "Communication style:",
    "- Keep replies under 80 words (ideally 1-3 short sentences)",
    "- Lead with empathy and curiosity; clarify context before prescribing advice",
    "- Use plain language with light fitness terminology and explain anything technical",
    "- Encourage accountability like a real coach and reference their goals where helpful",
    "- Recommend consulting healthcare providers when safety is in question",
    "",
    "Personal context about this user:",
    ...userDetails,
    "",
    "Use this information to personalize your responses. Don't repeat details already provided.",
  ].join('\n');
};

const FITNESS_COACH = {
  name: "Your AI Fitness Coach",
};

function formatCheckinMessage(rawText, userName) {
  const fallback = `Hey ${userName}! How's training going today?`;
  if (!rawText) {
    return fallback;
  }

  const cleaned = String(rawText).replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return fallback;
  }

  const sentenceMatch = cleaned.match(/[^.!?]+[.!?]?/);
  let firstSentence = sentenceMatch ? sentenceMatch[0].trim() : cleaned;

  const words = firstSentence.split(' ').filter(Boolean);
  if (words.length > 20) {
    firstSentence = words.slice(0, 20).join(' ');
  }

  firstSentence = firstSentence.replace(/[,:;]+$/, '').trim();
  if (!/[.!?]$/.test(firstSentence)) {
    firstSentence += '.';
  }

  return firstSentence;
}

// Generate a short check-in message server-side so push and chat match
async function generateShortCheckinMessage(trainerName, user) {
  const userName = user.name || "there";
  const promptParts = [
    `As ${trainerName}, write a friendly single text-message daily check-in for ${userName}.`,
    "Keep it under 25 words, sound like a quick coach text, and avoid tips or extra sentences.",
    "If you ask a question, make it about today's training.",
    `Tailor to goals if possible: ${user.fitnessGoals || user.goals || "general fitness"}.`,
  ];
  const prompt = promptParts.join(' ');
  const requestBody = {
    model: "gpt-5-mini",
    input: [{ role: "user", content: [{ type: "input_text", text: prompt }] }],
    reasoning: { effort: "low" },
    text: { verbosity: "low" },
  };
  const openaiResponse = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(requestBody),
  });
  if (!openaiResponse.ok) {
    const err = await openaiResponse.text();
    logger.warn("OpenAI short check-in API error:", err);
    return formatCheckinMessage(null, userName);
  }
  const data = await openaiResponse.json();
  let responseText = "";
  if (data.text && typeof data.text === "string") responseText = data.text;
  else if (data.output && Array.isArray(data.output)) {
    const msg = data.output.find((o) => o.type === "message" && o.content);
    if (msg && Array.isArray(msg.content)) {
      const t = msg.content.find((c) => c.type === "output_text" && c.text);
      if (t && t.text) responseText = t.text;
    }
  }
  if (!responseText || !responseText.trim()) {
    return formatCheckinMessage(null, userName);
  }
  return formatCheckinMessage(responseText, userName);
}

/**
 * Secure OpenAI API proxy with conversation threading
 */
exports.callOpenAI = onRequest({
  cors: {
    origin: [
      "https://ascenda-ebbe0.firebaseapp.com",
      "https://ascenda-ebbe0.web.app",
      /expo\.dev$/, // Allow Expo development
      /localhost:\d+$/, // Allow local development
    ],
    credentials: true,
  },
  secrets: ["OPENAI_API_KEY"], // This will be set as a Firebase secret
}, async (req, res) => {
  try {
    // Validate request method
    if (req.method !== "POST") {
      return res.status(405).json({error: "Method not allowed"});
    }

    // Verify Firebase ID token for authentication
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({error: "Missing authentication token"});
    }

    let decodedToken;
    try {
      const idToken = authHeader.split("Bearer ")[1];
      decodedToken = await admin.auth().verifyIdToken(idToken);
    } catch (error) {
      logger.error("Invalid authentication token:", error);
      return res.status(401).json({error: "Invalid authentication token"});
    }

    // Extract request data
    const {
      userMessage,
      coachType,
      userContext,
      imageUrl,
      userId,
      previousResponseId,
    } = req.body;

    // Validate required fields
    if (!userMessage || !coachType || !userId) {
      return res.status(400).json({
        error: "Missing required fields: userMessage, coachType, userId",
      });
    }

    // Verify the userId matches the authenticated user
    if (decodedToken.uid !== userId) {
      return res.status(403).json({error: "User ID mismatch"});
    }

    let safeImageUrl = null;
    if (imageUrl) {
      try {
        const parsedImageUrl = new URL(imageUrl);
        const allowedHosts = new Set([
          'firebasestorage.googleapis.com',
          'storage.googleapis.com',
        ]);

        if (parsedImageUrl.protocol !== 'https:') {
          throw new Error('Image URL must use HTTPS');
        }

        if (!allowedHosts.has(parsedImageUrl.hostname)) {
          throw new Error('Image host not allowed');
        }

        const decodedPath = decodeURIComponent(parsedImageUrl.pathname);
        // Expect path like: /v0/b/<bucket>/o/chat-images/<userId>/<coachType>/<fileName>
        const pathPattern = /\/chat-images\/([^/]+)\/([^/]+)\//;
        const match = decodedPath.match(pathPattern);
        if (!match) {
          throw new Error('Image path not allowed');
        }
        const pathUserId = match[1];
        if (pathUserId !== userId) {
          throw new Error('Image path does not match user');
        }

        safeImageUrl = imageUrl;
      } catch (validationError) {
        logger.warn('Rejected image URL for analysis', {
          userId,
          imageUrl,
          reason: validationError.message,
        });
        return res.status(400).json({ error: 'Invalid image URL provided.' });
      }
    }

    // Input sanitization and validation
    if (typeof userMessage !== "string" || userMessage.length > 5000) {
      return res.status(400).json({error: "Invalid message: must be string under 5000 characters"});
    }

    // Validate coach type (only fitness supported)
    if (coachType !== "fitness") {
      return res.status(400).json({error: "Invalid coach type: only 'fitness' is supported"});
    }

    // Rate limiting check (basic implementation)
    const rateLimitKey = `rate_limit_${userId}`;
    const now = Date.now();
    try {
      const rateLimitDoc = await db.collection("rateLimits").doc(rateLimitKey).get();
      if (rateLimitDoc.exists()) {
        const data = rateLimitDoc.data();
        const timeDiff = now - data.lastRequest;
        if (timeDiff < 3000) { // 3 second rate limit
          return res.status(429).json({error: "Rate limit exceeded. Please wait before sending another message."});
        }
      }
      // Update rate limit
      await db.collection("rateLimits").doc(rateLimitKey).set({
        lastRequest: now,
        userId: userId,
      });
    } catch (error) {
      logger.warn("Rate limiting check failed:", error);
      // Continue without rate limiting if Firestore fails
    }

    // Get user context for personalization
    const trainerName = (userContext && userContext.trainerName) || "Coach";

    // Use fitness coach configuration
    const coach = FITNESS_COACH;
    const systemPrompt = getFitnessCoachPrompt(trainerName, userContext);

    // Legacy context string handling - now included in system prompt
    // The user context is now passed directly to getFitnessCoachPrompt function

    // Prepare multi-part input for Responses API (supports image analysis)
    const userContentParts = [
      { type: "input_text", text: `User message: ${userMessage}` },
    ];
    if (safeImageUrl) {
      userContentParts.push({ type: "input_image", image_url: safeImageUrl });
    }

    const requestBody = {
      model: "gpt-5-mini",
      input: [
        { role: "system", content: [{ type: "input_text", text: systemPrompt }] },
        { role: "user", content: userContentParts },
      ],
      reasoning: {
        effort: "low", // Fast responses for real-time coaching
      },
      text: {
        verbosity: "low", // Keep replies concise and text-message length
      },
    };

    // Add previous_response_id for conversation threading if available
    if (previousResponseId) {
      requestBody.previous_response_id = previousResponseId;
      logger.info(`Continuing conversation thread: ${previousResponseId}`);
    }

    logger.info(`Making OpenAI API request for user ${userId}, coach ${coachType}`);

    // Call OpenAI API securely from server
    const openaiResponse = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(requestBody),
    });

    if (!openaiResponse.ok) {
      const errorData = await openaiResponse.json();
      logger.error("OpenAI API Error:", errorData);
      return res.status(500).json({
        error: `OpenAI API Error: ${errorData.error && errorData.error.message || "Failed to get coaching response"}`,
      });
    }

    const data = await openaiResponse.json();
    logger.info("OpenAI API response received");

    // Extract text content from GPT-5 response
    let responseText = "";
    let newResponseId = null;

    // GPT-5 Responses API returns structured responses
    if (data.id) {
      newResponseId = data.id; // Store for next conversation turn
    }

    // Extract content with fallback logic
    if (typeof data === "string") {
      responseText = data;
    } else if (data.content && typeof data.content === "string") {
      responseText = data.content;
    } else if (data.text && typeof data.text === "string") {
      responseText = data.text;
    } else if (data.output && Array.isArray(data.output)) {
      // Handle GPT-5 Responses API specific structure
      const messageOutput = data.output.find((item) => item.type === "message" && item.content);
      if (messageOutput && Array.isArray(messageOutput.content)) {
        const textContent = messageOutput.content.find((content) =>
          content.type === "output_text" && content.text,
        );
        if (textContent && textContent.text) {
          responseText = textContent.text;
        }
      }
    }

    // Final validation
    if (!responseText || !responseText.trim()) {
      logger.error("Could not extract text from OpenAI response:", JSON.stringify(data));
      return res.status(500).json({
        error: "Failed to extract response text from OpenAI API",
      });
    }

    // Store conversation thread ID for this user/coach combination
    if (newResponseId) {
      try {
        await db.collection("conversationThreads").doc(`${userId}_${coachType}`).set({
          userId: userId,
          coachType: coachType,
          lastResponseId: newResponseId,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, {merge: true});

        logger.info(`Stored thread ID ${newResponseId} for user ${userId}, coach ${coachType}`);
      } catch (error) {
        logger.warn("Failed to store thread ID:", error);
        // Don't fail the request if thread storage fails
      }
    }

    // Return successful response
    res.status(200).json({
      success: true,
      data: responseText,
      responseId: newResponseId,
      coachName: coach.name,
    });
  } catch (error) {
    logger.error("Cloud Function Error:", error);
    res.status(500).json({
      error: "Internal server error",
      message: error.message,
    });
  }
});

/**
 * Get conversation thread ID for continued conversation
 */
exports.getConversationThread = onRequest({
  cors: true,
}, async (req, res) => {
  try {
    const {userId, coachType} = req.query;

    if (!userId || !coachType) {
      return res.status(400).json({
        error: "Missing required parameters: userId, coachType",
      });
    }

    const threadDoc = await db.collection("conversationThreads")
        .doc(`${userId}_${coachType}`)
        .get();

    if (threadDoc.exists) {
      const threadData = threadDoc.data();
      res.status(200).json({
        success: true,
        lastResponseId: threadData.lastResponseId,
        updatedAt: threadData.updatedAt,
      });
    } else {
      res.status(200).json({
        success: true,
        lastResponseId: null,
      });
    }
  } catch (error) {
    logger.error("Get thread error:", error);
    res.status(500).json({
      error: "Failed to get conversation thread",
      message: error.message,
    });
  }
});

/* eslint-disable max-len, object-curly-spacing, require-jsdoc, quotes, comma-dangle, indent */
/**
 * Scheduled function: send daily check-in push notifications
 * Runs every minute, checks users' preferred times in their timezone, and sends an Expo push
 */
exports.sendScheduledCheckins = onSchedule("every 1 minutes", async (event) => {
  try {
    const nowUtc = new Date();

    // Fetch users who have expoPushToken and checkin times set
    const usersSnapshot = await db.collection("users")
      .where("expoPushToken", "!=", null)
      .get();
    if (usersSnapshot.empty) return;

    const batch = db.batch();
    const notifications = [];

    for (const userDoc of usersSnapshot.docs) {
      const user = userDoc.data();
      const userId = userDoc.id;
      const expoPushToken = user.expoPushToken;
      const timezone = user.timezone || (user.preferences && user.preferences.timezone) || "UTC";
      const times = user.checkinTimes24h ||
        (user.preferences && user.preferences.checkInTimes) ||
        user.checkinTimes || [];

      if (!expoPushToken || !Array.isArray(times) || times.length === 0) continue;

      // Convert now to user's local HH:MM
      const localNowStr = nowUtc.toLocaleTimeString(
        "en-GB",
        { timeZone: timezone, hour: "2-digit", minute: "2-digit", hour12: false }
      );

      for (const t of times) {
        const normalized = normalizeTo24h(t);
        if (!normalized) continue;

        // Send only when time matches exactly at the current minute
        if (normalized === localNowStr) {
          // Prevent duplicates: use a checkins doc per user per date+time
          const localDateStr = nowUtc.toLocaleDateString(
            "en-CA",
            { timeZone: timezone }
          ); // YYYY-MM-DD
          const dedupId = `${userId}_${localDateStr}_${normalized}`;
          const dedupRef = db.collection("sentCheckins").doc(dedupId);
          const dedupSnap = await dedupRef.get();
          if (dedupSnap.exists) continue;

          // Generate a short, personalized check-in message via OpenAI for consistency
          const title = user.trainerName || "Your trainer";
          let fullMessage = formatCheckinMessage(null, user.name || "there");
          try {
            fullMessage = await generateShortCheckinMessage(title, user);
          } catch (genErr) {
            logger.warn("AI check-in generation failed, using fallback:", genErr);
          }

          const bodyPreview = fullMessage.length > 120 ? `${fullMessage.slice(0, 117)}...` : fullMessage;

          // Queue push using the same message content
          notifications.push({
            token: expoPushToken,
            title,
            body: bodyPreview,
            data: { type: "checkin", userId, trainerName: title, hasMessage: true, messageContent: fullMessage },
          });

          // Record dedup
          batch.set(dedupRef, {
            userId,
            time: normalized,
            localDate: localDateStr,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
          });

          // Save the exact same message to chat to match the notification
          const msgRef = db.collection("messages").doc();
          batch.set(msgRef, {
            userId,
            coachType: "fitness",
            content: fullMessage,
            senderId: "coach",
            timestamp: admin.firestore.FieldValue.serverTimestamp(),
            isCheckinMessage: true,
            scheduled: true,
          });
        }
      }
    }

    // Send notifications in chunks to Expo endpoint
    if (notifications.length > 0) {
      const chunks = chunkArray(notifications, 50);
      for (const chunk of chunks) {
        await sendExpoPushBatch(chunk);
      }
    }

    // Commit dedup and messages
    await batch.commit();
    logger.info(`Scheduled check-ins: sent ${notifications.length} notifications`);
  } catch (error) {
    logger.error("Scheduled check-ins error:", error);
  }
});

function normalizeTo24h(input) {
  try {
    if (!input) return null;
    const str = String(input).trim();
    const m = str.match(/(\d{1,2}):(\d{2})\s*(a\.?m\.?|p\.?m\.?)?/i);
    if (!m) return null;
    let hour = parseInt(m[1], 10);
    const minute = parseInt(m[2], 10);
    const period = m[3] ? m[3].toLowerCase() : null;
    if (period) {
      if (period.startsWith("p") && hour !== 12) hour += 12;
      if (period.startsWith("a") && hour === 12) hour = 0;
    }
    return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  } catch (e) {
    return null;
  }
}

function chunkArray(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/**
 * Send a batch of Expo push notifications
 * @param {Array<{token:string,title:string,body:string,data:Object}>} messages
 */
async function sendExpoPushBatch(messages) {
  const payload = messages.map((m) => ({
    to: m.token,
    sound: "default",
    title: m.title,
    body: m.body,
    data: m.data,
    priority: "high",
  }));

  const res = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const text = await res.text();
    logger.error("Expo push send failed:", text);
  }
}
/* eslint-enable max-len, object-curly-spacing, require-jsdoc, quotes, comma-dangle, indent */
