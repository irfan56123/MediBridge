const express = require('express');
const rateLimit = require('express-rate-limit');
const { protect } = require('../middleware/authMiddleware');
const { sendMessage } = require('../controllers/chatController');

const router = express.Router();
const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many chat messages. Please wait a minute and try again.' },
});

router.post('/', protect, chatLimiter, sendMessage);

module.exports = router;
