(() => {
  'use strict';
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const STORE = { settings: 'haseeb.settings.v1', profile: 'haseeb.profile.v1', chats: 'haseeb.chats.v1', theme: 'haseeb.theme.v1' };
  const defaults = { provider: 'openrouter', endpoint: 'https://openrouter.ai/api/v1/chat/completions', model: 'openai/gpt-4o-mini', responseLanguage: 'auto' };
  let settings = read(STORE.settings, defaults);
  let profile = read(STORE.profile, { name: 'Haseeb', about: '' });
  let conversations = read(STORE.chats, []);
  let activeConversationId = null;
  let busy = false;
  let toastTimer;
  let recognition = null;
  let voiceIntent = false;
  let deferredInstall = null;

  function read(key, fallback) {
    try { const value = localStorage.getItem(key); return value ? { ...fallback, ...JSON.parse(value) } : fallback; }
    catch { return fallback; }
  }
  function save(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { showToast('Could not save. Device storage may be full.'); } }
  function escapeHTML(value = '') { return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function showToast(message) {
    const toast = $('#toast'); toast.textContent = message; toast.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('show'), 2800);
  }
  function currentKey() {
    try { return $('#remember-key')?.checked ? localStorage.getItem('haseeb.apiKey') || '' : sessionStorage.getItem('haseeb.apiKey') || ''; }
    catch { return ''; }
  }
  function setKey(value, remember) {
    try {
      if (remember && value) { localStorage.setItem('haseeb.apiKey', value); sessionStorage.removeItem('haseeb.apiKey'); }
      else { localStorage.removeItem('haseeb.apiKey'); if (value) sessionStorage.setItem('haseeb.apiKey', value); else sessionStorage.removeItem('haseeb.apiKey'); }
    } catch { showToast('Browser storage is unavailable.'); }
  }
  function hasConnection() { return !!(currentKey() && settings.endpoint && settings.model); }
  function updateConnection() {
    const ready = hasConnection();
    $('.connection-pill').classList.toggle('connected', ready);
    $('#connection-label').textContent = ready ? `${settings.provider === 'custom' ? 'Custom' : settings.provider === 'openai' ? 'OpenAI' : 'OpenRouter'} connected` : 'AI not connected';
    $('#chat-online').classList.toggle('connected', ready);
    $('#chat-status').textContent = ready ? `Ready · ${settings.model}` : 'Connect a provider in Settings for live AI answers';
    $('#hero-status').textContent = ready ? 'AI connection ready · Ask away' : 'Connect an AI provider to get started';
    $('.hero-foot').classList.toggle('ready', ready);
  }
  function displayName() { return (profile.name || 'Haseeb').trim() || 'Haseeb'; }
  function updateProfileUI() {
    const name = displayName();
    $('#side-name').textContent = name; $('#side-avatar').textContent = name[0].toUpperCase();
    $('#top-avatar').textContent = name[0].toUpperCase(); $('#profile-avatar').textContent = name[0].toUpperCase();
    $('#profile-preview-name').textContent = name;
    $('#display-name').value = profile.name || '';
    $('#profile-about').value = profile.about || '';
  }
  const titles = { home: 'Command center', gaming: 'Gaming AI', voice: 'Voice studio', history: 'Conversation history', profile: 'Profile', settings: 'Settings' };
  function navigate(page) {
    if (!titles[page]) return;
    $$('.page').forEach(el => el.classList.toggle('active', el.id === `page-${page}`));
    $$('.nav-item').forEach(el => el.classList.toggle('active', el.dataset.page === page));
    $('#page-crumb').textContent = titles[page]; $('#sidebar').classList.remove('open');
    if (page === 'history') renderHistory();
    if (page === 'settings') fillSettings();
    if (page === 'profile') updateProfileUI();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function getActiveConversation() { return conversations.find(chat => chat.id === activeConversationId); }
  function makeConversation() {
    const chat = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, title: 'New conversation', updated: Date.now(), messages: [] };
    conversations.unshift(chat); activeConversationId = chat.id; save(STORE.chats, conversations); renderMessages(); return chat;
  }
  function ensureConversation() { return getActiveConversation() || makeConversation(); }
  function messageElement(message) {
    const row = document.createElement('div'); row.className = `chat-message ${message.role === 'user' ? 'user' : 'assistant'}`;
    const avatar = document.createElement('span'); avatar.className = 'message-avatar'; avatar.textContent = message.role === 'user' ? displayName()[0].toUpperCase() : '✦';
    const body = document.createElement('div');
    const bubble = document.createElement('div'); bubble.className = 'message-bubble'; bubble.textContent = message.content;
    const time = document.createElement('div'); time.className = 'message-time'; time.textContent = new Date(message.time || Date.now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    body.append(bubble, time); row.append(avatar, body); return row;
  }
  function renderMessages() {
    const container = $('#chat-messages'); container.replaceChildren();
    const chat = getActiveConversation();
    if (!chat || !chat.messages.length) {
      const empty = document.createElement('div'); empty.className = 'empty-chat';
      empty.innerHTML = '<span class="empty-spark">✦</span><b>Your next great answer starts with a question.</b><span>Ask about Free Fire, your studies, or anything on your mind.</span>';
      container.append(empty); return;
    }
    chat.messages.forEach(message => container.append(messageElement(message)));
    container.scrollTop = container.scrollHeight;
  }
  function addMessage(role, content) {
    const chat = ensureConversation();
    chat.messages.push({ role, content, time: Date.now() }); chat.updated = Date.now();
    if (chat.messages.filter(m => m.role === 'user').length === 1) chat.title = content.trim().slice(0, 54) || 'New conversation';
    conversations = [chat, ...conversations.filter(item => item.id !== chat.id)];
    save(STORE.chats, conversations); renderMessages();
  }
  function showTyping() {
    const row = document.createElement('div'); row.className = 'chat-message assistant'; row.id = 'typing-indicator';
    row.innerHTML = '<span class="message-avatar">✦</span><div class="message-bubble"><span class="typing-dots"><i></i><i></i><i></i></span></div>';
    $('#chat-messages').append(row); $('#chat-messages').scrollTop = $('#chat-messages').scrollHeight;
  }
  function setBusy(value) { busy = value; $('#chat-input').disabled = value; $('.send-button').disabled = value; }
  function systemPrompt() {
    const language = settings.responseLanguage === 'auto' ? 'Match the language of the user, including Hindi and Urdu when used.' : `Reply in ${settings.responseLanguage}.`;
    return `You are Haseeb AI 4K, a helpful, friendly assistant for gaming (especially Free Fire), learning, writing, translation, and everyday tasks. Be practical, concise, and honest. For game settings, explain that device and personal preference matter; do not present unverified current game details as certain. Never encourage cheating, exploits, or unsafe device changes. For homework, teach step by step. ${language}${profile.about ? ` The user shared this optional context: ${profile.about.slice(0, 180)}.` : ''}`;
  }
  async function sendMessage(raw) {
    const content = raw.trim(); if (!content || busy) return;
    if (!hasConnection()) { showToast('Connect an AI provider in Settings to send messages.'); navigate('settings'); return; }
    $('#chat-input').value = ''; $('#chat-input').style.height = 'auto';
    addMessage('user', content); setBusy(true); showTyping();
    const chat = getActiveConversation();
    try {
      const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${currentKey()}` };
      if (settings.provider === 'openrouter') { headers['HTTP-Referer'] = location.origin; headers['X-Title'] = 'HASEEB AI 4K'; }
      const response = await fetch(settings.endpoint, { method: 'POST', headers, body: JSON.stringify({ model: settings.model, messages: [{ role: 'system', content: systemPrompt() }, ...chat.messages.slice(-22).map(({ role, content: text }) => ({ role, content: text }))], temperature: 0.7 }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload?.error?.message || payload?.message || `Provider returned HTTP ${response.status}`);
      const answer = payload?.choices?.[0]?.message?.content;
      if (typeof answer !== 'string' || !answer.trim()) throw new Error('The provider returned no text. Check the model and endpoint in Settings.');
      $('#typing-indicator')?.remove(); addMessage('assistant', answer.trim());
      if ($('#speak-replies')?.checked) speak(answer.trim());
    } catch (error) {
      $('#typing-indicator')?.remove();
      const message = error instanceof TypeError ? 'Could not reach the AI provider. Check your internet connection, endpoint and provider CORS support.' : error.message;
      showToast(message.length > 110 ? `${message.slice(0, 107)}…` : message);
      addMessage('assistant', `I couldn't reach your AI provider. ${message}\n\nOpen Settings to check your API key, endpoint and model. This is a connection error, not an AI-generated answer.`);
    } finally { setBusy(false); $('#chat-input').focus(); }
  }
  function fillSettings() {
    $('#provider-select').value = settings.provider || defaults.provider;
    $('#api-endpoint').value = settings.endpoint || '';
    $('#api-model').value = settings.model || '';
    $('#api-key').value = currentKey();
    $('#remember-key').checked = !!localStorage.getItem('haseeb.apiKey');
    $('#response-language').value = settings.responseLanguage || 'auto';
    $('#theme-select').value = localStorage.getItem(STORE.theme) || 'dark';
    $('#provider-note').textContent = hasConnection() ? `Key available for this ${localStorage.getItem('haseeb.apiKey') ? 'device' : 'tab'}. Test the connection by asking a question.` : 'Use a valid API key from your provider. Your key is sent only to the endpoint you choose.';
  }
  function providerDefaults(provider) {
    if (provider === 'openai') return { endpoint: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o-mini' };
    if (provider === 'openrouter') return { endpoint: 'https://openrouter.ai/api/v1/chat/completions', model: 'openai/gpt-4o-mini' };
    return { endpoint: '', model: '' };
  }
  function renderHistory() {
    const list = $('#history-list'); list.replaceChildren();
    $('#history-count').textContent = `${conversations.length} conversation${conversations.length === 1 ? '' : 's'}`;
    if (!conversations.length) { list.innerHTML = '<div class="history-empty">No conversations yet. Start a chat to see it here.</div>'; return; }
    conversations.forEach(chat => {
      const item = document.createElement('div'); item.className = 'history-item';
      const icon = document.createElement('span'); icon.className = 'history-item-icon'; icon.textContent = '◈';
      const main = document.createElement('div'); main.className = 'history-item-main';
      const title = document.createElement('b'); title.textContent = chat.title || 'Conversation';
      const meta = document.createElement('span'); meta.textContent = `${new Date(chat.updated).toLocaleDateString()} · ${chat.messages.length} messages`;
      const open = document.createElement('button'); open.textContent = 'Open →'; open.addEventListener('click', () => { activeConversationId = chat.id; renderMessages(); navigate('home'); $('#chat-panel').scrollIntoView({ behavior: 'smooth', block: 'center' }); });
      main.append(title, meta); item.append(icon, main, open); list.append(item);
    });
  }
  function applyTheme(value) {
    const mode = value === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : value;
    document.body.classList.toggle('light', mode === 'light');
    $('#theme-toggle').textContent = mode === 'light' ? '☾' : '☼';
    $('#theme-select').value = value;
  }
  function speak(text) {
    if (!('speechSynthesis' in window)) { showToast('Text-to-speech is not supported in this browser.'); return; }
    speechSynthesis.cancel(); const utterance = new SpeechSynthesisUtterance(text.slice(0, 1800));
    utterance.lang = $('#voice-language').value; utterance.rate = 1; speechSynthesis.speak(utterance);
  }
  function setupRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) { $('#voice-help').textContent = 'Speech recognition is not supported here. Try Chrome on Android, or type in the chat.'; $('#voice-button').disabled = true; $('#voice-state').textContent = 'BROWSER NOT SUPPORTED'; return; }
    recognition = new SpeechRecognition(); recognition.continuous = false; recognition.interimResults = true; recognition.maxAlternatives = 1;
    recognition.onstart = () => { $('#page-voice .voice-card-large').classList.add('listening'); $('#voice-state').textContent = 'LISTENING… TAP AGAIN TO STOP'; $('#voice-button').setAttribute('aria-label', 'Stop listening'); };
    recognition.onresult = event => {
      let final = ''; let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) (event.results[i].isFinal ? final += event.results[i][0].transcript : interim += event.results[i][0].transcript);
      $('#voice-last').querySelector('b').textContent = final || interim || 'Listening…';
      if (final && voiceIntent) { voiceIntent = false; $('#voice-state').textContent = 'SENDING TO AI…'; sendMessage(final); }
    };
    recognition.onerror = event => { voiceIntent = false; $('#voice-state').textContent = event.error === 'not-allowed' ? 'MICROPHONE PERMISSION DENIED' : 'VOICE INPUT ERROR'; $('#voice-help').textContent = event.error === 'not-allowed' ? 'Allow microphone access in browser settings, then try again.' : 'Could not recognize speech. Please try again or type your message.'; };
    recognition.onend = () => { $('#page-voice .voice-card-large').classList.remove('listening'); $('#voice-button').setAttribute('aria-label', 'Start voice conversation'); if ($('#voice-state').textContent.startsWith('LISTENING')) $('#voice-state').textContent = 'READY TO LISTEN'; };
  }

  document.addEventListener('click', event => {
    const pageButton = event.target.closest('[data-page]');
    if (pageButton) { navigate(pageButton.dataset.page); return; }
    const pageLink = event.target.closest('[data-page-link]');
    if (pageLink) { navigate(pageLink.dataset.pageLink); return; }
    const promptButton = event.target.closest('[data-prompt]');
    if (promptButton) { navigate('home'); $('#chat-input').value = promptButton.dataset.prompt; $('#chat-input').focus(); $('#chat-panel').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    const focusChat = event.target.closest('[data-focus-chat]');
    if (focusChat) { navigate('home'); setTimeout(() => { $('#chat-input').focus(); $('#chat-panel').scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 30); }
  });
  $('#menu-toggle').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
  document.addEventListener('click', event => { if (window.innerWidth <= 760 && $('#sidebar').classList.contains('open') && !event.target.closest('#sidebar') && !event.target.closest('#menu-toggle')) $('#sidebar').classList.remove('open'); });
  $('#theme-toggle').addEventListener('click', () => { const value = document.body.classList.contains('light') ? 'dark' : 'light'; localStorage.setItem(STORE.theme, value); applyTheme(value); });
  $('#theme-select').addEventListener('change', event => { localStorage.setItem(STORE.theme, event.target.value); applyTheme(event.target.value); });
  $('#chat-form').addEventListener('submit', event => { event.preventDefault(); sendMessage($('#chat-input').value); });
  $('#chat-input').addEventListener('keydown', event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); $('#chat-form').requestSubmit(); } });
  $('#chat-input').addEventListener('input', event => { const el = event.target; el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 120)}px`; });
  $('#new-chat').addEventListener('click', () => { activeConversationId = null; renderMessages(); $('#chat-input').focus(); });
  $('#provider-select').addEventListener('change', event => { const next = providerDefaults(event.target.value); $('#api-endpoint').value = next.endpoint; $('#api-model').value = next.model; });
  $('#key-toggle').addEventListener('click', () => { const input = $('#api-key'); input.type = input.type === 'password' ? 'text' : 'password'; $('#key-toggle').textContent = input.type === 'password' ? 'SHOW' : 'HIDE'; });
  $('#provider-form').addEventListener('submit', async event => {
    event.preventDefault();
    const endpoint = $('#api-endpoint').value.trim(), model = $('#api-model').value.trim(), key = $('#api-key').value.trim(), provider = $('#provider-select').value;
    try { const url = new URL(endpoint); if (!['https:', 'http:'].includes(url.protocol)) throw new Error(); } catch { showToast('Enter a valid HTTPS API endpoint.'); return; }
    if (!model || !key) { showToast('Enter both an API key and model ID.'); return; }
    settings = { ...settings, provider, endpoint, model, responseLanguage: $('#response-language').value };
    save(STORE.settings, settings); setKey(key, $('#remember-key').checked); updateConnection();
    const button = event.submitter; button.disabled = true; button.innerHTML = 'Testing connection…';
    try {
      const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` };
      if (provider === 'openrouter') { headers['HTTP-Referer'] = location.origin; headers['X-Title'] = 'HASEEB AI 4K'; }
      const response = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Reply with exactly: Connection ready.' }], max_tokens: 24, temperature: 0 }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error?.message || `HTTP ${response.status}`);
      if (!data?.choices?.[0]?.message?.content) throw new Error('The provider returned no reply. Check the model ID.');
      $('#provider-note').textContent = `Connection verified with ${model}. Your key is stored ${$('#remember-key').checked ? 'on this device' : 'in this browser tab only'}.`;
      showToast('AI provider connected and verified.'); updateConnection();
    } catch (error) {
      $('#provider-note').textContent = `Could not verify: ${error.message}. Check your key, model, endpoint, internet and provider CORS support.`;
      showToast('Could not verify connection. Check the provider details.');
    } finally { button.disabled = false; button.innerHTML = 'Save &amp; test connection <span>↗</span>'; }
  });
  $('#response-language').addEventListener('change', event => { settings.responseLanguage = event.target.value; save(STORE.settings, settings); });
  $('#profile-form').addEventListener('submit', event => { event.preventDefault(); profile = { name: $('#display-name').value.trim() || 'Haseeb', about: $('#profile-about').value.trim() }; save(STORE.profile, profile); updateProfileUI(); $('#profile-note').textContent = 'Profile saved locally on this device.'; showToast('Profile updated.'); });
  $('#clear-history').addEventListener('click', () => { if (!conversations.length) { showToast('There is no chat history to clear.'); return; } if (!confirm('Delete all saved conversations from this device?')) return; conversations = []; activeConversationId = null; save(STORE.chats, conversations); renderHistory(); renderMessages(); showToast('Conversation history cleared.'); });
  $('#clear-data').addEventListener('click', () => { if (!confirm('Remove chat history, profile, and saved preferences from this device? Your API key is also removed.')) return; Object.values(STORE).forEach(key => localStorage.removeItem(key)); localStorage.removeItem('haseeb.apiKey'); sessionStorage.removeItem('haseeb.apiKey'); profile = { name: 'Haseeb', about: '' }; settings = { ...defaults }; conversations = []; activeConversationId = null; fillSettings(); updateProfileUI(); updateConnection(); renderMessages(); renderHistory(); applyTheme('dark'); showToast('Local app data removed.'); });
  $('#voice-button').addEventListener('click', () => {
    if (!recognition) { showToast('Voice recognition is not supported in this browser.'); return; }
    if ($('#page-voice .voice-card-large').classList.contains('listening')) { voiceIntent = false; recognition.stop(); return; }
    recognition.lang = $('#voice-language').value; voiceIntent = true;
    try { recognition.start(); } catch { showToast('Voice input is already starting. Please wait.'); }
  });
  $('#chat-mic').addEventListener('click', () => {
    if (!recognition) { showToast('Voice recognition is not supported in this browser. Try Voice studio on Chrome.'); return; }
    recognition.lang = $('#voice-language').value; voiceIntent = true;
    try { recognition.start(); $('#voice-last').querySelector('b').textContent = 'Listening in Voice studio…'; } catch { showToast('Open Voice studio to use voice input.'); }
  });
  $('#voice-language').addEventListener('change', event => { $('#voice-help').textContent = `Voice input and spoken replies use ${event.target.options[event.target.selectedIndex].text}.`; });
  window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); deferredInstall = event; });
  window.addEventListener('storage', event => { if (event.key === 'haseeb.apiKey') updateConnection(); });

  const date = new Date(); $('#today-date').textContent = date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase() + ' · READY WHEN YOU ARE';
  if (settings.provider === 'openrouter' && !settings.endpoint) settings = { ...settings, ...defaults };
  updateProfileUI(); updateConnection(); renderMessages(); renderHistory(); setupRecognition();
  applyTheme(localStorage.getItem(STORE.theme) || 'dark');
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('/sw.js').catch(() => {});
  // Available to the optional native shell or a browser install flow.
  window.haseebAI = { get canInstall() { return !!deferredInstall; }, async install() { if (!deferredInstall) return false; deferredInstall.prompt(); const result = await deferredInstall.userChoice; deferredInstall = null; return result?.outcome === 'accepted'; } };
})();
