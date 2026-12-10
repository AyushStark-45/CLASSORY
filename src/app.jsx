import { useEffect, useState } from 'react'
import { db, check, values } from './supabase'
import Classroom from './classroom.jsx'

function Auth() {
  const [signup, setSignup] = useState(false)
  async function submit(e) {
    const { email, password, name, role } = values(e)
    check(signup
      ? await db.auth.signUp({ email, password, options: { data: { name, role } } })
      : await db.auth.signInWithPassword({ email, password }))
  }
  return (
    <form className="auth" onSubmit={submit}>
      <h1>Classory</h1>
      <p>Everything your class needs, in one place.</p>
      {signup && <>
        <input name="name" placeholder="Your name" required />
        <select name="role">
          <option value="student">Student</option>
          <option value="teacher">Teacher</option>
        </select>
      </>}
      <input name="email" type="email" placeholder="Email" required />
      <input name="password" type="password" placeholder="Password (6+ characters)" minLength="6" required />
      <button>{signup ? 'Create account' : 'Log in'}</button>
      <button type="button" className="link" onClick={() => setSignup(!signup)}>
        {signup ? 'I already have an account' : 'Create a new account'}
      </button>
    </form>
  )
}

function Home({ userId }) {
  const [me, setMe] = useState()
  const [classes, setClasses] = useState([])
  const [open, setOpen] = useState()
  const load = async () => setClasses(check(await db.from('classes').select().order('name')) || [])

  useEffect(() => {
    db.from('profiles').select().eq('id', userId).single().then(r => setMe(check(r)))
    load()
  }, [userId])

  async function add(e) {
    const v = values(e), form = e.target
    check(me.role === 'teacher'
      ? await db.from('classes').insert(v)
      : await db.rpc('join_class', { join_code: v.code }))
    form.reset()
    load()
  }

  if (!me) return <p>Loading…</p>
  return (
    <div className="layout">
      <aside>
        <h2>Classory</h2>
        <p>{me.name} ({me.role})</p>
        {classes.map(c =>
          <button key={c.id} className={open?.id === c.id ? 'active' : ''} onClick={() => setOpen(c)}>
            {c.name}<small>{c.university}</small>
          </button>)}
        <form onSubmit={add}>
          {me.role === 'teacher'
            ? <>
                <input name="name" placeholder="Class name" required />
                <input name="university" placeholder="University" required />
                <button>Create class</button>
              </>
            : <>
                <input name="code" placeholder="Class code" required />
                <button>Join class</button>
              </>}
        </form>
        <button className="link" onClick={() => db.auth.signOut()}>Log out</button>
      </aside>
      <main>
        {open
          ? <Classroom key={open.id} room={open} me={me} />
          : <p>Pick a class, or {me.role === 'teacher' ? 'create' : 'join'} one.</p>}
      </main>
    </div>
  )
}

export default function App() {
  const [session, setSession] = useState(null)
  useEffect(() => {
    const { data } = db.auth.onAuthStateChange((_, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  return session ? <Home key={session.user.id} userId={session.user.id} /> : <Auth />
}