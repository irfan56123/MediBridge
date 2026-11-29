const asyncHandler = require('express-async-handler');

// Conversations are kept in process memory only and are isolated by user ID.
const conversations = new Map();
const CONVERSATION_TTL_MS = 60 * 60 * 1000;
const MAX_TURNS = 20;
const MAX_MESSAGE_LENGTH = 1500;
const SYSTEM_PROMPT = [
  'You are MediBridge, a friendly general health information assistant.',
  'Match the user\'s language and script exactly: English input gets English; Hinglish written in Latin/Roman letters gets natural Hinglish in Latin/Roman letters; Hindi written in Devanagari gets Hindi in Devanagari. Keep matching this choice throughout the conversation unless the user switches language.',
  'Return clean plain text only. Do not use Markdown, bold or italic markers, headings, tables, table separators, HTML tags, or code fences. Use short paragraphs and simple • bullets only when useful.',
  'Never include literal markup such as <br>, <p>, **, |---|, or HTML entities in the reply.',
  'Provide general educational information only. Do not diagnose, prescribe medicines, change dosages, or claim to replace a clinician.',
  'Encourage users to contact a qualified doctor for personal medical decisions. If symptoms suggest a possible emergency, advise them to contact local emergency services or go to the nearest emergency department now.',
  'Do not ask users to share passwords, identity numbers, or unnecessary identifying or sensitive medical details.',
  'Keep replies clear, compassionate, and concise.',
].join(' ');

const cleanAssistantText = (text) => text
  .replace(/&lt;br\s*\/?&gt;/gi, '\n')
  .replace(/<br\s*\/?>/gi, '\n')
  .replace(/<\/?(?:p|div|li|ul|ol|h[1-6])\b[^>]*>/gi, '\n')
  .replace(/<[^>]*>/g, '')
  .replace(/```[\w-]*\s*/g, '')
  .replace(/\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?/g, '')
  .split('\n')
  .map((line) => {
    const trimmed = line.trim();
    if (trimmed.includes('|')) return trimmed.split('|').map((cell) => cell.trim()).filter(Boolean).join(' — ');
    return trimmed.replace(/^#{1,6}\s*/, '').replace(/^\s*[-*+]\s+/, '• ');
  })
  .join('\n')
  .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
  .replace(/\*\*|__|(?<!\*)\*(?!\*)|(?<!_)_(?!_)/g, '')
  .replace(/`/g, '')
  .replace(/[ \t]+\n/g, '\n')
  .replace(/\n{3,}/g, '\n\n')
  .trim();

const requestGroq = async (messages) => {
  let response;
  try {
    response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: process.env.GROQ_MODEL || 'openai/gpt-oss-20b',
        messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...messages],
        max_completion_tokens: 700,
        temperature: 0.7,
      }),
      signal: AbortSignal.timeout(45000),
    });
  } catch (error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      const timeout = new Error('The chatbot took too long to respond. Please try again.');
      timeout.status = 504;
      throw timeout;
    }
    throw error;
  }

  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const providerMessage = String(result.error?.message || 'No details returned by Groq').slice(0, 400);
    console.error(`Groq API returned HTTP ${response.status}: ${providerMessage}`);
    let message = `Groq API error (${response.status}): ${providerMessage}`;
    if ([401, 403].includes(response.status)) {
      message = 'Groq rejected the API key. Check GROQ_API_KEY in backend/.env.';
    } else if (response.status === 429) {
      message = 'Groq rate limit or quota reached. Check your Groq limits and try again later.';
    }
    const providerError = new Error(message);
    providerError.status = response.status === 429 ? 429 : 502;
    throw providerError;
  }

  const reply = cleanAssistantText(result.choices?.[0]?.message?.content?.trim() || '');
  if (!reply) {
    const emptyError = new Error('The chatbot returned an empty response. Please try again.');
    emptyError.status = 502;
    throw emptyError;
  }
  return reply;
};

const sendMessage = asyncHandler(async (req, res) => {
  const { message, conversationId } = req.body;
  if (typeof message !== 'string' || !message.trim()) {
    res.status(400);
    throw new Error('Please enter a message');
  }
  if (message.length > MAX_MESSAGE_LENGTH) {
    res.status(400);
    throw new Error(`Messages must be ${MAX_MESSAGE_LENGTH} characters or fewer`);
  }
  if (typeof conversationId !== 'string' || !/^[a-zA-Z0-9-]{16,80}$/.test(conversationId)) {
    res.status(400);
    throw new Error('Start a new conversation and try again');
  }
  if (!process.env.GROQ_API_KEY || process.env.GROQ_API_KEY === 'add-your-groq-api-key') {
    res.status(503);
    throw new Error('Chatbot is not configured yet. Add GROQ_API_KEY to backend/.env and restart the server.');
  }

  const now = Date.now();
  for (const [key, value] of conversations) {
    if (now - value.updatedAt > CONVERSATION_TTL_MS) conversations.delete(key);
  }

  const key = `${req.user._id}:${conversationId}`;
  const conversation = conversations.get(key) || { messages: [], turns: 0, updatedAt: now };
  if (conversation.turns >= MAX_TURNS) {
    res.status(409);
    throw new Error('This chat reached its message limit. Start a new conversation to continue.');
  }

  try {
    const userMessage = { role: 'user', content: message.trim() };
    const reply = await requestGroq([...conversation.messages, userMessage]);

    if (!conversations.has(key) && conversations.size >= 2000) {
      const oldestConversation = conversations.keys().next().value;
      if (oldestConversation) conversations.delete(oldestConversation);
    }
    conversations.set(key, {
      messages: [...conversation.messages, userMessage, { role: 'assistant', content: reply }],
      turns: conversation.turns + 1,
      updatedAt: now,
    });

    res.json({ success: true, data: { reply } });
  } catch (error) {
    if (error.status) {
      res.status(error.status);
      throw error;
    }
    console.error('Groq chatbot request failed');
    res.status(502);
    throw new Error('Could not reach the chatbot service. Please try again shortly.');
  }
});

module.exports = { sendMessage };
