const express = require("express");
const router = express.Router();
const ChatMessage = require("../models/chatMessage");
const { runGeminiAgent } = require("../services/geminiAgentService");
const { successResponse, errorResponse } = require("../utils/apiResponse");

// Process User Chat Prompt with Gemini AI & Tools
router.post("/message", async (req, res) => {
  try {
    const { userId, sessionId, prompt } = req.body;

    if (!userId || !prompt) {
      return errorResponse(res, "userId and prompt are required", 400);
    }

    const currentSessionId = sessionId || `session_${Date.now()}`;

    // Save User Message
    const userMsg = new ChatMessage({
      userId,
      sessionId: currentSessionId,
      role: "user",
      content: prompt
    });
    await userMsg.save();

    // Fetch conversation history for this session (up to last 10 messages)
    const history = await ChatMessage.find({ userId, sessionId: currentSessionId })
      .sort({ createdAt: 1 })
      .limit(10);

    // Run Gemini Agent Orchestrator
    const agentResult = await runGeminiAgent({
      userId,
      userPrompt: prompt,
      history: history.map(h => ({ role: h.role, content: h.content }))
    });

    // Save AI Model Response
    const modelMsg = new ChatMessage({
      userId,
      sessionId: currentSessionId,
      role: "model",
      content: agentResult.response,
      toolCalls: agentResult.toolCallsPerformed
    });
    await modelMsg.save();

    return successResponse(res, "Message processed", {
      sessionId: currentSessionId,
      reply: agentResult.response,
      toolCalls: agentResult.toolCallsPerformed
    });

  } catch (err) {
    console.error("Chat message error:", err);
    return errorResponse(res, err.message || "Failed to process chat message", 500);
  }
});

// Get Chat Session History
router.get("/history/:userId/:sessionId", async (req, res) => {
  try {
    const { userId, sessionId } = req.params;
    const messages = await ChatMessage.find({ userId, sessionId }).sort({ createdAt: 1 });

    return successResponse(res, "Chat history retrieved", messages);
  } catch (err) {
    console.error("Error fetching chat history:", err);
    return errorResponse(res, "Failed to fetch chat history", 500);
  }
});

// Clear Chat History
router.delete("/history/:userId/:sessionId", async (req, res) => {
  try {
    const { userId, sessionId } = req.params;
    await ChatMessage.deleteMany({ userId, sessionId });

    return successResponse(res, "Chat session cleared");
  } catch (err) {
    console.error("Error clearing chat history:", err);
    return errorResponse(res, "Failed to clear chat history", 500);
  }
});

module.exports = router;
