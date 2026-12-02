import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { createClient } from '@supabase/supabase-js';

const { PORT = 4000, FRONTEND_URL, SUPABASE_URL, SUPABASE_ANON_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_ANON_KEY in backend/.env');
  process.exit(1);
}

const app = express();
app.use(cors({ origin: FRONTEND_URL || 'http://localhost:5173' }));
app.use(express.json({ limit: '1mb' }));

function clientFor(token) {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

async function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return res.status(401).json({ error: 'Missing access token' });
  const supabase = clientFor(token);
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return res.status(401).json({ error: 'Invalid or expired session' });
  req.user = data.user;
  req.supabase = supabase;
  next();
}

app.get('/api/health', (_req, res) => res.json({ status: 'ok', app: 'GuildMe API' }));
app.use('/api', authenticate);

app.get('/api/servers', async (req, res) => {
  const { data, error } = await req.supabase.from('server_members')
    .select('role,server:servers(id,name,description,created_at)').order('joined_at', { ascending: true });
  if (error) return res.status(400).json({ error: error.message });
  res.json({ servers: (data || []).filter(row => row.server).map(row => ({ ...row.server, role: row.role })) });
});

app.post('/api/servers', async (req, res) => {
  const name = String(req.body.name || '').trim();
  if (name.length < 2 || name.length > 40) return res.status(400).json({ error: 'Server name must be 2–40 characters' });
  const { data, error } = await req.supabase.rpc('create_server', { server_name: name });
  if (error) return res.status(400).json({ error: error.message });
  res.status(201).json({ server: { ...data, role: 'owner' } });
});

app.post('/api/servers/:serverId/join', async (req, res) => {
  const { error } = await req.supabase.rpc('join_server', { target_server: req.params.serverId });
  if (error) {
    const notFound = error.message.includes('Server not found');
    return res.status(notFound ? 404 : 400).json({ error: error.message });
  }
  res.json({ joined: true });
});

app.get('/api/servers/:serverId/channels', async (req, res) => {
  const { data, error } = await req.supabase.from('channels').select('*').eq('server_id', req.params.serverId).order('created_at');
  if (error) return res.status(400).json({ error: error.message });
  res.json({ channels: data || [] });
});

app.post('/api/servers/:serverId/channels', async (req, res) => {
  const name = String(req.body.name || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-');
  if (name.length < 2 || name.length > 40) return res.status(400).json({ error: 'Channel name must be 2–40 valid characters' });
  const { data, error } = await req.supabase.from('channels').insert({ server_id: req.params.serverId, name, type: 'text' }).select().single();
  if (error) return res.status(400).json({ error: error.message });
  res.status(201).json({ channel: data });
});

app.patch('/api/messages/:messageId', async (req, res) => {
  const content = String(req.body.content || '').trim();
  if (!content || content.length > 2000) return res.status(400).json({ error: 'Message must be between 1 and 2000 characters' });
  const { data, error } = await req.supabase.from('messages').update({ content })
    .eq('id', req.params.messageId).eq('user_id', req.user.id)
    .select('id,channel_id,user_id,content,created_at,profiles(display_name,avatar_url)').maybeSingle();
  if (error) return res.status(400).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Message not found or you do not have permission to edit it' });
  res.json({ message: data });
});

app.delete('/api/messages/:messageId', async (req, res) => {
  const { data, error } = await req.supabase.from('messages').delete()
    .eq('id', req.params.messageId).eq('user_id', req.user.id)
    .select('id').maybeSingle();
  if (error) return res.status(400).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Message not found or you do not have permission to delete it' });
  res.json({ deleted: true });
});

app.get('/api/channels/:channelId/messages', async (req, res) => {
  const { data, error } = await req.supabase.from('messages')
    .select('id,channel_id,user_id,content,created_at,profiles(display_name,avatar_url)')
    .eq('channel_id', req.params.channelId).order('created_at', { ascending: false }).limit(100);
  if (error) return res.status(400).json({ error: error.message });
  res.json({ messages: (data || []).reverse() });
});

app.post('/api/channels/:channelId/messages', async (req, res) => {
  const content = String(req.body.content || '').trim();
  if (!content || content.length > 2000) return res.status(400).json({ error: 'Message must be between 1 and 2000 characters' });
  const { data, error } = await req.supabase.from('messages')
    .insert({ channel_id: req.params.channelId, user_id: req.user.id, content })
    .select('id,channel_id,user_id,content,created_at,profiles(display_name,avatar_url)').single();
  if (error) return res.status(400).json({ error: error.message });
  res.status(201).json({ message: data });
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Unexpected server error' });
});

app.listen(PORT, () => console.log(`GuildMe API running at http://localhost:${PORT}`));
