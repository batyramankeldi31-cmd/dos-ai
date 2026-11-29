import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUp, Bot, Check, Copy, Download, Image as ImageIcon, ImagePlus, LogIn, LogOut, Mic, MicOff, Moon, Pause, Pencil, Play, Plus, RotateCcw, Settings2, Sparkles, Sun, Trash2, Volume2, VolumeX, X } from 'lucide-react';
import './upgrade.css';
import './contrast.css';
import './dos-ai-3.css';

type Language = 'kk' | 'ru' | 'en';
type Tab = 'chat' | 'image' | 'settings' | 'account';
type Message = { role: 'user' | 'assistant'; content: string; image?: string; generatedImage?: string };
type Conversation = { id: string; title: string; updatedAt: number; messages: Message[] };
type UserSession = { access_token: string; refresh_token?: string; expires_at?: number; user: { id: string; email?: string } };
type ApiError = { error?: string; error_description?: string; msg?: string };
type AuthResponse = ApiError & { access_token?: string; refresh_token?: string; expires_in?: number; user?: UserSession['user'] };
type GeminiPart = { text?: string; inlineData?: { mimeType?: string; data?: string }; inline_data?: { mime_type?: string; data?: string } };
type GeminiEvent = { candidates?: Array<{ content?: { parts?: GeminiPart[] } }> };
type RecognitionResult = { 0: { transcript: string } };
type RecognitionEvent = { results: ArrayLike<RecognitionResult> };
type Recognition = { lang: string; interimResults: boolean; onresult: ((event: RecognitionEvent) => void) | null; onend: (() => void) | null; onerror: (() => void) | null; start(): void; stop(): void };
type RecognitionConstructor = new () => Recognition;
type RecognitionWindow = Window & { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor };

const CHAT_KEY = 'dos-ai-upgrade-chats-v2';
const SESSION_KEY = 'dos-ai-upgrade-session-v1';
const ONBOARDING_KEY = 'dos-ai-onboarding-v3';
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const translations = {
  kk: { chat: 'Жаңа чат', history: 'Сөйлесу тарихы', image: 'Сурет жасау', settings: 'Баптаулар', account: 'Аккаунт', prompt: 'DOS AI-ға жазыңыз…', ready: 'Бүгін не білгіңіз келеді?', send: 'Жіберу', stop: 'Тоқтату', listen: 'Дауыстап оқу', pause: 'Кідірту', resume: 'Жалғастыру', replay: 'Қайта оқу', mute: 'Дыбысты тоқтату', generate: 'Сурет жасау', retry: 'Қайталау', imagePrompt: 'Суретті сипаттаңыз', attach: 'Фото тіркеу', remove: 'Фотоны алып тастау', email: 'Электрондық пошта', password: 'Құпиясөз', confirmPassword: 'Құпиясөзді растау', login: 'Кіру', register: 'Тіркелу', logout: 'Шығу', theme: 'Тақырып', language: 'Тіл', voice: 'Дауыстап оқу', sync: 'Бұлтпен синхрондау', copy: 'Көшіру', download: 'Жүктеу', rename: 'Атауын өзгерту', delete: 'Жою', authHint: 'Қауіпсіз аккаунт үшін Supabase баптаңыз.', chooseLanguage: 'Тілді таңдаңыз', continue: 'Жалғастыру', forgot: 'Құпиясөзді ұмыттыңыз ба?', sentReset: 'Қалпына келтіру сілтемесі жіберілді.', creator: 'Мені Жандос жасаған!', newAccount: 'DOS AI-ды бастау үшін тіркеліңіз немесе кіріңіз.' },
  ru: { chat: 'Новый чат', history: 'История чатов', image: 'Создать изображение', settings: 'Настройки', account: 'Аккаунт', prompt: 'Напишите DOS AI…', ready: 'Что хотите узнать сегодня?', send: 'Отправить', stop: 'Остановить', listen: 'Озвучить', pause: 'Пауза', resume: 'Продолжить', replay: 'Повторить', mute: 'Остановить звук', generate: 'Создать изображение', retry: 'Повторить', imagePrompt: 'Опишите изображение', attach: 'Прикрепить фото', remove: 'Удалить фото', email: 'Электронная почта', password: 'Пароль', confirmPassword: 'Подтвердите пароль', login: 'Войти', register: 'Регистрация', logout: 'Выйти', theme: 'Тема', language: 'Язык', voice: 'Озвучивание ответов', sync: 'Синхронизировать с облаком', copy: 'Копировать', download: 'Скачать', rename: 'Переименовать', delete: 'Удалить', authHint: 'Настройте Supabase для безопасного аккаунта.', chooseLanguage: 'Выберите язык', continue: 'Продолжить', forgot: 'Забыли пароль?', sentReset: 'Ссылка для сброса пароля отправлена.', creator: 'Меня создал Жандос!', newAccount: 'Зарегистрируйтесь или войдите, чтобы начать.' },
  en: { chat: 'New chat', history: 'Chat history', image: 'Image generation', settings: 'Settings', account: 'Account', prompt: 'Message DOS AI…', ready: 'What would you like to explore today?', send: 'Send', stop: 'Stop', listen: 'Read aloud', pause: 'Pause', resume: 'Resume', replay: 'Replay', mute: 'Stop audio', generate: 'Generate image', retry: 'Retry', imagePrompt: 'Describe the image you want', attach: 'Attach a photo', remove: 'Remove photo', email: 'Email', password: 'Password', confirmPassword: 'Confirm password', login: 'Log in', register: 'Create account', logout: 'Log out', theme: 'Theme', language: 'Language', voice: 'Read responses aloud', sync: 'Sync to cloud', copy: 'Copy', download: 'Download', rename: 'Rename', delete: 'Delete', authHint: 'Configure Supabase for secure accounts.', chooseLanguage: 'Choose your language', continue: 'Continue', forgot: 'Forgot password?', sentReset: 'Password reset link sent.', creator: 'I was created by Жандос!', newAccount: 'Create an account or log in to start.' }
} satisfies Record<Language, Record<string, string>>;

function errorText(error: unknown, fallback: string): string { return error instanceof Error ? error.message : typeof error === 'string' ? error : fallback; }
function makeConversation(): Conversation { return { id: crypto.randomUUID(), title: '', updatedAt: Date.now(), messages: [] }; }
function loadConversations(): Conversation[] { try { const data: unknown = JSON.parse(localStorage.getItem(CHAT_KEY) || '[]'); return Array.isArray(data) ? data as Conversation[] : []; } catch { return []; } }
function loadSession(): UserSession | null { try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null') as UserSession | null; } catch { return null; } }
function speechText(markdown: string): string {
  const seen = new Set<string>();
  const withoutCode = markdown.replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1 ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(?:#{1,6}|>|[-*+]\s|\d+[.)]\s)/gm, '')
    .replace(/[*_~]/g, '')
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[\u200B-\u200F\uFEFF]/g, ' ')
    .replace(/\s+/g, ' ').trim();
  const sentences = withoutCode.match(/[^.!?。！？]+[.!?。！？]?/gu) || [];
  return sentences.map(sentence => sentence.trim()).filter(sentence => {
    const normalized = sentence.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    if (!normalized || seen.has(normalized)) return false;
    seen.add(normalized); return true;
  }).join(' ');
}
function Robot({ speaking }: { speaking: boolean }) { return <div className={`upgrade-robot ${speaking ? 'is-speaking' : ''}`} aria-label="DOS AI blue and white robot"><div className="robot-antenna"><i /></div><div className="robot-head"><span className="robot-ear left"/><span className="robot-ear right"/><div className="robot-face"><i/><i/><b/></div></div><div className="robot-neck"/><div className="robot-torso"><Sparkles size={19}/></div><div className="robot-wave"><i/><i/><i/><i/><i/></div></div>; }
function Markdown({ value }: { value: string }) { return <>{value.split(/(```[\s\S]*?```)/g).map((part, i) => { if (part.startsWith('```')) { const newline = part.indexOf('\n'); return <pre key={i} className="dos-code"><span>{newline > 3 ? part.slice(3, newline).trim() : 'code'}</span><code>{part.slice(newline + 1, part.lastIndexOf('```')).trimEnd()}</code></pre>; } return part.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g).map((piece, j) => { if (piece.startsWith('**')) return <strong key={`${i}-${j}`}>{piece.slice(2, -2)}</strong>; if (piece.startsWith('*')) return <em key={`${i}-${j}`}>{piece.slice(1, -1)}</em>; if (piece.startsWith('`')) return <code className="dos-inline-code" key={`${i}-${j}`}>{piece.slice(1, -1)}</code>; const lines = piece.split('\n'); return lines.map((line, k) => <span key={`${i}-${j}-${k}`}>{line}{k < lines.length - 1 && <br/>}</span>); }); })}</>; }

export default function DosAIUpgrade() {
  const [language, setLanguage] = useState<Language>(() => { const stored = localStorage.getItem('dos-ai-language-v1'); return stored === 'kk' || stored === 'ru' || stored === 'en' ? stored : (navigator.language.startsWith('ru') ? 'ru' : navigator.language.startsWith('kk') ? 'kk' : 'en'); });
  const [dark, setDark] = useState(() => localStorage.getItem('dos-ai-theme-v1') !== 'light');
  const [conversations, setConversations] = useState<Conversation[]>(loadConversations);
  const [activeId, setActiveId] = useState(() => loadConversations()[0]?.id || '');
  const [tab, setTab] = useState<Tab>('chat');
  const [onboarding, setOnboarding] = useState<'language' | 'account' | 'done'>(() => localStorage.getItem(ONBOARDING_KEY) === 'done' || !!loadSession() ? 'done' : 'language');
  const [input, setInput] = useState('');
  const [attachment, setAttachment] = useState<File | null>(null);
  const [attachmentPreview, setAttachmentPreview] = useState('');
  const [imagePrompt, setImagePrompt] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [lastImagePrompt, setLastImagePrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [session, setSession] = useState<UserSession | null>(loadSession);
  const [registerMode, setRegisterMode] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const [paused, setPaused] = useState(false);
  const [listening, setListening] = useState(false);
  const [autoVoice, setAutoVoice] = useState(false);
  const [voiceName, setVoiceName] = useState('');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);
  const recognitionRef = useRef<Recognition | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const t = translations[language];
  const langTag = language === 'kk' ? 'kk-KZ' : language === 'ru' ? 'ru-RU' : 'en-US';
  const activeChat = conversations.find(chat => chat.id === activeId);
  const messages = activeChat?.messages || [];

  useEffect(() => { localStorage.setItem(CHAT_KEY, JSON.stringify(conversations)); bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [conversations]);
  useEffect(() => { localStorage.setItem('dos-ai-language-v1', language); }, [language]);
  useEffect(() => { localStorage.setItem('dos-ai-theme-v1', dark ? 'dark' : 'light'); document.documentElement.style.colorScheme = dark ? 'dark' : 'light'; document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#071426' : '#f5f9ff'); }, [dark]);
  useEffect(() => { const update = () => setVoices(window.speechSynthesis?.getVoices() || []); update(); window.speechSynthesis?.addEventListener('voiceschanged', update); return () => { window.speechSynthesis?.removeEventListener('voiceschanged', update); window.speechSynthesis?.cancel(); recognitionRef.current?.stop(); }; }, []);
  useEffect(() => {
    if (!session?.refresh_token || !supabaseUrl || !supabaseKey) return;
    const now = Math.floor(Date.now() / 1000);
    if (!session.expires_at || session.expires_at - now > 90) return;
    void fetch(`${supabaseUrl.replace(/\/$/, '')}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: supabaseKey }, body: JSON.stringify({ refresh_token: session.refresh_token }) }).then(async response => {
      if (!response.ok) throw new Error('Session refresh expired. Please sign in again.');
      const refreshed = await response.json() as AuthResponse;
      if (!refreshed.access_token || !refreshed.user) throw new Error('Invalid refreshed session.');
      const next: UserSession = { access_token: refreshed.access_token, refresh_token: refreshed.refresh_token, expires_at: Math.floor(Date.now() / 1000) + (refreshed.expires_in || 3600), user: refreshed.user };
      setSession(next); localStorage.setItem(SESSION_KEY, JSON.stringify(next));
    }).catch(() => { setSession(null); localStorage.removeItem(SESSION_KEY); });
  }, [session]);

  function updateMessages(id: string, next: Message[]) { setConversations(previous => previous.map(chat => chat.id === id ? { ...chat, messages: next, updatedAt: Date.now(), title: chat.title || next.find(item => item.role === 'user')?.content.slice(0, 40) || '' } : chat).sort((a, b) => b.updatedAt - a.updatedAt)); }
  function createChat() { const next = makeConversation(); setConversations(previous => [next, ...previous]); setActiveId(next.id); setTab('chat'); setError(''); setInput(''); setAttachment(null); setAttachmentPreview(''); stopSpeech(); }
  function renameChat(chat: Conversation) { const title = window.prompt(t.rename, chat.title || t.chat); if (title?.trim()) setConversations(previous => previous.map(item => item.id === chat.id ? { ...item, title: title.trim() } : item)); }
  function deleteChat(chat: Conversation) { if (!window.confirm(`${t.delete} “${chat.title || t.chat}”?`)) return; const remaining = conversations.filter(item => item.id !== chat.id); setConversations(remaining); if (activeId === chat.id) setActiveId(remaining[0]?.id || ''); }
  function speak(value: string) {
    if (!window.speechSynthesis) { setError('Text-to-speech is not supported in this browser.'); return; }
    const clean = speechText(value); if (!clean) { setError('No readable text in this response.'); return; }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(clean); utterance.lang = langTag; utterance.rate = 0.94; utterance.pitch = 1;
    const locale = langTag.toLowerCase(); const available = voices.filter(voice => voice.lang.toLowerCase().startsWith(language));
    const selected = voices.find(voice => voice.name === voiceName && voice.lang.toLowerCase().startsWith(language)) || available.find(voice => voice.lang.toLowerCase() === locale) || available[0];
    if (selected) utterance.voice = selected;
    utterance.onstart = () => { setSpeaking(true); setPaused(false); }; utterance.onend = () => { setSpeaking(false); setPaused(false); }; utterance.onerror = () => { setSpeaking(false); setPaused(false); };
    window.speechSynthesis.speak(utterance);
  }
  function pauseSpeech() { if (window.speechSynthesis?.speaking) { window.speechSynthesis.pause(); setPaused(true); } }
  function resumeSpeech() { if (window.speechSynthesis?.paused) { window.speechSynthesis.resume(); setPaused(false); } }
  function stopSpeech() { window.speechSynthesis?.cancel(); setSpeaking(false); setPaused(false); }
  function stopGeneration() { controller.current?.abort(); controller.current = null; setBusy(false); stopSpeech(); }
  function choosePhoto(file?: File) {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setError('Choose a JPEG, PNG, or WebP image.'); return; }
    if (file.size > 5 * 1024 * 1024) { setError('Images must be 5 MB or smaller.'); return; }
    setAttachment(file); setAttachmentPreview(URL.createObjectURL(file)); setError('');
  }
  function clearPhoto() { if (attachmentPreview) URL.revokeObjectURL(attachmentPreview); setAttachment(null); setAttachmentPreview(''); if (fileInput.current) fileInput.current.value = ''; }
  function fileAsBase64(file: File): Promise<string> { return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1] || ''); reader.onerror = () => reject(new Error('Could not read the selected photo.')); reader.readAsDataURL(file); }); }

  async function sendMessage(raw: string, regenerate = false) {
    const prompt = raw.trim(); if ((!prompt && !attachment && !regenerate) || busy) return;
    const chat = activeChat || makeConversation(); if (!activeChat) { setConversations(previous => [chat, ...previous]); setActiveId(chat.id); }
    const imageFile = regenerate ? undefined : attachment;
    const content = prompt || (language === 'kk' ? 'Осы суретті сипатта.' : language === 'ru' ? 'Опиши это изображение.' : 'Describe this image.');
    const baseHistory = regenerate ? chat.messages.slice(0, -1) : [...chat.messages, { role: 'user' as const, content, ...(attachmentPreview ? { image: attachmentPreview } : {}) }];
    const lastUser = baseHistory[baseHistory.length - 1];
    if (regenerate && lastUser?.image) { setError('Regeneration for image questions is not available yet.'); return; }
    if (imageFile) { try { const data = await fileAsBase64(imageFile); (lastUser as Message & { apiImage?: { data: string; mimeType: string } }).apiImage = { data, mimeType: imageFile.type }; } catch (reason) { setError(errorText(reason, 'Photo could not be read.')); return; } }
    const history = baseHistory.map(({ role, content: message }) => ({ role, content: message }));
    updateMessages(chat.id, baseHistory); setInput(''); clearPhoto(); setError(''); setBusy(true);
    const abortController = new AbortController(); controller.current = abortController;
    try {
      const apiImage = imageFile && lastUser ? (lastUser as Message & { apiImage?: { data: string; mimeType: string } }).apiImage : undefined;
      const response = await fetch('/api/chat-stream', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: content, history, language, ...(apiImage ? { image: apiImage } : {}) }), signal: abortController.signal });
      if (!response.ok || !response.body) { const result = await response.json().catch((): ApiError => ({})) as ApiError; throw new Error(result.error || 'AI service is unavailable.'); }
      const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = ''; let answer = '';
      while (true) {
        const { value, done } = await reader.read(); if (done) break;
        buffer += decoder.decode(value, { stream: true }); const lines = buffer.split('\n'); buffer = lines.pop() || '';
        for (const line of lines) if (line.startsWith('data:')) {
          const payload = line.slice(5).trim(); if (!payload || payload === '[DONE]') continue;
          try { const event = JSON.parse(payload) as GeminiEvent; const parts = event.candidates?.[0]?.content?.parts; answer += parts?.map(part => part.text || '').join('') || ''; if (answer) updateMessages(chat.id, [...baseHistory, { role: 'assistant', content: answer }]); }
          catch { /* Continue until a complete SSE event arrives. */ }
        }
      }
      if (!answer) throw new Error('The AI returned an empty response.'); if (autoVoice) speak(answer);
    } catch (reason) {
      if (!(reason instanceof Error) || reason.name !== 'AbortError') { setError(errorText(reason, 'AI service is unavailable.')); updateMessages(chat.id, baseHistory); }
    } finally { controller.current = null; setBusy(false); }
  }
  async function generateImage(event?: FormEvent) {
    event?.preventDefault(); if (!imagePrompt.trim() || busy) return;
    setBusy(true); setError(''); setImageUrl(''); setLastImagePrompt(imagePrompt.trim());
    try { const response = await fetch('/api/image', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: imagePrompt.trim() }) }); const result = await response.json() as { image?: string; error?: string }; if (!response.ok || !result.image) throw new Error(result.error || 'Image generation failed.'); setImageUrl(result.image); }
    catch (reason) { setError(errorText(reason, 'Image generation failed.')); } finally { setBusy(false); }
  }
  async function authenticate(event: FormEvent) {
    event.preventDefault(); setError('');
    if (!supabaseUrl || !supabaseKey) { setError(`${t.authHint} Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.`); return; }
    if (registerMode && password !== confirmPassword) { setError('Passwords do not match.'); return; }
    if (password.length < 8) { setError('Use a password with at least 8 characters.'); return; }
    try {
      const endpoint = registerMode ? '/auth/v1/signup' : '/auth/v1/token?grant_type=password';
      const response = await fetch(`${supabaseUrl.replace(/\/$/, '')}${endpoint}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: supabaseKey }, body: JSON.stringify({ email: email.trim(), password }) });
      const result = await response.json() as AuthResponse;
      if (!response.ok) throw new Error(result.error_description || result.msg || 'Could not authenticate. Check your email and password.');
      if (!result.access_token || !result.user) { setError(registerMode ? 'Check your email to confirm the account, then log in.' : 'Authentication returned no session. Try again.'); setRegisterMode(false); return; }
      const next: UserSession = { access_token: result.access_token, refresh_token: result.refresh_token, expires_at: Math.floor(Date.now() / 1000) + (result.expires_in || 3600), user: result.user };
      setSession(next); localStorage.setItem(SESSION_KEY, JSON.stringify(next)); localStorage.setItem(ONBOARDING_KEY, 'done'); setOnboarding('done'); setTab('chat');
    } catch (reason) { setError(errorText(reason, 'Authentication failed.')); }
  }
  async function resetPassword() {
    if (!supabaseUrl || !supabaseKey) { setError(`${t.authHint} Configure Supabase first.`); return; }
    if (!email.trim()) { setError('Enter your email address first.'); return; }
    try { const response = await fetch(`${supabaseUrl.replace(/\/$/, '')}/auth/v1/recover`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: supabaseKey }, body: JSON.stringify({ email: email.trim() }) }); const result = await response.json().catch((): ApiError => ({})) as ApiError; if (!response.ok) throw new Error(result.msg || result.error_description || 'Password recovery failed.'); setError(t.sentReset); }
    catch (reason) { setError(errorText(reason, 'Password recovery failed.')); }
  }
  async function syncConversations() {
    if (!session || !supabaseUrl || !supabaseKey) return;
    setError('');
    try {
      const base = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/conversations`;
      const read = await fetch(`${base}?select=id,messages,updated_at&user_id=eq.${encodeURIComponent(session.user.id)}&order=updated_at.desc`, { headers: { apikey: supabaseKey, Authorization: `Bearer ${session.access_token}` } });
      if (!read.ok) throw new Error('Cloud history download failed. Check Supabase table and RLS.');
      const rows = await read.json() as Array<{ id: string; messages: Message[]; updated_at: string }>;
      const merged = new Map(conversations.map(chat => [chat.id, chat]));
      for (const row of rows) if (!merged.has(row.id)) merged.set(row.id, { id: row.id, title: row.messages?.find(message => message.role === 'user')?.content.slice(0, 40) || '', messages: row.messages || [], updatedAt: Date.parse(row.updated_at) || Date.now() });
      const nextChats = [...merged.values()].sort((a, b) => b.updatedAt - a.updatedAt);
      setConversations(nextChats);
      const upload = await fetch(`${base}?on_conflict=id`, { method: 'POST', headers: { apikey: supabaseKey, Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify(nextChats.map(chat => ({ id: chat.id, user_id: session.user.id, messages: chat.messages.map(({ role, content }) => ({ role, content })), updated_at: new Date(chat.updatedAt).toISOString() }))) });
      if (!upload.ok) throw new Error('Cloud history upload failed. Check Supabase RLS policies.');
      setError('Chat history synchronized.');
    } catch (reason) { setError(errorText(reason, 'Cloud sync failed.')); }
  }
  function startMicrophone() {
    const speechWindow = window as RecognitionWindow; const RecognitionAPI = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!RecognitionAPI) { setError('Speech recognition is not available in this browser.'); return; }
    const recognition = new RecognitionAPI(); recognitionRef.current = recognition; recognition.lang = langTag; recognition.interimResults = false;
    recognition.onresult = event => { const results: string[] = []; for (let i = 0; i < event.results.length; i++) { const item = event.results[i]; if (item?.[0]?.transcript) results.push(item[0].transcript); } setInput(value => `${value}${value ? ' ' : ''}${results.join(' ')}`); };
    recognition.onend = () => { setListening(false); recognitionRef.current = null; }; recognition.onerror = () => { setListening(false); recognitionRef.current = null; setError('Microphone input failed. Check browser permissions.'); };
    setListening(true); recognition.start();
  }
  function logout() { stopGeneration(); setSession(null); localStorage.removeItem(SESSION_KEY); localStorage.removeItem(ONBOARDING_KEY); setOnboarding('account'); setTab('account'); }

  if (onboarding !== 'done') return <main className={`dos-upgrade-page dos-onboarding ${dark ? 'theme-dark' : 'theme-light'}`}>
    <header className="du-top"><div className="du-brand"><span><Bot size={20}/></span><b>DOS AI <i>3.0</i></b></div><button className="du-theme-toggle" onClick={() => setDark(!dark)}>{dark ? <Sun size={18}/> : <Moon size={18}/>}</button></header>
    <section className="du-onboarding-card">{onboarding === 'language' ? <><Robot speaking={false}/><h1>{t.chooseLanguage}</h1><p>DOS AI · Жандос</p><div className="du-language-options">{(['kk','ru','en'] as const).map(item => <button key={item} className={language === item ? 'selected' : ''} onClick={() => setLanguage(item)}>{item === 'kk' ? 'Қазақша' : item === 'ru' ? 'Русский' : 'English'}{language === item && <Check size={17}/>}</button>)}</div><button className="du-primary" onClick={() => { localStorage.setItem('dos-ai-language-v1', language); setOnboarding('account'); }}>{t.continue}</button><button className="du-text-button" onClick={() => { localStorage.setItem(ONBOARDING_KEY, 'done'); setOnboarding('done'); }}>{t.chat}</button></> : <><div className="du-section-title"><LogIn/><div><h2>{registerMode ? t.register : t.login}</h2><p>{t.newAccount}</p></div></div><form className="du-auth" onSubmit={authenticate}><label>{t.email}<input type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)}/></label><label>{t.password}<input type="password" autoComplete={registerMode ? 'new-password' : 'current-password'} minLength={8} required value={password} onChange={event => setPassword(event.target.value)}/></label>{registerMode && <label>{t.confirmPassword}<input type="password" autoComplete="new-password" minLength={8} required value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)}/></label>}<button className="du-primary">{registerMode ? t.register : t.login}</button></form><button className="du-text-button" onClick={() => setRegisterMode(!registerMode)}>{registerMode ? t.login : t.register}</button>{!registerMode && <button className="du-text-button" onClick={() => void resetPassword()}>{t.forgot}</button>}<button className="du-text-button" onClick={() => { localStorage.setItem(ONBOARDING_KEY, 'done'); setOnboarding('done'); }}>{t.continue} without account</button>{(!supabaseUrl || !supabaseKey) && <small className="du-config-note">Configure Supabase VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.</small>}</>}{error && <div className="du-error" role="alert">{error}<button onClick={() => setError('')} aria-label="Dismiss"><X size={15}/></button></div>}</section>
  </main>;

  return <main className={`dos-upgrade-page ${dark ? 'theme-dark' : 'theme-light'}`}>
    <header className="du-top"><button className="du-brand" onClick={() => setTab('chat')}><span><Bot size={20}/></span><b>DOS AI <i>3.0</i></b><small>● {language === 'kk' ? 'Дайын' : language === 'ru' ? 'Готов' : 'Online'}</small></button><div className="du-top-actions"><button className="du-theme-toggle" title={dark ? 'Light theme' : 'Dark theme'} onClick={() => setDark(!dark)}>{dark ? <Sun size={18}/> : <Moon size={18}/>}</button><button onClick={createChat}><Plus size={17}/><span>{t.chat}</span></button></div></header>
    <div className="du-layout"><aside className="du-sidebar"><button className="du-new-chat" onClick={createChat}><Plus size={17}/>{t.chat}</button><div className="du-history-title">{t.history}</div><nav className="du-history">{conversations.map(chat => <div key={chat.id} className={`du-history-row ${chat.id === activeId ? 'active' : ''}`}><button className="du-history-select" onClick={() => { setActiveId(chat.id); setTab('chat'); }}>{chat.title || t.chat}</button><button title={t.rename} onClick={() => renameChat(chat)}><Pencil size={14}/></button><button title={t.delete} onClick={() => deleteChat(chat)}><Trash2 size={14}/></button></div>)}</nav><div className="du-sidebar-nav"><button className={tab === 'chat' ? 'selected' : ''} onClick={() => setTab('chat')}><Bot size={16}/>{t.chat}</button><button className={tab === 'image' ? 'selected' : ''} onClick={() => setTab('image')}><ImageIcon size={16}/>{t.image}</button><button className={tab === 'settings' ? 'selected' : ''} onClick={() => setTab('settings')}><Settings2 size={16}/>{t.settings}</button><button className={tab === 'account' ? 'selected' : ''} onClick={() => setTab('account')}><LogIn size={16}/>{t.account}</button></div><footer>DOS AI · Created by Жандос</footer></aside>
      <section className="du-main">
        {tab === 'chat' && <><div className="du-chat-scroll">{!messages.length && <div className="du-welcome"><Robot speaking={speaking}/><h1>{t.ready}</h1><p>DOS AI · {t.language}: {language.toUpperCase()}</p></div>}{messages.map((message, index) => <article className={`du-message ${message.role}`} key={`${activeId}-${index}`}><b>{message.role === 'assistant' ? 'DOS AI' : (session?.user.email || 'You')}</b>{message.image && <img className="du-chat-image" src={message.image} alt="User uploaded"/>}<div><Markdown value={message.content}/></div>{message.generatedImage && <img className="du-chat-image" src={message.generatedImage} alt="Generated image"/>}{message.role === 'assistant' && message.content && <div className="du-message-actions"><button onClick={() => void navigator.clipboard?.writeText(message.content)}><Copy size={14}/>{t.copy}</button><button onClick={() => speak(message.content)}><Volume2 size={14}/>{t.listen}</button>{speaking && <><button onClick={paused ? resumeSpeech : pauseSpeech}>{paused ? <Play size={14}/> : <Pause size={14}/>} {paused ? t.resume : t.pause}</button><button onClick={stopSpeech}><VolumeX size={14}/>{t.mute}</button></>}{index === messages.length - 1 && !busy && <button onClick={() => void sendMessage('', true)}><RotateCcw size={14}/>Regenerate</button>}</div>}</article>)}{busy && <div className="du-thinking"><span/><span/><span/> DOS AI</div>}<div ref={bottomRef}/></div><form className="du-composer" onSubmit={event => { event.preventDefault(); void sendMessage(input); }}>
          {attachmentPreview && <div className="du-attachment-preview"><img src={attachmentPreview} alt="Photo to attach"/><button type="button" title={t.remove} onClick={clearPhoto}><X size={15}/></button></div>}
          <textarea value={input} onChange={event => setInput(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void sendMessage(input); } }} placeholder={t.prompt}/><input ref={fileInput} className="du-hidden-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={event => choosePhoto(event.target.files?.[0])}/><div className="du-composer-bottom"><div><button type="button" title={t.attach} aria-label={t.attach} onClick={() => fileInput.current?.click()}><ImagePlus size={18}/></button><button type="button" title={listening ? 'Stop microphone' : 'Voice input'} onClick={() => listening ? recognitionRef.current?.stop() : startMicrophone()}>{listening ? <MicOff size={17}/> : <Mic size={17}/>}</button>{speaking && <button type="button" title={t.mute} onClick={stopSpeech}><VolumeX size={17}/></button>}</div>{busy ? <button type="button" className="du-stop" onClick={stopGeneration}>{t.stop}</button> : <button type="submit" className="du-send" disabled={!input.trim() && !attachment} aria-label={t.send}><ArrowUp size={18}/></button>}</div></form></>}
        {tab === 'image' && <section className="du-content"><div className="du-section-title"><ImageIcon/><div><h2>{t.image}</h2><p>Gemini image generation · API key stays on server</p></div></div><form className="du-image-form" onSubmit={generateImage}><textarea value={imagePrompt} onChange={event => setImagePrompt(event.target.value)} placeholder={t.imagePrompt}/><button disabled={busy || !imagePrompt.trim()}>{busy ? 'Generating…' : <><Sparkles size={16}/>{t.generate}</>}</button></form>{busy && <div className="du-image-loading"><span/>Generating image…</div>}{imageUrl && <div className="du-generated"><img src={imageUrl} alt={lastImagePrompt}/><a href={imageUrl} download="dos-ai-image.png"><Download size={16}/>{t.download}</a></div>}{error && lastImagePrompt && <button className="du-secondary" onClick={() => { setImagePrompt(lastImagePrompt); void generateImage(); }}><RotateCcw size={15}/>{t.retry}</button>}</section>}
        {tab === 'settings' && <section className="du-content"><div className="du-section-title"><Settings2/><div><h2>{t.settings}</h2><p>DOS AI preferences</p></div></div><label className="du-setting">{t.language}<select value={language} onChange={event => setLanguage(event.target.value as Language)}><option value="kk">Қазақша</option><option value="ru">Русский</option><option value="en">English</option></select></label><label className="du-setting">{t.theme}<button type="button" onClick={() => setDark(!dark)}>{dark ? <Moon size={16}/> : <Sun size={16}/>}{dark ? 'Dark' : 'Light'}</button></label><label className="du-setting">{t.voice}<input type="checkbox" checked={autoVoice} onChange={event => setAutoVoice(event.target.checked)}/></label><label className="du-setting">Voice<select value={voiceName} onChange={event => setVoiceName(event.target.value)}><option value="">Default ({language.toUpperCase()})</option>{voices.filter(voice => voice.lang.toLowerCase().startsWith(language)).map(voice => <option key={voice.name} value={voice.name}>{voice.name} · {voice.lang}</option>)}</select></label></section>}
        {tab === 'account' && <section className="du-content"><div className="du-section-title"><LogIn/><div><h2>{t.account}</h2><p>{session?.user.email || t.authHint}</p></div></div>{session ? <><div className="du-profile"><div className="du-profile-avatar">{(session.user.email || 'D')[0].toUpperCase()}</div><div><b>{session.user.email}</b><small>Supabase Auth</small></div></div><button className="du-primary" onClick={() => void syncConversations()}><Check size={16}/>{t.sync}</button><button className="du-secondary" onClick={logout}><LogOut size={16}/>{t.logout}</button></> : <form className="du-auth" onSubmit={authenticate}><label>{t.email}<input type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)}/></label><label>{t.password}<input type="password" autoComplete={registerMode ? 'new-password' : 'current-password'} minLength={8} required value={password} onChange={event => setPassword(event.target.value)}/></label>{registerMode && <label>{t.confirmPassword}<input type="password" autoComplete="new-password" minLength={8} required value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)}/></label>}<button className="du-primary">{registerMode ? t.register : t.login}</button><button type="button" className="du-text-button" onClick={() => setRegisterMode(!registerMode)}>{registerMode ? t.login : t.register}</button>{!registerMode && <button type="button" className="du-text-button" onClick={() => void resetPassword()}>{t.forgot}</button>}</form>}</section>}
        {error && <div className="du-error" role="alert">{error}<button onClick={() => setError('')} aria-label="Dismiss"><X size={15}/></button></div>}
      </section>
    </div>
  </main>;
}
