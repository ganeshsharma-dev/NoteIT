const express = require("express");
const router = express.Router();
const Credential = require("../models/credential");
const { encrypt } = require("../services/encryptionService");
const { successResponse, errorResponse } = require("../utils/apiResponse");

// Save or Update a Credential
router.post("/", async (req, res) => {
  try {
    const { userId, type, name, secretData, metadata } = req.body;

    if (!userId || !type || !name || !secretData) {
      return errorResponse(res, "userId, type, name, and secretData are required", 400);
    }

    const validTypes = ["gemini", "github", "telegram", "aws", "repository"];
    if (!validTypes.includes(type)) {
      return errorResponse(res, `Invalid type. Must be one of: ${validTypes.join(", ")}`, 400);
    }

    // Encrypt the secret data
    const { encryptedData, iv, tag } = encrypt(secretData);

    const credential = new Credential({
      userId,
      type,
      name,
      encryptedData,
      iv,
      tag,
      metadata: metadata || {}
    });

    await credential.save();

    return successResponse(res, "Credential securely stored in vault", {
      id: credential._id,
      name: credential.name,
      type: credential.type,
      metadata: credential.metadata
    }, 201);

  } catch (err) {
    console.error("Error saving credential:", err);
    return errorResponse(res, err.message || "Failed to save credential", 500);
  }
});

// List Credentials for a User (without exposing plain secret ciphertext)
router.get("/user/:userId", async (req, res) => {
  try {
    const { userId } = req.params;
    const credentials = await Credential.find({ userId }).select("-encryptedData -iv -tag");

    return successResponse(res, "Credentials retrieved successfully", credentials);
  } catch (err) {
    console.error("Error fetching credentials:", err);
    return errorResponse(res, "Failed to fetch credentials", 500);
  }
});

// Delete a Credential
router.delete("/:userId/:credId", async (req, res) => {
  try {
    const { userId, credId } = req.params;
    const deleted = await Credential.findOneAndDelete({ _id: credId, userId });

    if (!deleted) {
      return errorResponse(res, "Credential not found", 404);
    }

    return successResponse(res, "Credential deleted successfully");
  } catch (err) {
    console.error("Error deleting credential:", err);
    return errorResponse(res, "Failed to delete credential", 500);
  }
});

module.exports = router;
