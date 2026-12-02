import { useEffect, useMemo, useState } from 'react';
import { Hash, Plus, LogOut, MessageCircle, Users, Server, Send, Menu, X, Pencil, Trash2, Check } from 'lucide-react';
import { supabase } from './lib/supabase';
import { api } from './lib/api';

function AuthScreen() {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function submit(e) {
    e.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      if (mode === 'signup') {
        const { data, error: err } = await supabase.auth.signUp({
          email, password, options: { data: { display_name: name.trim() } }
        });
        if (err) throw err;
        if (!data.session) setNotice('Account created. Check your email if confirmation is enabled, then sign in.');
      } else {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) throw err;
      }
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return <main className="auth-wrap">
    <div className="auth-card">
      <div className="brand-mark">G</div>
      <p className="eyebrow">YOUR COMMUNITY, YOUR SPACE</p>
      <h1>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h1>
      <p className="muted">Connect with people who share your interests.</p>
      <form onSubmit={submit} className="form-stack">
        {mode === 'signup' && <label>Display name<input value={name} onChange={e=>setName(e.target.value)} required minLength="2" placeholder="Your name" /></label>}
        <label>Email address<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="you@example.com" /></label>
        <label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required minLength="6" placeholder="At least 6 characters" /></label>
        {error && <p className="alert error">{error}</p>}
        {notice && <p className="alert success">{notice}</p>}
        <button className="primary full" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
      </form>
      <p className="switch-auth">{mode === 'login' ? "New to GuildMe?" : 'Already have an account?'} <button className="text-button" onClick={()=>{setMode(mode==='login'?'signup':'login');setError('');setNotice('')}}>{mode==='login'?'Create an account':'Sign in'}</button></p>
    </div>
  </main>;
}

export default function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [servers, setServers] = useState([]);
  const [server, setServer] = useState(null);
  const [channels, setChannels] = useState([]);
  const [channel, setChannel] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [serverName, setServerName] = useState('');
  const [channelName, setChannelName] = useState('');
  const [joinId, setJoinId] = useState('');
  const [editingMessage, setEditingMessage] = useState(null);
  const [editDraft, setEditDraft] = useState('');
  const [copiedServerId, setCopiedServerId] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!supabase) { setLoading(false); return; }
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setLoading(false); });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => subscription.unsubscribe();
  }, []);

  async function loadServers() {
    try { const data = await api('/api/servers'); setServers(data.servers || []); }
    catch (e) { setError(e.message); }
  }
  useEffect(() => { if (session) loadServers(); }, [session]);

  async function selectServer(item) {
    setServer(item); setChannel(null); setChannels([]); setMessages([]); setError(''); setCopiedServerId(false); setEditingMessage(null);
    try {
      const data = await api(`/api/servers/${item.id}/channels`);
      setChannels(data.channels || []);
      if (data.channels?.length) selectChannel(data.channels[0]);
    } catch (e) { setError(e.message); }
    setMobileOpen(false);
  }
  async function selectChannel(item) {
    setChannel(item); setEditingMessage(null);
    try {
      const data = await api(`/api/channels/${item.id}/messages`);
      setMessages(data.messages || []);
    } catch (e) { setError(e.message); }
  }

  useEffect(() => {
    if (!channel?.id) return;
    const subscription = supabase.channel(`guildme-channel-${channel.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `channel_id=eq.${channel.id}` },
        payload => setMessages(current => current.some(message => message.id === payload.new.id) ? current : [...current, payload.new]))
      .subscribe();
    return () => { supabase.removeChannel(subscription); };
  }, [channel?.id]);

  async function createServer(e) {
    e.preventDefault(); if (!serverName.trim()) return;
    setBusy(true); setError('');
    try { const data = await api('/api/servers', { method:'POST', body:JSON.stringify({ name:serverName.trim() }) }); setServerName(''); await loadServers(); await selectServer(data.server); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function joinServer(e) {
    e.preventDefault(); if (!joinId.trim()) return;
    setBusy(true); setError('');
    try { await api(`/api/servers/${joinId.trim()}/join`, { method:'POST' }); setJoinId(''); await loadServers(); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function createChannel(e) {
    e.preventDefault(); if (!channelName.trim() || !server) return;
    setBusy(true); setError('');
    try { const data = await api(`/api/servers/${server.id}/channels`, { method:'POST', body:JSON.stringify({ name:channelName.trim() }) }); setChannelName(''); const next=[...channels,data.channel]; setChannels(next); selectChannel(data.channel); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function sendMessage(e) {
    e.preventDefault(); if (!draft.trim() || !channel) return;
    const content = draft.trim(); setDraft('');
    try { const data = await api(`/api/channels/${channel.id}/messages`, { method:'POST', body:JSON.stringify({ content }) }); setMessages(current => current.some(m=>m.id===data.message.id)?current:[...current,data.message]); }
    catch (e) { setError(e.message); setDraft(content); }
  }
  async function saveMessage(e) {
    e.preventDefault();
    if (!editingMessage || !editDraft.trim()) return;
    try {
      const data = await api(`/api/messages/${editingMessage}`, { method:'PATCH', body:JSON.stringify({ content:editDraft.trim() }) });
      setMessages(current => current.map(message => message.id === editingMessage ? data.message : message));
      setEditingMessage(null); setEditDraft('');
    } catch (e) { setError(e.message); }
  }
  async function deleteMessage(messageId) {
    if (!window.confirm('Delete this message?')) return;
    try {
      await api(`/api/messages/${messageId}`, { method:'DELETE' });
      setMessages(current => current.filter(message => message.id !== messageId));
      if (editingMessage === messageId) setEditingMessage(null);
    } catch (e) { setError(e.message); }
  }
  async function copyServerId() {
    if (!server) return;
    try {
      await navigator.clipboard.writeText(server.id);
      setCopiedServerId(true);
    } catch (e) { setError('Could not copy the server ID. Select and copy it from the server details.'); }
  }
  async function logout() { await supabase.auth.signOut(); setServers([]); setServer(null); setChannel(null); }

  const displayName = useMemo(() => session?.user?.user_metadata?.display_name || session?.user?.email?.split('@')[0] || 'Member', [session]);
  if (loading) return <div className="loading">Loading GuildMe…</div>;
  if (!supabase) return <main className="auth-wrap"><section className="auth-card">
    <div className="brand-mark">G</div><p className="eyebrow">SETUP REQUIRED</p>
    <h1>Connect your Supabase project</h1>
    <p className="muted">Create <code>frontend/.env</code> from <code>frontend/.env.example</code>, add your project's URL and anon key, then restart Vite.</p>
    <pre className="setup-code"><code>VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co{'\n'}VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_PUBLIC_KEY</code></pre>
    <p className="muted">Never put your Supabase service-role key in the frontend.</p>
  </section></main>;
  if (!session) return <AuthScreen />;

  return <div className="app-shell">
    <header className="mobile-header"><button className="icon-btn" onClick={()=>setMobileOpen(!mobileOpen)}>{mobileOpen?<X/>:<Menu/>}</button><b>GuildMe</b><span className="avatar">{displayName[0]?.toUpperCase()}</span></header>
    <aside className={`server-rail ${mobileOpen?'show':''}`}>
      <div className="rail-logo">G</div>
      {servers.map(s=><button key={s.id} title={s.name} className={`server-icon ${server?.id===s.id?'active':''}`} onClick={()=>selectServer(s)}>{s.name.slice(0,2).toUpperCase()}</button>)}
      <button className="server-icon add-server" title="Create server" onClick={()=>document.getElementById('server-name')?.focus()}><Plus/></button>
    </aside>
    <aside className={`channel-sidebar ${mobileOpen?'show':''}`}>
      <div className="sidebar-top"><div><strong>GuildMe</strong><small>Community workspace</small></div><button className="icon-btn" onClick={logout} title="Sign out"><LogOut size={18}/></button></div>
      <div className="sidebar-scroll">
        <p className="section-label"><Server size={13}/> YOUR SERVERS</p>
        <form className="inline-form" onSubmit={createServer}><input id="server-name" value={serverName} onChange={e=>setServerName(e.target.value)} placeholder="New server name" maxLength="40"/><button className="square-btn" disabled={busy}><Plus size={16}/></button></form>
        <form className="inline-form join-form" onSubmit={joinServer}><input value={joinId} onChange={e=>setJoinId(e.target.value)} placeholder="Join with server ID"/><button className="square-btn" disabled={busy}>Join</button></form>
        {servers.map(s=><button key={s.id} className={`server-row ${server?.id===s.id?'selected':''}`} onClick={()=>selectServer(s)}><span className="tiny-server">{s.name.slice(0,1).toUpperCase()}</span>{s.name}</button>)}
        {server && <>
          <div className="channel-heading"><p className="section-label">TEXT CHANNELS</p><span>{server.name}</span></div>
          {(server.role === 'owner' || server.role === 'admin') && <form className="inline-form" onSubmit={createChannel}><input value={channelName} onChange={e=>setChannelName(e.target.value)} placeholder="New channel name" maxLength="40"/><button className="square-btn" disabled={busy}><Plus size={16}/></button></form>}
          {channels.map(c=><button key={c.id} className={`channel-row ${channel?.id===c.id?'selected':''}`} onClick={()=>selectChannel(c)}><Hash size={16}/>{c.name}</button>)}
          {!channels.length && <p className="empty-small">{server.role === 'owner' || server.role === 'admin' ? 'Create your first channel.' : 'Ask a server admin to add a channel.'}</p>}
        </>}
      </div>
      <div className="profile-bar"><span className="avatar">{displayName[0]?.toUpperCase()}</span><div className="profile-info"><b>{displayName}</b><small>Online</small></div><button className="icon-btn" onClick={logout} title="Sign out"><LogOut size={17}/></button></div>
    </aside>
    <main className="chat-main">
      <div className="chat-topbar"><div>{channel?<><Hash size={19}/><b>{channel.name}</b><span className="muted">| {server?.name}</span></>:<><MessageCircle size={20}/><b>{server?.name || 'Welcome to GuildMe'}</b></>}</div><div className="top-actions">{server && <><code className="server-id">{server.id}</code><button className="copy-invite" onClick={copyServerId}>{copiedServerId?'Copied':'Copy ID'}</button></>}<div className="top-user"><Users size={17}/><span>{displayName}</span></div></div></div>
      {error && <div className="alert error top-alert">{error}<button onClick={()=>setError('')}>Dismiss</button></div>}
      {!server ? <section className="welcome-panel"><div className="welcome-icon"><MessageCircle size={34}/></div><p className="eyebrow">WELCOME TO GUILDME</p><h1>Your people. Your conversations.</h1><p className="muted">Create a server to start a community, or join one using its server ID.</p><div className="welcome-tip"><b>Getting started</b><span>1. Create a server in the left panel.</span><span>2. Add a text channel.</span><span>3. Share the server ID with a friend so they can join.</span></div></section>
      : !channel ? <section className="welcome-panel"><h2>{server.name}</h2><p className="muted">Create a text channel to start chatting.</p></section>
      : <><section className="message-list">
        {messages.length===0 ? <div className="empty-chat"><div className="welcome-icon"><Hash/></div><h2>Welcome to #{channel.name}</h2><p className="muted">This is the beginning of the conversation.</p></div> : messages.map(m=><article className="message" key={m.id}><div className="message-avatar">{(m.profiles?.display_name || 'M')[0].toUpperCase()}</div><div className="message-body"><div className="message-meta"><b>{m.profiles?.display_name || 'GuildMe member'}</b><time>{new Date(m.created_at).toLocaleString()}</time>{m.user_id===session.user.id && editingMessage!==m.id && <div className="message-actions"><button title="Edit message" onClick={()=>{setEditingMessage(m.id);setEditDraft(m.content)}}><Pencil size={14}/></button><button title="Delete message" onClick={()=>deleteMessage(m.id)}><Trash2 size={14}/></button></div>}</div>{editingMessage===m.id?<form className="edit-message" onSubmit={saveMessage}><input value={editDraft} onChange={e=>setEditDraft(e.target.value)} maxLength="2000" autoFocus/><button type="submit" title="Save edit" disabled={!editDraft.trim()}><Check size={16}/></button><button type="button" title="Cancel edit" onClick={()=>setEditingMessage(null)}><X size={16}/></button></form>:<p>{m.content}</p>}</div></article>)}
      </section><form className="composer" onSubmit={sendMessage}><Hash size={18}/><input value={draft} onChange={e=>setDraft(e.target.value)} placeholder={`Message #${channel.name}`} maxLength="2000"/><button className="send-btn" disabled={!draft.trim()}><Send size={18}/></button></form></>}
    </main>
  </div>;
}
