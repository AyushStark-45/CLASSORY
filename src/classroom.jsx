import { useEffect, useState } from 'react'
import { db, check, values } from './supabase'

const tabs = { notice: 'Notices', assignment: 'Assignments', chat: 'Chat' }

export default function Classroom({ room, me }) {
  const [tab, setTab] = useState('notice')
  const [posts, setPosts] = useState([])
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const teacher = room.teacher_id === me.id

  const load = async () => setPosts(check(await db.from('posts')
    .select('*, profiles!posts_author_id_fkey(name), submissions(link, student_id, profiles(name))')
    .eq('class_id', room.id)
    .order('created_at')) || [])

  useEffect(() => {
    load()
    const channel = db.channel(room.id)
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'posts', filter: `class_id=eq.${room.id}` },
        load)
      .subscribe()
    return () => { db.removeChannel(channel) }
  }, [room.id])

  async function send(e) {
    const v = values(e), form = e.target
    setBusy(true)
    const { error } = await db.from('posts')
      .insert({ ...v, due: v.due || null, kind: tab, class_id: room.id })
    setBusy(false)
    if (error) return alert(error.message)
    form.reset()
    load()
  }

  async function submitWork(e, post_id) {
    const { link } = values(e)
    check(await db.from('submissions').insert({ post_id, link }))
    load()
  }

  async function copyCode() {
    await navigator.clipboard.writeText(room.code)
    setCopied(true)
  }

  const list = posts.filter(p => p.kind === tab)
  if (tab !== 'chat') list.reverse()

  const bubble = p => p.kind !== 'chat' ? undefined : {
    width: 'fit-content',
    maxWidth: '80%',
    marginLeft: p.author_id === me.id ? 'auto' : 0,
    background: p.author_id === me.id ? '#d9fdd3' : '#fff'
  }

  return (
    <>
      <h2>{room.name}</h2>
      {teacher &&
        <p>Class code: <b>{room.code}</b>{' '}
          <button onClick={copyCode}>{copied ? 'Copied' : 'Copy code'}</button>
        </p>}
      <nav>
        {Object.entries(tabs).map(([k, label]) =>
          <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{label}</button>)}
      </nav>

      {!list.length && <p>Nothing here yet.</p>}
      {list.map(p => (
        <article key={p.id} className={p.kind} style={bubble(p)}>
          <small>{p.profiles?.name}, {new Date(p.created_at).toLocaleString()}{p.due && `, due ${p.due}`}</small>
          <p>{p.body}</p>
          {p.kind === 'assignment' && p.submissions?.map(s =>
            <a key={s.student_id} href={/^https?:/i.test(s.link) ? s.link : undefined} target="_blank" rel="noreferrer">
              {s.profiles?.name}: submitted work
            </a>)}
          {p.kind === 'assignment' && !teacher && !p.submissions?.length &&
            <form className="row" onSubmit={e => submitWork(e, p.id)}>
              <input name="link" type="url" placeholder="Drive or GitHub link" required />
              <button>Submit</button>
            </form>}
        </article>
      ))}

      {(teacher || tab === 'chat') &&
        <form key={tab} className="row" onSubmit={send}>
          <input name="body" placeholder={tab === 'chat' ? 'Message' : `New ${tab}`} required />
          {tab === 'assignment' && <input name="due" type="date" />}
          <button disabled={busy}>{tab === 'chat' ? 'Send' : 'Post'}</button>
        </form>}
    </>
  )
}