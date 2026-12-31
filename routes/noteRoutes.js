const express = require("express");
const router = express.Router();
const Note = require("../models/note");
const SharedNote = require("../models/sharedNotes");
const User = require("../models/user");
const limits = require("../middleware/rateLimit");
const v = require("../middleware/validate");
const { requireAuth, sameUser } = require("../middleware/session");
const { successResponse, errorResponse } = require("../utils/apiResponse");

const TITLE_MAX = 300;
const CONTENT_MAX = 50000;

// The identity always comes from the session. User ids still present in URLs must match it.
router.use(requireAuth);
router.param("userId", sameUser);
router.param("ownerId", sameUser);
for (const name of ["noteId", "shareId"]) {
  router.param(name, (req, res, next, value) =>
    v.isObjectId(value) ? next() : errorResponse(res, "Not found", 404)
  );
}

// Logs the reason without request data and answers without internal details.
const handle = (label, fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    console.error(`${label}:`, err.message);
    errorResponse(res, label, 500);
  }
};

// Note text is stored exactly as typed; only type, emptiness and length are checked.
function noteFields({ title, content }) {
  return v.text(title, TITLE_MAX) && v.text(content, CONTENT_MAX) ? { title, content } : null;
}

const populateShare = (query) =>
  query.populate("noteId").populate("sharedBy", "name").populate("sharedTo", "name");

// Records whose note or user no longer exists are skipped.
const isComplete = (item) => item.noteId && item.sharedBy && item.sharedTo;

function formatShare(item, userId) {
  // No email or mobile: sharing with an address must not reveal the person's other details.
  const person = (user) => ({ id: user._id, name: user.name });
  const note = item.noteId;
  return {
    shareId: item._id,
    noteId: note._id,
    title: note.title,
    content: note.content,
    contentPreview: note.content.substring(0, 100),
    isFavorite: note.isFavorite,
    noteCreatedAt: note.date,
    sharedAt: item.createdAt,
    permission: item.permission,
    sharedType: item.sharedBy._id.toString() === userId ? "shared_by_me" : "shared_to_me",
    sharedBy: person(item.sharedBy),
    sharedTo: person(item.sharedTo),
  };
}

router.post("/", handle("Failed to save note", async (req, res) => {
  const fields = noteFields(req.body);
  if (!fields) return errorResponse(res, "Title and content are required.", 400);

  const note = await Note.create({ userId: req.userId, ...fields, date: new Date() });
  return successResponse(res, "Note saved successfully", note, 201);
}));

router.get("/user/:userId", handle("Failed to fetch user notes", async (req, res) => {
  const notes = await Note.find({ userId: req.userId }).sort({ date: -1 });
  if (!notes.length) return errorResponse(res, "No notes found for this user.", 404);
  return successResponse(res, "Notes fetched successfully.", notes);
}));

router.get("/user/shared-notes/:userId", handle("Failed to fetch shared notes", async (req, res) => {
  const items = await populateShare(
    SharedNote.find({ $or: [{ sharedBy: req.userId }, { sharedTo: req.userId }] })
  ).sort({ createdAt: -1 });

  return successResponse(res, "Shared notes fetched successfully",
    items.filter(isComplete).map((item) => formatShare(item, req.userId)));
}));

// The owner may edit, and so may a user the note was shared with using "edit" permission.
router.put("/:userId/:noteId", handle("Failed to update note", async (req, res) => {
  const fields = noteFields(req.body);
  if (!fields) return errorResponse(res, "Title and content are required.", 400);

  const { noteId } = req.params;
  const canEditShared = await SharedNote.exists({ noteId, sharedTo: req.userId, permission: "edit" });
  const filter = canEditShared ? { _id: noteId } : { _id: noteId, userId: req.userId };
  const note = await Note.findOneAndUpdate(filter, { ...fields, date: new Date() }, { returnDocument: "after" });

  if (!note) return errorResponse(res, "Note not found or you don't have permission to edit it.", 404);
  return successResponse(res, "Note updated successfully", note);
}));

router.delete("/:userId/:noteId", handle("Failed to delete note", async (req, res) => {
  const note = await Note.findOneAndDelete({ _id: req.params.noteId, userId: req.userId });
  if (!note) return errorResponse(res, "Note not found or you don't have permission to delete it", 404);

  await SharedNote.deleteMany({ noteId: note._id });
  return successResponse(res, "Note deleted successfully", note);
}));

router.patch("/:userId/:noteId/favorite", handle("Failed to update favorite status", async (req, res) => {
  const note = await Note.findOne({ _id: req.params.noteId, userId: req.userId });
  if (!note) return errorResponse(res, "Note not found or you don't have permission to modify it.", 404);

  note.isFavorite = !note.isFavorite;
  await note.save();
  return successResponse(res, `Note ${note.isFavorite ? "marked as favorite" : "removed from favorites"}`, note);
}));

router.get("/:userId/favorites", handle("Failed to fetch favorite notes", async (req, res) => {
  const notes = await Note.find({ userId: req.userId, isFavorite: true }).sort({ date: -1 });
  if (!notes.length) return errorResponse(res, "No favorite notes found for this user.", 404);
  return successResponse(res, "Favorite notes fetched successfully.", notes);
}));

router.post("/share-note", limits.share, handle("Failed to share note", async (req, res) => {
  const { noteId } = req.body;
  const identifier = v.text(req.body.identifier, 254);
  const permission = req.body.permission ?? "read";

  if (!v.isObjectId(noteId) || !identifier) return errorResponse(res, "noteId and identifier are required", 400);
  if (!["read", "edit"].includes(permission)) return errorResponse(res, "Permission must be read or edit", 400);

  const note = await Note.findById(noteId);
  if (!note) return errorResponse(res, "Note not found", 404);
  if (note.userId.toString() !== req.userId) return errorResponse(res, "You are not the owner of this note", 403);

  let query = null;
  if (identifier.includes("@")) query = { email: identifier };
  else if (v.mobile(identifier)) query = { mobile: Number(identifier) };

  const target = query && (await User.findOne(query));
  if (!target) return errorResponse(res, "User not found with this email/mobile", 404);
  if (target._id.toString() === req.userId) return errorResponse(res, "You cannot share note with yourself", 400);

  let share = await SharedNote.findOne({ noteId, sharedTo: target._id });
  if (share && share.permission === permission) return errorResponse(res, "Note already shared with this user", 400);
  if (share) share.permission = permission;
  else share = new SharedNote({ noteId, sharedBy: req.userId, sharedTo: target._id, permission });
  await share.save();

  const saved = await populateShare(SharedNote.findById(share._id));
  return successResponse(res, "Note shared successfully", formatShare(saved, req.userId));
}));

router.delete("/revoke-share/:shareId/:ownerId", handle("Failed to revoke access", async (req, res) => {
  const share = await SharedNote.findById(req.params.shareId);
  if (!share) return errorResponse(res, "Shared record not found", 404);
  if (share.sharedBy.toString() !== req.userId) return errorResponse(res, "Only owner can revoke access", 403);

  await share.deleteOne();
  return successResponse(res, "Access revoked successfully");
}));

module.exports = router;
