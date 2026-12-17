const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const { Readable } = require("stream");
const cloudinary = require("cloudinary").v2;
const Entry = require("../models/Entry");
const authMiddleware = require("../middleware/authMiddleware");
const router = express.Router();

const uploadDirectory = path.join(__dirname, "..", "uploads");
fs.mkdirSync(uploadDirectory, { recursive: true });

const cloudinaryEnv = {
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
};
const cloudinaryValues = Object.values(cloudinaryEnv);
const cloudinaryConfigured = cloudinaryValues.every(Boolean);

if (cloudinaryValues.some(Boolean) && !cloudinaryConfigured) {
  throw new Error("Set all three Cloudinary environment variables to enable hosted uploads.");
}

if (process.env.NODE_ENV === "production" && !cloudinaryConfigured) {
  throw new Error("Cloudinary environment variables are required for persistent production photo uploads.");
}

if (cloudinaryConfigured) {
  cloudinary.config(cloudinaryEnv);
}

const diskStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDirectory);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  },
});

const upload = multer({
  storage: cloudinaryConfigured ? multer.memoryStorage() : diskStorage,
  limits: { fileSize: 10 * 1024 * 1024 },
});

function savePhoto(file) {
  if (!cloudinaryConfigured) return Promise.resolve(`uploads/${file.filename}`);

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: "horizon-hues" },
      (error, result) => {
        if (error) return reject(error);
        if (!result?.secure_url) {
          return reject(new Error("Cloudinary did not return a secure photo URL."));
        }
        resolve(result.secure_url);
      }
    );
    Readable.from(file.buffer).pipe(stream);
  });
}

// Create new entry
router.post("/", authMiddleware, upload.single("photo"), async (req, res) => {
  const { title, date, location, story, isPublic } = req.body;

  try {
    const photoPath = req.file ? await savePhoto(req.file) : null;
    const newEntry = new Entry({
      title,
      date,
      location,
      story,
      public: isPublic === "true",
      user: req.userId,
      photos: photoPath ? [photoPath] : [],
    });

    await newEntry.save();
    res.status(201).json(newEntry);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error creating entry" });
  }
});

// Get all entries for the authenticated user
router.get("/", authMiddleware, async (req, res) => {
  try {
    const entries = await Entry.find({ user: req.userId });
    res.json(entries);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error fetching entries" });
  }
});

// DELETE an entry by ID
router.delete("/:id", authMiddleware, async (req, res) => {
  try {
    const entry = await Entry.findOneAndDelete({
      _id: req.params.id,
      user: req.userId,
    });
    if (!entry)
      return res
        .status(404)
        .json({ message: "Entry not found or unauthorized" });
    res.json({ message: "Entry deleted successfully" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error deleting entry" });
  }
});

// UPDATE an entry by ID
router.put("/:id", authMiddleware, async (req, res) => {
  const { title, date, location, story, photos, public } = req.body;
  try {
    const entry = await Entry.findOneAndUpdate(
      { _id: req.params.id, user: req.userId },
      { title, date, location, story, photos, public },
      { new: true }
    );
    if (!entry)
      return res
        .status(404)
        .json({ message: "Entry not found or unauthorized" });
    res.json(entry);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error updating entry" });
  }
});

//to Serve Location Data
router.get("/locations", authMiddleware, async (req, res) => {
  try {
    const entries = await Entry.find({ user: req.userId }, "location title");
    res.json(entries);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error fetching locations" });
  }
});

// Search Public Posts
router.get("/search", async (req, res) => {
  try {
    const { location, keyword } = req.query;

    const filter = { public: true };

    if (location) {
      filter.location = { $regex: location, $options: "i" };
    }

    if (keyword) {
      const escapedKeyword = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const keywordPattern = { $regex: escapedKeyword, $options: "i" };
      filter.$or = [{ title: keywordPattern }, { story: keywordPattern }];
    }

    const results = await Entry.find(filter).populate("user", "name");

    res.json(results);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Search failed" });
  }
});

// Like an entry
router.post("/:id/like", authMiddleware, async (req, res) => {
  try {
    const entry = await Entry.findById(req.params.id);
    if (!entry) return res.status(404).json({ message: "Entry not found" });

    const userId = req.userId;

    const hasLiked = entry.likedBy.some(
      (id) => id.toString() === userId.toString()
    );

    if (hasLiked) {
      // Unlike
      entry.likedBy = entry.likedBy.filter(
        (id) => id.toString() !== userId.toString()
      );
    } else {
      // Like
      entry.likedBy.push(userId);
    }

    entry.likes = entry.likedBy.length;

    await entry.save();

    res.json({ likes: entry.likes, liked: !hasLiked });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to like post" });
  }
});

module.exports = router;
