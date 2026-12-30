const express = require("express");
const router = express.Router();
const Credential = require("../models/credential");
const { encrypt } = require("../services/encryptionService");
const v = require("../middleware/validate");
const { requireAuth, sameUser } = require("../middleware/session");
const { requireAgentUser } = require("../middleware/agentAccess");
const { successResponse, errorResponse } = require("../utils/apiResponse");

const TYPES = ["gemini", "github", "telegram", "aws", "repository"];
const METADATA_KEYS = ["chatId", "host", "username", "port", "url", "defaultBranch"];

router.use(requireAuth, requireAgentUser);
router.param("userId", sameUser);
router.param("credId", (req, res, next, value) =>
  v.isObjectId(value) ? next() : errorResponse(res, "Credential not found", 404)
);

// Keeps only the known settings, each as a short string.
function cleanMetadata(input) {
  const result = {};
  for (const key of METADATA_KEYS) {
    const value = v.text(typeof input?.[key] === "number" ? String(input[key]) : input?.[key], 500);
    if (value) result[key] = value;
  }
  return result;
}

router.post("/", async (req, res) => {
  try {
    const { type } = req.body;
    const name = v.text(req.body.name, 100);
    const secretData = v.text(req.body.secretData, 20000);

    if (!name || !secretData) return errorResponse(res, "type, name and secretData are required", 400);
    if (!TYPES.includes(type)) return errorResponse(res, `Invalid type. Must be one of: ${TYPES.join(", ")}`, 400);

    const credential = await Credential.create({
      userId: req.userId,
      type,
      name,
      ...encrypt(secretData),
      metadata: cleanMetadata(req.body.metadata),
    });

    return successResponse(res, "Credential securely stored in vault",
      { id: credential._id, name: credential.name, type: credential.type, metadata: credential.metadata }, 201);
  } catch (err) {
    console.error("Error saving credential:", err.message);
    return errorResponse(res, "Failed to save credential", 500);
  }
});

// Never returns the stored secret
router.get("/user/:userId", async (req, res) => {
  try {
    const credentials = await Credential.find({ userId: req.userId }).select("-encryptedData -iv -tag");
    return successResponse(res, "Credentials retrieved successfully", credentials);
  } catch (err) {
    console.error("Error fetching credentials:", err.message);
    return errorResponse(res, "Failed to fetch credentials", 500);
  }
});

router.delete("/:userId/:credId", async (req, res) => {
  try {
    const deleted = await Credential.findOneAndDelete({ _id: req.params.credId, userId: req.userId });
    if (!deleted) return errorResponse(res, "Credential not found", 404);
    return successResponse(res, "Credential deleted successfully");
  } catch (err) {
    console.error("Error deleting credential:", err.message);
    return errorResponse(res, "Failed to delete credential", 500);
  }
});

module.exports = router;
