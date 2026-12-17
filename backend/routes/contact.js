const express = require('express');
const router = express.Router();
const Contact = require('../models/Contact');

router.post("/", async (req, res) => {
    try {
      const { name, email, message } = req.body;
  
      const newMessage = new Contact({ name, email, message });
  
      await newMessage.save();
  
      res.json({ success: true, message: "Message saved to database" });
    } catch (err) {
      console.error("DB Save Error:", err);
      res.status(500).json({ success: false, message: "Failed to save message" });
    }
  });
 

module.exports = router;
