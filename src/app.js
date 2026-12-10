import { createClient } from '@supabase/supabase-js'
import './style.css'

const db = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY)
const $ = s => document.querySelector(s)
const root = $('#root')
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const tabs = { notice: '📢 Notices', assignment: '📝 Assignments', chat: '💬 Chat' }
let me, classes = [], room, posts = [], tab = 'notice', channel, uid, signup = false

function toast(msg) {
  const t = $('#toast')
  t.textContent = msg
  t.classList.add('show')
  clearTimeout(t.timer)
  t.timer = setTimeout(() => t.classList.remove('show'), 3000)
}
const ok = ({ data, error }) => { if (error) { toast(error.message); throw error } return data }
const form = e => { e.preventDefault(); return Object.fromEntries(new FormData(e.target)) }

function confetti() {
  for (let i = 0; i < 60; i++) {
    const c = document.createElement('i')
    c.className = 'confetti'
    c.style.cssText = `left:${Math.random() * 100}vw;background:hsl(${Math.random() * 360} 85% 60%);animation-delay:${Math.random() * .5}s`
    document.body.append(c)
    setTimeout(() => c.remove(), 3000)
  }
}

function authView() {
  root.innerHTML = `
  <form class="auth pop">
    <div class="logo">🎓</div><h1>Classory</h1>
    <p>Everything your class needs, in one place.</p>
    ${signup ? `<input name="name" placeholder="Your name" required>
      <select name="role"><option value="student">Student</option><option value="teacher">Teacher</option></select>` : ''}
    <input name="email" type="email" placeholder="Email" required>
    <input name="password" type="password" placeholder="Password (6+ characters)" minlength="6" required>
    <button>${signup ? 'Create account' : 'Log in'}</button>
    <button type="button" class="link">${signup ? 'I already have an account' : 'Create a new account'}</button>
  </form>`
  $('.link').onclick = () => { signup = !signup; authView() }
  $('.auth').onsubmit = async e => {
    const { email, password, name, role } = form(e)
    ok(signup
      ? await db.auth.signUp({ email, password, options: { data: { name, role } } })
      : await db.auth.signInWithPassword({ email, password }))
  }
}

async function home() {
  me = ok(await db.from('profiles').select().eq('id', uid).single())
  const teacher = me.role === 'teacher'
  root.innerHTML = `
  <div class="layout">
    <aside>
      <h2>🎓 Classory</h2>
      <div class="user"><span class="avatar">${esc(me.name[0])}</span><div>${esc(me.name)}<small>${me.role}</small></div></div>
      <div id="classes"></div>
      <form id="add">
        ${teacher
          ? '<input name="name" placeholder="Class name" required><input name="university" placeholder="University" required><button>＋ Create class</button>'
          : '<input name="code" placeholder="Class code" required><button>Join class</button>'}
      </form>
      <button class="link" id="out">Log out</button>
    </aside>
    <main><div class="empty pop"><span>📚</span><h2>Hello, ${esc(me.name)}!</h2><p>Pick a class, or ${teacher ? 'create' : 'join'} one.</p></div></main>
  </div>`
  $('#out').onclick = () => db.auth.signOut()
  $('#add').onsubmit = async e => {
    const v = form(e)
    ok(teacher ? await db.from('classes').insert(v) : await db.rpc('join_class', { join_code: v.code }))
    e.target.reset()
    confetti()
    loadClasses()
  }
  loadClasses()
}

async function loadClasses() {
  classes = ok(await db.from('classes').select().order('name'))
  $('#classes').innerHTML = classes.map(c =>
    `<button class="class ${c.id === room?.id ? 'active' : ''}" data-id="${c.id}">${esc(c.name)}<small>${esc(c.university)}</small></button>`).join('')
  document.querySelectorAll('.class').forEach(b => b.onclick = () => {
    room = classes.find(c => c.id === b.dataset.id)
    tab = 'notice'
    posts = []
    loadClasses()
    openRoom()
  })
}

function openRoom() {
  const teacher = room.teacher_id === uid
  $('main').innerHTML = `
    <header class="hero pop">
      <h2>${esc(room.name)}</h2><p>${esc(room.university)}</p>
      ${teacher ? `<button id="copy">📋 ${esc(room.code)}</button>` : ''}
    </header>
    <div class="stats"></div>
    <nav>${Object.entries(tabs).map(([k, v]) => `<button data-tab="${k}">${v}</button>`).join('')}</nav>
    <input id="search" type="search" placeholder="🔍 Search">
    <section id="list"><div class="loader"></div></section>
    <form id="send"></form>`
  if (teacher) $('#copy').onclick = async () => { await navigator.clipboard.writeText(room.code); toast('Class code copied') }
  document.querySelectorAll('nav button').forEach(b => b.onclick = () => { tab = b.dataset.tab; composer(); draw() })
  $('#search').oninput = draw
  composer()
  if (channel) db.removeChannel(channel)
  channel = db.channel(room.id)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'posts', filter: `class_id=eq.${room.id}` },
      ({ new: p }) => { if (p.author_id !== uid) toast(`New ${p.kind}`); load() })
    .subscribe()
  load()
}

async function load() {
  const id = room.id
  const data = ok(await db.from('posts')
    .select('*, profiles!posts_author_id_fkey(name), submissions(link, student_id, profiles(name))')
    .eq('class_id', id).order('created_at'))
  if (id !== room?.id) return
  posts = data
  draw()
}

function composer() {
  const f = $('#send')
  const show = tab === 'chat' || room.teacher_id === uid
  f.hidden = !show
  f.innerHTML = !show ? '' : `
    ${tab === 'chat' ? ['👍', '🙏', '🎉'].map(x => `<button type="button" class="emoji">${x}</button>`).join('') : ''}
    <input name="body" placeholder="${tab === 'chat' ? 'Message' : 'New ' + tab}" required>
    ${tab === 'assignment' ? '<input name="due" type="date">' : ''}
    <button>Send ➤</button>`
  f.querySelectorAll('.emoji').forEach(b => b.onclick = () => f.body.value += b.textContent)
  f.onsubmit = async e => {
    const v = form(e)
    ok(await db.from('posts').insert({ body: v.body, due: v.due || null, kind: tab, class_id: room.id }))
    f.reset()
    load()
  }
}

function dueText(d) {
  const days = Math.ceil((new Date(d + 'T23:59:59') - Date.now()) / 864e5) - 1
  return days < 0 ? '⛔ Overdue' : days === 0 ? '🔥 Due today' : `⏳ ${days} days left`
}

function draw() {
  const q = $('#search').value.toLowerCase()
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab))
  $('.stats').innerHTML = Object.entries(tabs).map(([k, v]) =>
    `<div><b>${posts.filter(p => p.kind === k).length}</b>${v}</div>`).join('')
  const list = posts.filter(p => p.kind === tab && p.body.toLowerCase().includes(q))
  if (tab !== 'chat') list.reverse()
  $('#list').innerHTML = list.map((p, i) => {
    const subs = (p.submissions || []).map(s =>
      `<a href="${/^https?:/i.test(s.link) ? esc(s.link) : '#'}" target="_blank" rel="noreferrer">✅ ${esc(s.profiles?.name)}</a>`).join('')
    const canSubmit = tab === 'assignment' && room.teacher_id !== uid && !p.submissions?.length
    return `<article class="${p.kind} ${p.author_id === uid ? 'mine' : ''}" style="animation-delay:${Math.min(i * 60, 600)}ms">
      <small>${esc(p.profiles?.name)} · ${new Date(p.created_at).toLocaleString()}</small>
      <p>${esc(p.body)}</p>
      ${p.due ? `<span class="badge">${dueText(p.due)}</span>` : ''} ${subs}
      ${canSubmit ? `<form class="submit" data-id="${p.id}"><input name="link" type="url" placeholder="Drive or GitHub link" required><button>Submit</button></form>` : ''}
    </article>`
  }).join('') || '<div class="empty"><span>🫥</span><p>Nothing here yet.</p></div>'
  document.querySelectorAll('.submit').forEach(f => f.onsubmit = async e => {
    const { link } = form(e)
    ok(await db.from('submissions').insert({ post_id: +f.dataset.id, link }))
    confetti()
    load()
  })
}

$('#theme').onclick = () => localStorage.theme = document.body.classList.toggle('dark') ? 'dark' : ''
document.body.classList.toggle('dark', localStorage.theme === 'dark')

db.auth.onAuthStateChange((_, session) => setTimeout(() => {
  const id = session?.user.id ?? null
  if (id === uid) return
  uid = id
  room = null
  if (channel) db.removeChannel(channel)
  id ? home() : authView()
}))