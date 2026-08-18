const mongoose = require("mongoose");

const ChatMessageSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    index: true
  },
  sessionId: {
    type: String,
    required: true,
    index: true
  },
  role: {
    type: String,
    enum: ["user", "model", "system", "tool"],
    required: true
  },
  content: {
    type: String,
    default: ""
  },
  toolCalls: [{
    toolName: String,
    args: mongoose.Schema.Types.Mixed,
    result: mongoose.Schema.Types.Mixed,
    status: {
      type: String,
      enum: ["pending", "success", "error"],
      default: "success"
    }
  }],
  createdAt: {
    type: Date,
    default: Date.now
  }
});

module.exports = mongoose.model("ChatMessage", ChatMessageSchema);
