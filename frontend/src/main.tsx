import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ArrowDownToLine, ArrowRight, CalendarDays, CheckSquare, ChevronRight, CircleAlert, ClipboardList, FileText, Gavel, LayoutDashboard, Plus, Search, Sparkles, Upload, UserRound, X } from 'lucide-react'
import { api, apiRoot, decisionStates, taskStates } from './api'
import type { Cited, Decision, Draft, Meeting, Task, Utterance } from './api'
import { Badge, Button } from './ui'
import './style.css'

const nav = [
  {path:'/', label:'工作台', Icon:LayoutDashboard},
  {path:'/meetings/new', label:'新建会议', Icon:Plus},
  {path:'/tasks', label:'任务看板', Icon:CheckSquare},
  {path:'/decisions', label:'决策记录', Icon:Gavel},
]
const meetingLink = (m: Meeting) => '/meetings/' + m.id
const errorMessage = (error: unknown) => error instanceof Error ? error.message : '操作失败'

function Heading({title, subtitle, action}: {title:string; subtitle?:string; action?:ReactNode}) {
  return <div className="heading"><div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>{action}</div>
}

function Transcript({rows}: {rows:Utterance[]}) {
  return <div className="transcript">{rows.map(row => <div key={row.id} className="utterance">
    <time>{row.timestamp || '—'}</time><div><strong>{row.speaker || '未标记说话人'}</strong><p>{row.text}</p></div>
  </div>)}</div>
}

function App() {
  const [meetings,setMeetings] = useState<Meeting[]>([])
  const [loading,setLoading] = useState(true)
  const [error,setError] = useState('')
  const [query,setQuery] = useState('')
  const [evidence,setEvidence] = useState<{meeting:Meeting; item:Cited} | null>(null)
  const location = useLocation()
  const label = nav.find(x => x.path === location.pathname)?.label || '会议纪要'
  function remember(meeting:Meeting) {
    setMeetings(previous => [meeting, ...previous.filter(m => m.id !== meeting.id)])
  }
  async function load() {
    setLoading(true)
    setError('')
    try { setMeetings(await api<Meeting[]>('/meetings')) }
    catch (err) { setError(errorMessage(err)) }
    finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [])
  useEffect(() => { setQuery(''); setEvidence(null) }, [location.pathname])
  useEffect(() => {
    function close(event: KeyboardEvent) { if (event.key === 'Escape') setEvidence(null) }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [])
  const show = (meeting:Meeting, item:Cited) => setEvidence({meeting,item})
  const search = query.trim().toLowerCase()
  const results = search ? meetings.filter(m => [m.title, ...(m.result?.tasks ?? []).map(t => t.text), ...(m.result?.decisions ?? []).map(d => d.text)].some(text => text.toLowerCase().includes(search))) : []

  return <div className="shell">
    <aside className="sidebar">
      <Link to="/" className="brand"><span className="brand-icon"><ClipboardList size={19}/></span>会后行动台</Link>
      <div className="nav-label">工作区</div>
      <nav>{nav.map(({path,label,Icon}) => <NavLink key={path} to={path} end={path === '/'}><Icon size={17}/>{label}</NavLink>)}</nav>
    </aside>
    <div className="workspace">
      <header className="topbar"><span className="breadcrumb">工作区 <ChevronRight size={14}/> <strong>{label}</strong></span>
        <div className="header-actions">
          <div className="search"><Search size={16}/><input aria-label="全局搜索" placeholder="搜索会议、待办或决策…" value={query} onChange={e => setQuery(e.target.value)}/>
            {search && <div className="search-results">{results.length ? results.map(m => <Link key={m.id} to={meetingLink(m)} onClick={() => setQuery('')}>{m.title}</Link>) : <p>没有匹配结果</p>}</div>}
          </div>
          <Button asChild variant="primary"><Link to="/meetings/new"><Plus size={17}/>新建会议</Link></Button>
        </div>
      </header>
      <main>
        {loading ? <p role="status">正在加载会议…</p> : error ? <div className="error" role="alert">{error} <Button onClick={() => void load()}>重试</Button></div> : <Routes>
          <Route path="/" element={<Dashboard meetings={meetings} show={show}/>}/>
          <Route path="/meetings/new" element={<NewMeeting remember={remember}/>}/>
          <Route path="/meetings/:id" element={<Detail meetings={meetings} remember={remember} show={show}/>}/>
          <Route path="/tasks" element={<Board meetings={meetings} remember={remember} show={show}/>}/>
          <Route path="/decisions" element={<Decisions meetings={meetings} remember={remember} show={show}/>}/>
          <Route path="*" element={<Heading title="页面不存在" action={<Link to="/">回到工作台</Link>}/>}/>
        </Routes>}
      </main>
    </div>
    {evidence && <div className="overlay" onClick={() => setEvidence(null)}>
      <section className="drawer" role="dialog" aria-modal="true" aria-label="原文证据" onClick={e => e.stopPropagation()}>
        <div className="section-title"><h2>原文证据</h2><Button autoFocus aria-label="关闭" onClick={() => setEvidence(null)}><X size={18}/></Button></div>
        <p>{evidence.item.text}</p>
        <Transcript rows={evidence.meeting.utterances.filter(row => evidence.item.sources.includes(row.id))}/>
        <Link className="text-link" to={meetingLink(evidence.meeting) + '?tab=原文'} onClick={() => setEvidence(null)}>查看完整转写 <ArrowRight size={15}/></Link>
      </section>
    </div>}
  </div>
}

type Show = (meeting:Meeting, item:Cited) => void
type Remember = (meeting:Meeting) => void
const allTasks = (meetings:Meeting[]) => meetings.flatMap(meeting => (meeting.result?.tasks ?? []).map(task => ({meeting,task})))

function Dashboard({meetings,show}: {meetings:Meeting[]; show:Show}) {
  const tasks = allTasks(meetings)
  const riskTasks = tasks.filter(({task}) => task.risks.length && task.status !== '已完成')
  const stats = [
    {label:'会议总数', value:meetings.length, Icon:FileText, tone:'purple'},
    {label:'待办总数', value:tasks.length, Icon:CheckSquare, tone:'green'},
    {label:'待认领任务', value:tasks.filter(x => !x.task.owner).length, Icon:UserRound, tone:'orange'},
    {label:'缺少截止时间', value:tasks.filter(x => !x.task.due).length, Icon:CalendarDays, tone:'pink'},
  ]
  const recent = [...meetings].sort((a,b) => (b.date ?? '').localeCompare(a.date ?? ''))
  return <>
    <Heading title="会后行动工作台" subtitle="集中查看会议纪要、行动项和待确认风险。"/>
    <div className="stats">{stats.map(({label,value,Icon,tone}) => <div className={`stat tint-${tone}`} key={label}>
      <span className="stat-icon"><Icon size={19}/></span><span>{label}</span><strong>{value}</strong>
    </div>)}</div>
    <section className="panel">
      <div className="section-title"><h2>最近会议纪要</h2><Badge>{meetings.length} 场会议</Badge></div>
      {recent.length ? recent.map(m => <Link key={m.id} to={meetingLink(m)} className="meeting-row">
        <span className="file-icon"><FileText size={19}/></span><div className="grow"><strong>{m.title}</strong><small>{m.date || '日期未填写'} · {m.utterances.length} 条发言</small></div>
        <Badge tone="purple">{m.kind}</Badge><Badge tone={m.result ? 'green' : 'orange'}>{m.result ? '已生成' : '待分析'}</Badge><ChevronRight size={17}/>
      </Link>) : <p className="empty">还没有会议纪要</p>}
    </section>
    <section className="panel">
      <div className="section-title"><h2>待人工确认风险项</h2><Link to="/tasks" className="text-link">查看任务看板 <ArrowRight size={15}/></Link></div>
      {riskTasks.length ? riskTasks.slice(0,6).map(({meeting,task}) => <div className="meeting-row" key={meeting.id+task.id}>
        <span className="file-icon warning"><CircleAlert size={19}/></span><div className="grow"><strong>{task.text}</strong><small>{meeting.title}</small></div>
        <div className="badges">{task.risks.map(r => <Badge key={r} tone="orange">{r}</Badge>)}</div>
        <Button variant="ghost" onClick={() => show(meeting,task)}>查看证据</Button>
      </div>) : <p className="empty">暂无待确认风险</p>}
    </section>
  </>
}

function NewMeeting({remember}: {remember:Remember}) {
  const navigate = useNavigate()
  const [title,setTitle] = useState('')
  const [day,setDay] = useState('')
  const [kind,setKind] = useState('其他')
  const [text,setText] = useState('')
  const [mode,setMode] = useState('粘贴文本')
  const [drafts,setDrafts] = useState<Draft[]>([])
  const [rows,setRows] = useState<Utterance[]>([])
  const [selected,setSelected] = useState(0)
  const [busy,setBusy] = useState('')
  const [error,setError] = useState('')
  function apply(draft:Draft) {
    setTitle(draft.title)
    setDay(draft.date || '')
    setKind(draft.kind)
    setRows(draft.utterances)
  }
  async function preview(file?:File) {
    setBusy('正在解析转写…')
    setError('')
    setRows([])
    setDrafts([])
    try {
      if (file) {
        const form = new FormData()
        form.set('file',file)
        const parsed = await api<Draft[]>('/parse/file','POST',form)
        setDrafts(parsed)
        setSelected(0)
        apply(parsed[0])
      } else setRows(await api<Utterance[]>('/parse/text','POST',{text}))
    } catch(err) { setError(errorMessage(err)) }
    finally { setBusy('') }
  }
  async function submit(event:FormEvent) {
    event.preventDefault()
    setError('')
    setBusy('正在保存会议…')
    try {
      const meeting = await api<Meeting & {duplicate?:boolean}>('/meetings','POST',{title:title.trim(), date:day || null, kind, utterances:rows})
      remember(meeting)
      navigate(meetingLink(meeting), {state:{startAnalysis:!meeting.result,duplicate:meeting.duplicate}})
    } catch(err) { setError(errorMessage(err)) }
    finally { setBusy('') }
  }
  return <>
    <Heading title="新建会议" subtitle="填写会议信息，导入转写并生成会议纪要。"/>
    <form className="form-grid" onSubmit={submit}>
      <div className="panel form-panel"><h2>会议信息</h2>
        <label>会议标题<input required maxLength={200} value={title} onChange={e => setTitle(e.target.value)} placeholder="输入会议标题"/></label>
        <label>会议日期<input type="date" value={day} onChange={e => setDay(e.target.value)}/></label>
        <label>会议类型<select value={kind} onChange={e => setKind(e.target.value)}>{['其他','产品评审','周会','客户复盘'].map(k => <option key={k}>{k}</option>)}</select></label>
      </div>
      <div className="panel form-panel"><h2>会议转写</h2>
        <div className="tabs">{['粘贴文本','上传文件'].map(tab => <Button type="button" key={tab} variant={mode===tab?'primary':'ghost'} disabled={!!busy} onClick={() => {setMode(tab);setRows([]);setDrafts([])}}>{tab}</Button>)}</div>
        {mode === '粘贴文本' ? <>
          <textarea aria-label="会议转写文本" rows={8} placeholder="[00:00] 张敏：今天主要讨论上线计划。" value={text} onChange={e => {setText(e.target.value);setRows([])}}/>
          <Button type="button" disabled={!!busy || !text.trim()} onClick={() => void preview()}>解析预览</Button>
        </> : <label className="upload"><Upload size={22}/>上传 TXT、MD 或 XLSX
          <input type="file" accept=".txt,.md,.xlsx" disabled={!!busy} onChange={e => {const file=e.target.files?.[0];e.target.value='';if(file) void preview(file)}}/>
        </label>}
        {drafts.length > 1 && <label>选择工作簿中的会议<select value={selected} onChange={e => {const i=Number(e.target.value);setSelected(i);apply(drafts[i])}}>{drafts.map((d,i) => <option key={i} value={i}>{d.title}</option>)}</select></label>}
        {!!rows.length && <details open><summary>转写预览 · {rows.length} 条发言</summary><Transcript rows={rows}/></details>}
      </div>
      <div className="form-footer">{error && <p className="error" role="alert">{error}</p>}{busy && <p role="status">{busy}</p>}
        <Button variant="primary" disabled={!!busy || !rows.length || !title.trim()}><Sparkles size={16}/>生成纪要</Button>
      </div>
    </form>
  </>
}

function Detail({meetings,remember,show}: {meetings:Meeting[];remember:Remember;show:Show}) {
  const {id} = useParams()
  const location = useLocation()
  const meeting = meetings.find(m => m.id === id)
  if (!meeting) return <Heading title="会议不存在"/>
  return <MeetingDetail key={meeting.id} meeting={meeting} remember={remember} show={show} auto={!!location.state?.startAnalysis}/>
}

function MeetingDetail({meeting,remember,show,auto}: {meeting:Meeting;remember:Remember;show:Show;auto:boolean}) {
  const location = useLocation()
  const navigate = useNavigate()
  const tab = new URLSearchParams(location.search).get('tab') || '摘要'
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const result = meeting.result
  async function generate() {
    setBusy(true)
    setError('')
    try { remember(await api<Meeting>(meetingLink(meeting)+'/analyze','POST')) }
    catch(err) {setError(errorMessage(err))}
    finally {setBusy(false)}
  }
  useEffect(() => {
    if (auto && !result) {
      navigate(location.pathname + location.search, {replace:true, state:{duplicate:location.state?.duplicate}})
      void generate()
    }
  }, [])
  return <>
    <Heading title={meeting.title} subtitle={[meeting.date,meeting.kind,`${meeting.utterances.length} 条发言`,result?.mode].filter(Boolean).join(' · ')}
      action={result ? <Button asChild><a href={apiRoot+meetingLink(meeting)+'/export'}><ArrowDownToLine size={16}/>导出 Markdown</a></Button> : <Button variant="primary" onClick={() => void generate()} disabled={busy}><Sparkles size={16}/>生成纪要</Button>}/>
    {location.state?.duplicate && <div className="panel notice" role="status">这场会议已存在，已打开原记录。</div>}
    {busy && <div className="panel notice" role="status">正在分析会议转写并校验证据…</div>}
    {error && <div className="error" role="alert">{error}</div>}
    <div className="tabs detail-tabs">{['摘要','决策','待办','风险','原文'].map(name => <NavLink key={name} to={'?tab='+name} className={tab===name?'selected':''}>{name}</NavLink>)}</div>
    {tab === '原文' ? <section className="panel"><div className="section-title"><h2>完整转写</h2></div><Transcript rows={meeting.utterances}/></section> :
      !result ? <div className="panel empty">会议转写已保存，等待生成纪要。</div> :
      tab === '摘要' ? <section className="panel form-panel"><h2>会议摘要</h2><p>{result.summary}</p><h2>会议议题</h2>{result.topics.map(t => <div className="compact-row" key={t.id}>{t.text}<Button variant="ghost" onClick={() => show(meeting,t)}>查看原文</Button></div>)}</section> :
      tab === '决策' ? <>
        {(['已达成决策', '仍在讨论 / 提议', '否决 / 被替代'] as const).map((label, index) => {
          const statuses = [['已决定'], ['讨论中', '提议'], ['否决', '被替代']]
          const items = result.decisions.filter(item => statuses[index].includes(item.status))
          return <section key={label} aria-label={label} className="item-list mb-5">
            <h2 className="mb-2">{label}</h2>
            {items.length ? items.map(item => <DecisionCard key={item.id} meeting={meeting} item={item} remember={remember} show={show}/>) : <p className="empty">暂无记录</p>}
          </section>
        })}
      </> :
      <div className="item-list">{result.tasks.filter(t => tab !== '风险' || t.risks.length).map(task => <TaskCard key={task.id} meeting={meeting} task={task} remember={remember} show={show}/>)}
      {!result.tasks.some(t => tab !== '风险' || t.risks.length) && <p className="empty">{tab === '风险' ? '暂无风险' : '暂无待办'}</p>}</div>}
  </>
}

function TaskCard({meeting,task,remember,show}: {meeting:Meeting;task:Task;remember:Remember;show:Show}) {
  const [editing,setEditing] = useState(false)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  async function save(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fields = new FormData(e.currentTarget)
    setBusy(true)
    setError('')
    try {
      remember(await api<Meeting>(meetingLink(meeting)+`/tasks/${task.id}`,'PATCH',{
        text:fields.get('text'),owner:fields.get('owner') || null,due:fields.get('due') || null,status:fields.get('status'),
      }))
      setEditing(false)
    } catch(err) {setError(errorMessage(err))}
    finally {setBusy(false)}
  }
  return <article className="panel item">
    <div className="badges"><Badge tone={task.status==='已完成'?'green':'purple'}>{task.status}</Badge>{task.risks.map(r => <Badge key={r} tone="orange">{r}</Badge>)}</div>
    <h3>{task.text}</h3><Link className="source-link" to={meetingLink(meeting)}>{meeting.title}</Link>
    <p className="task-meta"><span><UserRound size={15}/>{task.owner || '待认领'}</span><span><CalendarDays size={15}/>{task.due || task.deadline || '期限待确认'}</span></p>
    <small>来源时间戳：{meeting.utterances.filter(row => task.sources.includes(row.id)).map(row => row.timestamp || '未标记').join('、')}</small>
    <small>{task.commitment === '明确承诺' ? '口头承诺 · 明确' : task.commitment}{task.due && task.deadline ? ' · 原始期限：'+task.deadline : ''}</small>
    <div className="item-actions"><Button variant="ghost" onClick={() => show(meeting,task)}>查看原文</Button><Button variant="ghost" onClick={() => setEditing(x => !x)}>{editing?'取消':'编辑任务'}</Button></div>
    {editing && <form className="edit-form" onSubmit={save}>
      <label>事项<input name="text" defaultValue={task.text} required/></label>
      <label>负责人<input name="owner" defaultValue={task.owner ?? ''}/></label>
      <label>截止时间<input name="due" type="date" defaultValue={task.due ?? ''}/></label>
      <label>状态<select name="status" defaultValue={task.status}>{taskStates.map(s => <option key={s}>{s}</option>)}</select></label>
      {error && <p role="alert" className="error">{error}</p>}<Button variant="primary" disabled={busy}>保存</Button>
    </form>}
  </article>
}

function DecisionCard({meeting,item,remember,show}: {meeting:Meeting;item:Decision;remember:Remember;show:Show}) {
  const [editing,setEditing] = useState(false)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  async function save(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fields = new FormData(e.currentTarget)
    setBusy(true)
    setError('')
    try { remember(await api<Meeting>(meetingLink(meeting)+`/decisions/${item.id}`,'PATCH',Object.fromEntries(fields)));setEditing(false) }
    catch(err) {setError(errorMessage(err))}
    finally {setBusy(false)}
  }
  return <article className="panel item">
    <Badge tone={item.status === '已决定' ? 'green' : 'purple'}>{item.status}</Badge><h3>{item.text}</h3>
    <Link className="source-link" to={meetingLink(meeting)}>{meeting.title}</Link>
    <div className="item-actions"><Button variant="ghost" onClick={() => show(meeting,item)}>查看原文</Button><Button variant="ghost" onClick={() => setEditing(x => !x)}>{editing?'取消':'编辑决策'}</Button></div>
    {editing && <form className="edit-form" onSubmit={save}>
      <label>决策内容<input name="text" defaultValue={item.text} required/></label>
      <label>状态<select name="status" defaultValue={item.status}>{decisionStates.map(s => <option key={s}>{s}</option>)}</select></label>
      {error && <p role="alert" className="error">{error}</p>}<Button variant="primary" disabled={busy}>保存</Button>
    </form>}
  </article>
}

function Board({meetings,remember,show}: {meetings:Meeting[];remember:Remember;show:Show}) {
  const [owner,setOwner] = useState('')
  const tasks = allTasks(meetings)
  const owners = [...new Set(tasks.flatMap(({task}) => task.owner ? [task.owner] : []))].sort()
  return <>
    <Heading title="任务看板" subtitle="跟踪会议行动项与交付进度。" action={<select aria-label="筛选负责人" value={owner} onChange={e => setOwner(e.target.value)}><option value="">全部负责人</option>{owners.map(o => <option key={o}>{o}</option>)}</select>}/>
    <div className="board">{taskStates.map((status,index) => {
      const matches=tasks.filter(({task}) => task.status===status && (!owner || task.owner===owner))
      return <section className="board-column" key={status}><h2><span className={`dot dot-${index}`}/>{status}<Badge>{matches.length}</Badge></h2>
        {matches.length ? matches.map(({meeting,task}) => <TaskCard key={meeting.id+task.id} meeting={meeting} task={task} remember={remember} show={show}/>) : <p className="empty">暂无任务</p>}
      </section>
    })}</div>
  </>
}

function Decisions({meetings,remember,show}: {meetings:Meeting[];remember:Remember;show:Show}) {
  const [status,setStatus] = useState('全部')
  const items=meetings.flatMap(meeting => (meeting.result?.decisions ?? []).filter(item => status==='全部' || item.status===status).map(item => ({meeting,item})))
  return <>
    <Heading title="决策记录" subtitle="回看会议结论与仍在讨论的问题。"/>
    <div className="tabs detail-tabs">{['全部',...decisionStates].map(s => <Button key={s} variant={s===status?'primary':'ghost'} onClick={() => setStatus(s)}>{s}</Button>)}</div>
    <div className="item-list">{items.length ? items.map(({meeting,item}) => <DecisionCard key={meeting.id+item.id} meeting={meeting} item={item} remember={remember} show={show}/>) : <p className="empty">暂无符合条件的决策</p>}</div>
  </>
}

createRoot(document.getElementById('root')!).render(<BrowserRouter><App/></BrowserRouter>)
