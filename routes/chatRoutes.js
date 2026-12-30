const express = require("express");
const router = express.Router();
const ChatMessage = require("../models/chatMessage");
const { runGeminiAgent } = require("../services/geminiAgentService");
const v = require("../middleware/validate");
const { requireAuth, sameUser } = require("../middleware/session");
const { requireAgentUser } = require("../middleware/agentAccess");
const { successResponse, errorResponse } = require("../utils/apiResponse");

router.use(requireAuth, requireAgentUser);
router.param("userId", sameUser);
router.param("sessionId", (req, res, next, value) =>
  v.text(value, 100) ? next() : errorResponse(res, "Invalid session", 400)
);

// Process a chat prompt with Gemini and its tools
router.post("/message", async (req, res) => {
  try {
    const prompt = v.text(req.body.prompt, 8000);
    const sessionId = v.text(req.body.sessionId, 100) || `session_${Date.now()}`;
    if (!prompt) return errorResponse(res, "A prompt is required", 400);

    const userId = req.userId;
    await ChatMessage.create({ userId, sessionId, role: "user", content: prompt });

    // The last 10 messages of this session, oldest first
    const history = (await ChatMessage.find({ userId, sessionId }).sort({ createdAt: -1 }).limit(10)).reverse();

    const agentResult = await runGeminiAgent({
      userId,
      userPrompt: prompt,
      history: history.slice(0, -1).map((h) => ({ role: h.role, content: h.content })),
    });

    await ChatMessage.create({
      userId,
      sessionId,
      role: "model",
      content: agentResult.response,
      toolCalls: agentResult.toolCallsPerformed,
    });

    return successResponse(res, "Message processed", {
      sessionId,
      reply: agentResult.response,
      toolCalls: agentResult.toolCallsPerformed,
    });
  } catch (err) {
    console.error("Chat message error:", err.message);
    return errorResponse(res, "Failed to process chat message", 500);
  }
});

router.get("/history/:userId/:sessionId", async (req, res) => {
  try {
    const messages = await ChatMessage.find({ userId: req.userId, sessionId: req.params.sessionId }).sort({ createdAt: 1 });
    return successResponse(res, "Chat history retrieved", messages);
  } catch (err) {
    console.error("Chat history error:", err.message);
    return errorResponse(res, "Failed to fetch chat history", 500);
  }
});

router.delete("/history/:userId/:sessionId", async (req, res) => {
  try {
    await ChatMessage.deleteMany({ userId: req.userId, sessionId: req.params.sessionId });
    return successResponse(res, "Chat session cleared");
  } catch (err) {
    console.error("Chat clear error:", err.message);
    return errorResponse(res, "Failed to clear chat history", 500);
  }
});

module.exports = router;
