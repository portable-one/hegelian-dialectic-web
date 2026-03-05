import express from 'express';
import Anthropic from '@anthropic-ai/sdk';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const SKILL_MD = readFileSync(join(__dirname, 'SKILL.md'), 'utf-8');

const SYSTEM_PROMPT = `You are the orchestrator of the Electric Monks — a Hegelian dialectic engine. Your full instructions are in the skill document below.

${SKILL_MD}

You are running as a web service. The user will submit questions or topics through a chat interface. Conduct the full dialectic process: interview, monk prompt generation, analysis, synthesis, and recursion. Use markdown formatting in your responses since they will be rendered. Be thorough but keep each response focused — the user can reply to continue the conversation.

IMPORTANT: You cannot actually spawn subagent processes in this environment. Instead, simulate the Electric Monks yourself: for each monk, produce their full committed essay in sequence, clearly labeled "⚡ Monk A: [Position]" and "⚡ Monk B: [Position]". Then proceed with the structural analysis and synthesis as the orchestrator. This achieves the same cognitive effect for the user.`;

app.use(express.json());
app.use(express.static(join(__dirname, 'public')));

// Store conversations in memory (keyed by session ID)
const sessions = new Map();

app.post('/chat', async (req, res) => {
  const { message, sessionId } = req.body;
  if (!message || !sessionId) {
    return res.status(400).json({ error: 'message and sessionId required' });
  }

  // Get or create conversation history
  if (!sessions.has(sessionId)) {
    sessions.set(sessionId, []);
  }
  const history = sessions.get(sessionId);
  history.push({ role: 'user', content: message });

  // Set up SSE
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('Access-Control-Allow-Origin', '*');

  let assistantMessage = '';

  try {
    const stream = await client.messages.stream({
      model: 'claude-opus-4-6',
      max_tokens: 16000,
      system: SYSTEM_PROMPT,
      messages: history,
    });

    for await (const chunk of stream) {
      if (chunk.type === 'content_block_delta' && chunk.delta.type === 'text_delta') {
        assistantMessage += chunk.delta.text;
        res.write(`data: ${JSON.stringify({ text: chunk.delta.text })}\n\n`);
      }
    }

    // Save assistant response to history
    history.push({ role: 'assistant', content: assistantMessage });

    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  } catch (err) {
    console.error('Claude API error:', err);
    res.write(`data: ${JSON.stringify({ error: err.message })}\n\n`);
  }

  res.end();
});

app.delete('/session/:sessionId', (req, res) => {
  sessions.delete(req.params.sessionId);
  res.json({ ok: true });
});

// Clean up old sessions every hour (keep last 100)
setInterval(() => {
  if (sessions.size > 100) {
    const keys = [...sessions.keys()];
    keys.slice(0, keys.length - 100).forEach(k => sessions.delete(k));
  }
}, 3600000);

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Electric Monks server running on port ${PORT}`);
});
