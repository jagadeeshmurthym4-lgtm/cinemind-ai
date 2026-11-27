import { useEffect, useMemo, useState } from 'react'
import {
  Activity, ArrowRight, Bot, ChevronDown, Clapperboard, Copy, FileText, Film,
  GitCompareArrows, LayoutDashboard, Library, Menu, MessageSquare, Plus, Search,
  Pencil, Settings, Sparkles, Trash2, Upload, Users, WandSparkles, X, BookOpen, Brain, Route,
  Target, PanelLeft, House
} from 'lucide-react'
import './App.css'
import ScreenplayEditor from './editor/ScreenplayEditor'
import type { ScreenplayBlock } from './editor/types'
import CharacterStudio from './characters/CharacterStudio'
import StoryIntelligence from './story/StoryIntelligence'
import SceneDoctorStudio from './scene/SceneDoctor'
import AIWriter from './writer/AIWriter'
import { GuidePanel, HelpCentre, HelpTip, WelcomeGuide } from './components/Guidance'


type Page = 'Dashboard' | 'New Script Analysis' | 'My Screenplays' | 'Scene Doctor' |
  'Sequence Architect' | 'Character Intelligence' | 'Dialogue Doctor' | 'Plot Hole Detector' |
  'Climax Architect' | 'AI Screenplay Generator' | 'Script Comparison' | 'Professional Editor' | 'Character Studio' | 'Story Intelligence' | 'Scene Doctor Studio' | 'AI Writer' | 'Settings' | 'Help'

const primaryNav: { label: string; target: Page; icon: typeof LayoutDashboard }[] = [
  { label: 'Home', target: 'Dashboard', icon: House },
  { label: 'My Screenplays', target: 'My Screenplays', icon: Library },
  { label: 'Create Screenplay', target: 'AI Writer', icon: WandSparkles },
  { label: 'Analyse Screenplay', target: 'New Script Analysis', icon: Sparkles },
]

const toolNav: { label: string; target: Page; icon: typeof LayoutDashboard }[] = [
  { label: 'Scene Doctor', target: 'Scene Doctor', icon: Clapperboard },
  { label: 'Scene Doctor Studio', target: 'Scene Doctor Studio', icon: Clapperboard },
  { label: 'Sequence Architect', target: 'Sequence Architect', icon: Route },
  { label: 'Character Intelligence', target: 'Character Intelligence', icon: Users },
  { label: 'Character Studio', target: 'Character Studio', icon: Users },
  { label: 'Dialogue Doctor', target: 'Dialogue Doctor', icon: MessageSquare },
  { label: 'Plot Hole Detector', target: 'Plot Hole Detector', icon: Target },
  { label: 'Climax Architect', target: 'Climax Architect', icon: Brain },
  { label: 'AI Screenplay Generator', target: 'AI Screenplay Generator', icon: Bot },
  { label: 'Script Comparison', target: 'Script Comparison', icon: GitCompareArrows },
  { label: 'Story Intelligence', target: 'Story Intelligence', icon: Activity },
  { label: 'Professional Editor', target: 'Professional Editor', icon: FileText },
  { label: 'Settings', target: 'Settings', icon: Settings },
]

export default function App() {
  const [page, setPage] = useState<Page>('Dashboard')
  const [welcomeOpen, setWelcomeOpen] = useState(() => {
    try { return localStorage.getItem('cinemind-welcome-guide') !== 'completed' }
    catch { return true }
  })
  const [mobileOpen, setMobileOpen] = useState(false)
  const [toolsOpen, setToolsOpen] = useState(false)
  const [scriptText, setScriptText] = useState('')
  const [title, setTitle] = useState('')
  const [genre, setGenre] = useState('Drama')
  const [tone, setTone] = useState('Cinematic')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<any>(null)
  const [error, setError] = useState('')
  const [draftDirty, setDraftDirty] = useState(false)
  const [saveStatus, setSaveStatus] = useState('')
  const [currentScreenplayId, setCurrentScreenplayId] = useState<number | null>(null)
  const [currentSavedAt, setCurrentSavedAt] = useState('')
  const [documentInfo, setDocumentInfo] = useState<any>(null)
  const [editorBlocks, setEditorBlocks] = useState<ScreenplayBlock[]>([])
  const [selectedSceneReference, setSelectedSceneReference] = useState('')
  const [selectedSceneText, setSelectedSceneText] = useState('')
  const [screenplayOpenError, setScreenplayOpenError] = useState('')

  useEffect(() => { document.title = `${page} — CineMind AI` }, [page])
  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (!draftDirty) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [draftDirty])

  async function analyze() {
    if (!title.trim() || !scriptText.trim()) {
      setError('Add a screenplay title and paste screenplay text to begin.')
      return
    }
    setLoading(true); setError(''); setResult(null)
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          screenplay: scriptText,
          genre,
          tone,
          screenplay_id: currentScreenplayId,
        }),
      })
      if (!res.ok) throw new Error((await res.json()).detail || 'Analysis failed')
      setResult(await res.json())
    } catch (e: any) { setError(e.message || 'Could not reach the analysis service.') }
    finally { setLoading(false) }
  }

  async function uploadFile(file?: File) {
    if (!file) return
    setLoading(true); setError('')
    const data = new FormData(); data.append('file', file)
    try {
      const res = await fetch('/api/upload', { method: 'POST', body: data })
      if (!res.ok) throw new Error((await res.json()).detail || 'Upload failed')
      const uploaded = await res.json()
      setTitle(file.name.replace(/\.[^.]+$/, ''))
      setScriptText(uploaded.text)
      setDocumentInfo(uploaded)
      setEditorBlocks([])
      setDraftDirty(true)
      setSaveStatus('Uploaded; not saved')
    } catch (e: any) { setError(e.message) }
    finally { setLoading(false) }
  }

  async function saveScreenplay() {
    if (!title.trim() || !scriptText.trim()) {
      setError('Add a title and screenplay before saving.')
      return
    }
    try {
      const existing = currentScreenplayId
      const res = await fetch(existing ? `/api/screenplays/${existing}` : '/api/screenplays', {
        method: existing ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, screenplay: scriptText, genre, tone }),
      })
      if (!res.ok) throw new Error((await res.json()).detail || 'Could not save screenplay')
      const saved = await res.json()
      setCurrentScreenplayId(saved.id)
      setCurrentSavedAt(saved.updated_at)
      setEditorBlocks(Array.isArray(saved.editor_blocks) ? saved.editor_blocks : [])
      setError('')
      setDraftDirty(false)
      setSaveStatus('Draft saved')
      setPage('My Screenplays')
    } catch (e: any) { setError(e.message) }
  }

  const navigate = (target: Page) => { setPage(target); setMobileOpen(false); setError('') }
  const closeWelcome = () => {
    try { localStorage.setItem('cinemind-welcome-guide', 'completed') } catch { /* local storage can be unavailable */ }
    setWelcomeOpen(false)
  }

  async function openSavedScreenplay(id: number) {
    setScreenplayOpenError('')
    try {
      const res = await fetch(`/api/screenplays/${id}`, {})
      if (!res.ok) throw new Error('Could not open this screenplay.')
      const item = await res.json()
      setTitle(item.title)
      setScriptText(item.screenplay)
      setGenre(item.genre || 'Drama')
      setTone(item.tone || 'Cinematic')
      setCurrentScreenplayId(item.id)
      setCurrentSavedAt(item.updated_at || '')
      setEditorBlocks(Array.isArray(item.editor_blocks) ? item.editor_blocks : [])
      setDraftDirty(false)
      navigate('Professional Editor')
    } catch (e: any) {
      setScreenplayOpenError(e.message || 'Could not open this screenplay.')
      setMobileOpen(false)
      setPage('My Screenplays')
    }
  }

  function continueWriting(id?: number) {
    if (id) {
      void openSavedScreenplay(id)
      return
    }
    if (currentScreenplayId) navigate('Professional Editor')
    else navigate('My Screenplays')
  }


  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileOpen ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-mark"><Clapperboard size={20} /></div>
          <div><strong>CineMind</strong><span> AI</span></div>
          <button className="mobile-close" onClick={() => setMobileOpen(false)}><X size={18} /></button>
        </div>
        <nav>
          {primaryNav.map(({ label, target, icon: Icon }) => (
            <button key={label} className={page === target ? 'nav-item active' : 'nav-item'} onClick={() => navigate(target)}>
              <Icon size={18} /><span>{label}</span>
            </button>
          ))}
          <button className={`nav-item tools-toggle ${toolsOpen || toolNav.some((item) => item.target === page) ? 'active' : ''}`} onClick={() => setToolsOpen((open) => !open)} aria-expanded={toolsOpen}>
            <PanelLeft size={18} /><span>More Tools</span><ChevronDown size={15} className={toolsOpen ? 'chevron-open' : ''} />
          </button>
          {toolsOpen && <div className="tools-menu">
            {toolNav.map(({ label, target, icon: Icon }) => (
              <button key={label} className={page === target ? 'nav-item tool-item active' : 'nav-item tool-item'} onClick={() => navigate(target)}>
                <Icon size={16} /><span>{label}</span>
              </button>
            ))}
          </div>}
        </nav>
        <button className={`nav-item help-nav ${page === 'Help' ? 'active' : ''}`} onClick={() => navigate('Help')}><BookOpen size={18} /><span>Help & guides</span></button>
      </aside>
      {mobileOpen && <button className="overlay" aria-label="Close menu" onClick={() => setMobileOpen(false)} />}
      <main>
        <header className="topbar">
          <button className="menu-button" onClick={() => setMobileOpen(true)}><Menu size={20} /></button>
          <div className="breadcrumb">Workspace <span>/</span> <strong>{page === 'Dashboard' ? 'Home' : page === 'AI Writer' ? 'Create Screenplay' : page === 'New Script Analysis' ? 'Analyse Screenplay' : page}</strong></div>
          <div className="top-actions">
            <button className="icon-button" aria-label="Open welcome guide" onClick={() => setWelcomeOpen(true)}><BookOpen size={17} /></button>
            <button className="icon-button" aria-label="Search screenplays" onClick={() => navigate('My Screenplays')}><Search size={18} /></button>
            <button className="new-button" onClick={() => navigate('AI Writer')}><Plus size={17} /> Create screenplay</button>
          </div>
        </header>
        <div className="content">
          {page === 'Help' && <HelpCentre onCreate={() => navigate('AI Writer')} onAnalyse={() => navigate('New Script Analysis')} onOpenLibrary={() => navigate('My Screenplays')} onWelcome={() => setWelcomeOpen(true)} />}
          {page === 'Dashboard' && <Dashboard navigate={navigate} continueWriting={continueWriting} />}
          {page === 'New Script Analysis' && <AnalysisPage {...{ title, setTitle, genre, setGenre, tone, setTone, scriptText, setScriptText, analyze, uploadFile, saveScreenplay, loading, error, result, saveStatus, setDraftDirty, documentInfo }} />}
          {page === 'My Screenplays' && <ScriptLibrary navigate={navigate} openSaved={openSavedScreenplay} openError={screenplayOpenError} />}
          {page === 'Scene Doctor' && <ToolPage kind="Scene Doctor" tool="scene" icon={<Clapperboard />} initialText={scriptText} title={title} genre={genre} tone={tone} navigate={navigate} />}
          {page === 'Sequence Architect' && <ToolPage kind="Sequence Architect" tool="sequence" icon={<Activity />} initialText={scriptText} title={title} genre={genre} tone={tone} navigate={navigate} />}
          {page === 'Character Intelligence' && <ToolPage kind="Character Intelligence" tool="character" icon={<Users />} initialText={scriptText} title={title} genre={genre} tone={tone} navigate={navigate} />}
          {page === 'Dialogue Doctor' && <ToolPage kind="Dialogue Doctor" tool="dialogue" icon={<MessageSquare />} initialText={scriptText} title={title} genre={genre} tone={tone} navigate={navigate} />}
          {page === 'Plot Hole Detector' && <ToolPage kind="Plot Hole Detector" tool="plot" icon={<Activity />} initialText={scriptText} title={title} genre={genre} tone={tone} navigate={navigate} />}
          {page === 'Climax Architect' && <ToolPage kind="Climax Architect" tool="climax" icon={<WandSparkles />} initialText={scriptText} title={title} genre={genre} tone={tone} navigate={navigate} />}
          {page === 'AI Screenplay Generator' && <ToolPage kind="AI Screenplay Generator" tool="generator" icon={<Bot />} initialText={scriptText} title={title} genre={genre} tone={tone} navigate={navigate} />}
          {page === 'Script Comparison' && <ComparisonPage />}
          {page === 'Professional Editor' && <ScreenplayEditor
            screenplayId={currentScreenplayId}
            initialSavedAt={currentSavedAt}
            title={title}
            genre={genre}
            tone={tone}
            initialText={scriptText}
            initialBlocks={editorBlocks}
            onSaved={(saved) => {
              setCurrentScreenplayId(saved.id)
              setCurrentSavedAt(saved.updated_at || new Date().toISOString())
              setTitle(saved.title)
              setGenre(saved.genre)
              setTone(saved.tone)
              setScriptText(saved.screenplay)
              setEditorBlocks(Array.isArray(saved.editor_blocks) ? saved.editor_blocks : [])
              setDraftDirty(false)
            }}
            onExit={() => navigate('My Screenplays')}
            onAnalyzeScene={(sceneReference, sceneText) => {
              setSelectedSceneReference(sceneReference)
              setSelectedSceneText(sceneText)
              navigate('Scene Doctor Studio')
            }}
          />}
          {page === 'Character Studio' && <CharacterStudio screenplayId={currentScreenplayId} onOpenScreenplays={() => navigate('My Screenplays')} />}
          {page === 'Story Intelligence' && <StoryIntelligence screenplayId={currentScreenplayId} screenplayTitle={title} onOpenScreenplays={() => navigate('My Screenplays')} />}
          {page === 'Scene Doctor Studio' && <SceneDoctorStudio screenplayId={currentScreenplayId} screenplayTitle={title} initialSceneReference={selectedSceneReference} initialSceneText={selectedSceneText} onOpenScreenplays={() => navigate('My Screenplays')} />}
          {page === 'AI Writer' && <AIWriter
            screenplayId={currentScreenplayId}
            screenplayTitle={title}
            initialText={scriptText}
            initialBlocks={editorBlocks}
            initialGenre={genre}
            initialTone={tone}
            onDraftCreated={(saved) => {
              setCurrentScreenplayId(saved.id)
              setCurrentSavedAt(saved.updated_at || new Date().toISOString())
              setTitle(saved.title)
              setGenre(saved.genre)
              setTone(saved.tone)
              setScriptText(saved.screenplay)
              setEditorBlocks(Array.isArray(saved.editor_blocks) ? saved.editor_blocks : [])
              setDraftDirty(false)
            }}
            onInsertBlocks={(blocks, mode) => {
              const next = mode === 'append' ? [...editorBlocks, ...blocks] : blocks
              setEditorBlocks(next)
              setScriptText(next.map((block) => block.text.trim()).filter(Boolean).join('\n\n'))
              setDraftDirty(true)
              navigate('Professional Editor')
            }}
            onOpenScreenplay={() => navigate('Professional Editor')}
          />}
          {page === 'Settings' && <SettingsPage />}
        </div>
      </main>
      {welcomeOpen && <WelcomeGuide onClose={closeWelcome} onStart={() => { closeWelcome(); navigate('AI Writer') }} />}

    </div>
  )
}

function Dashboard({ navigate, continueWriting }: { navigate: (p: Page) => void; continueWriting: (id?: number) => void }) {
  const [dashboard, setDashboard] = useState<any>(null)
  const [dashboardError, setDashboardError] = useState('')
  const [dashboardLoading, setDashboardLoading] = useState(true)
  useEffect(() => {
    fetch('/api/dashboard', {}).then(async (res) => {
      if (!res.ok) throw new Error('Could not load dashboard data.')
      setDashboard(await res.json())
    }).catch((e) => setDashboardError(e.message)).finally(() => setDashboardLoading(false))
  }, [])
  const recent = dashboard?.recent_screenplays || []
  return <div className="page">
    <div className="page-heading"><div><p className="eyebrow">CINEMIND AI</p><h1>What do you want to do today?</h1><p>Choose a task to get started. Your screenplay is always yours to change.</p></div></div>
    <GuidePanel title="A good place to start" >Create a screenplay from an idea, continue your latest draft, or analyse a screenplay you already have.</GuidePanel>
    <div className="quick-actions">
      <button className="quick-action featured" onClick={() => navigate('AI Writer')}><div className="quick-action-icon"><WandSparkles size={19} /></div><div><strong>Create a new screenplay</strong><span>Start with a story idea and build it one step at a time.</span></div><ArrowRight size={16} /></button>
      <button className="quick-action" onClick={() => continueWriting(recent[0]?.id)}><div className="quick-action-icon"><FileText size={19} /></div><div><strong>Continue writing</strong><span>{recent[0] ? `Open ${recent[0].title} in the screenplay editor.` : 'Open one of your saved screenplays.'}</span></div><ArrowRight size={16} /></button>
      <button className="quick-action" onClick={() => navigate('New Script Analysis')}><div className="quick-action-icon"><Sparkles size={19} /></div><div><strong>Analyse an existing screenplay</strong><span>Get clear, evidence-based feedback on your story.</span></div><ArrowRight size={16} /></button>
    </div>
    <section className="workflow-guide panel">
      <div className="panel-heading"><div><p className="eyebrow">HOW IT WORKS</p><h2>From idea to finished screenplay</h2></div><BookOpen size={18} /></div>
      <div className="workflow-steps">
        {[
          ['1', 'Create', 'Start with an idea or open a draft.'],
          ['2', 'Write', 'Build your story and write scene by scene.'],
          ['3', 'Improve', 'Review analysis and optional suggestions.'],
          ['4', 'Export', 'Choose a format when your screenplay is ready.'],
        ].map(([number, label, description]) => <div className="workflow-step" key={number}><span className="workflow-number">{number}</span><div><strong>{label}</strong><p>{description}</p></div></div>)}
      </div>
    </section>
    <section className="panel recent recent-home">
        <div className="panel-heading"><div><p className="eyebrow">RECENT WORK</p><h2>Your screenplays</h2></div><button className="text-button" onClick={() => navigate('My Screenplays')}>View all <ArrowRight size={14} /></button></div>
        {dashboardError && <div className="error-box">{dashboardError}</div>}
        {dashboardLoading && <div className="empty-results home-empty" role="status"><span className="spinner" /><strong>Loading your screenplays…</strong><p>Your recent drafts will appear here.</p></div>}
        {!dashboardLoading && !dashboardError && recent.length === 0 && <div className="empty-results home-empty"><Film size={24} /><strong>Your screenplays will appear here</strong><p>You haven’t created a screenplay yet. Start with your story idea.</p><button className="primary" onClick={() => navigate('AI Writer')}>Create screenplay</button></div>}
        <div className="script-table">{recent.map((script: any) => <button className="script-row" key={script.id} onClick={() => continueWriting(script.id)}>
          <div className="script-icon"><Film size={18} /></div><div className="script-name"><strong>{script.title}</strong><span>{script.genre} · Updated {new Date(script.updated_at).toLocaleDateString()}</span></div>
          <div className="script-status"><span className="status good">Draft</span><small>Continue writing</small></div><ChevronDown size={16} className="row-arrow" />
        </button>)}</div>
    </section>
  </div>
}
function AnalysisPage(p: any) {
  return <div className="page"><div className="page-heading"><div><p className="eyebrow">ANALYSE SCREENPLAY</p><h1>Understand your story</h1><p>Paste your screenplay or upload a PDF/DOCX. CineMind will return findings for you to review; it will not change your script.</p></div></div>
    <GuidePanel title="What to do next">Add a title, paste your screenplay or upload a PDF/DOCX, then choose Run AI analysis. Your original stays unchanged.</GuidePanel>
    <div className="analysis-layout">
      <section className="panel editor-panel">
        <label>Screenplay title <HelpTip label="Screenplay title">A name to help you find this draft later.</HelpTip></label><input className="title-input" value={p.title} onChange={(e) => { p.setTitle(e.target.value); p.setDraftDirty(true); }} placeholder="Untitled screenplay" />
        <div className="analysis-meta"><label>Genre <HelpTip label="Genre">The broad kind of story, such as drama, comedy or thriller.</HelpTip><select value={p.genre} onChange={(e) => { p.setGenre(e.target.value); p.setDraftDirty(true); }}><option>Drama</option><option>Thriller</option><option>Comedy</option><option>Science Fiction</option><option>Horror</option></select></label><label>Tone <HelpTip label="Tone">The feeling or mood you want the story to have.</HelpTip><select value={p.tone} onChange={(e) => { p.setTone(e.target.value); p.setDraftDirty(true); }}><option>Cinematic</option><option>Dark</option><option>Hopeful</option><option>Comedic</option><option>Intimate</option></select></label></div>
        <label>Screenplay text</label><textarea value={p.scriptText} onChange={(e) => { p.setScriptText(e.target.value); p.setDraftDirty(true); }} placeholder={'FADE IN:\n\nINT. LIVING ROOM - NIGHT\n\nPaste the full screenplay here, or upload a PDF/DOCX...'} />
        {p.saveStatus && <div className="save-status"><span>{p.saveStatus}</span></div>}
        {p.documentInfo && <div className="document-info"><strong>{p.documentInfo.format?.toUpperCase()} extraction</strong><span>{p.documentInfo.page_count} page(s) · {p.documentInfo.characters} characters{p.documentInfo.scanned ? ' · scanned PDF detected' : ''}{p.documentInfo.ocr_used ? ' · OCR used' : ''}</span>{(p.documentInfo.warnings || []).map((warning: string, i: number) => <small key={i}>{warning}</small>)}</div>}
        <div className="editor-actions"><label className="upload-button"><Upload size={16} /> Upload PDF / DOCX<input type="file" accept=".pdf,.docx" onChange={(e) => p.uploadFile(e.target.files?.[0])} /></label>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="secondary" onClick={p.saveScreenplay}><FileText size={15} /> Save draft</button>
            <button className="primary" disabled={p.loading} onClick={p.analyze}>{p.loading ? <><span className="spinner" /> Analyzing...</> : <><Sparkles size={16} /> Run AI analysis</>}</button>
          </div></div>
      </section>
      <aside className="panel results-panel"><div className="panel-heading"><div><p className="eyebrow">ANALYSIS</p><h2>Script findings</h2></div></div>
        {p.error && <div className="error-box">{p.error}<button className="text-button retry-button" onClick={p.analyze}>Retry analysis</button></div>}
        {p.result && <div className="success-message" role="status">Analysis complete. Review the findings below; your screenplay has not been changed.</div>}
        {p.loading && <div className="loading-card"><div className="scanner" /><strong>Reading the complete story...</strong><p>Checking structure, continuity and character arcs.</p></div>}
        {!p.loading && !p.result && !p.error && <div className="empty-results"><Bot size={28} /><strong>Ready for a close read</strong><p>Upload or paste a screenplay to generate actionable findings.</p></div>}
        {p.result && <div className="findings"><div className="finding-score"><span>{p.result.overall_score}</span><div><strong>Overall story health</strong><p>{p.result.summary}</p></div></div>
          {(p.result.findings || []).map((finding: any, i: number) => <div className="finding" key={i}><div className={`severity ${finding.category}`}>{finding.category}</div><strong>{finding.title}</strong><p>{finding.description}</p><small>{finding.recommendation}</small></div>)}</div>}
      </aside>
    </div>
  </div>
}

function ScriptLibrary({ navigate, openSaved, openError }: { navigate: (p: Page) => void; openSaved: (id: number) => void; openError: string }) {
  const [saved, setSaved] = useState<any[]>([])
  const [libraryError, setLibraryError] = useState('')
  const [libraryStatus, setLibraryStatus] = useState('')
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [genre, setGenre] = useState('')
  const [sort, setSort] = useState('modified')
  const [renameId, setRenameId] = useState<number | null>(null)
  const [renameTitle, setRenameTitle] = useState('')

  async function loadLibrary() {
    setLoading(true); setLibraryError('')
    const params = new URLSearchParams({ search, genre, sort: sort === 'created' ? 'created' : 'modified' })
    try {
      const res = await fetch(`/api/screenplays?${params}`, {})
      if (!res.ok) throw new Error('Could not load saved screenplays.')
      setSaved(await res.json())
    } catch (e: any) { setLibraryError(e.message) }
    finally { setLoading(false) }
  }

  useEffect(() => {
    const timer = window.setTimeout(loadLibrary, 250)
    return () => window.clearTimeout(timer)
  }, [search, genre, sort])

  const sortedSaved = useMemo(() => [...saved].sort((a, b) => {
    if (sort === 'title') return a.title.localeCompare(b.title)
    if (sort === 'genre') return a.genre.localeCompare(b.genre) || a.title.localeCompare(b.title)
    if (sort === 'pages') {
      const pages = (script: any) => Math.ceil((script.screenplay?.trim().split(/\s+/).filter(Boolean).length || 0) / 250)
      return pages(b) - pages(a)
    }
    return 0
  }), [saved, sort])

  async function saveRename(script: any) {
    const nextTitle = renameTitle.trim()
    if (!nextTitle) { setLibraryError('Enter a title before saving.'); return }
    try {
      const res = await fetch(`/api/screenplays/${script.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: nextTitle }),
      })
      if (!res.ok) throw new Error((await res.json()).detail || 'Could not rename screenplay.')
      setRenameId(null)
      setLibraryStatus('Screenplay renamed.')
      await loadLibrary()
    } catch (e: any) { setLibraryError(e.message) }
  }

  async function duplicateScript(script: any) {
    try {
      const res = await fetch('/api/screenplays', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: `${script.title} (Copy)`,
          screenplay: script.screenplay,
          genre: script.genre,
          tone: script.tone,
          editor_blocks: (script.editor_blocks || []).map((block: any, index: number) => ({
            ...block,
            id: `copy-${Date.now()}-${index}`,
          })),
        }),
      })
      if (!res.ok) throw new Error((await res.json()).detail || 'Could not duplicate screenplay.')
      setLibraryStatus('A separate copy was created.')
      await loadLibrary()
    } catch (e: any) { setLibraryError(e.message) }
  }

  async function deleteScript(script: any) {
    if (!window.confirm(`Delete “${script.title}”? This also removes its saved revisions and cannot be undone.`)) return
    try {
      const res = await fetch(`/api/screenplays/${script.id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error((await res.json()).detail || 'Could not delete screenplay.')
      setLibraryStatus('Screenplay deleted.')
      await loadLibrary()
    } catch (e: any) { setLibraryError(e.message) }
  }

  return <div className="page"><div className="page-heading"><div><p className="eyebrow">YOUR LIBRARY</p><h1>My screenplays</h1><p>Open a screenplay to continue writing, or start a new one.</p></div><button className="primary" onClick={() => navigate('AI Writer')}><Plus size={17} /> Create screenplay</button></div>
    {openError && <div className="error-box">{openError}</div>}
    {libraryStatus && <div className="success-message" role="status">{libraryStatus}</div>}
    <div className="library-controls"><input aria-label="Search screenplays" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search title or genre..." /><input aria-label="Filter genre" value={genre} onChange={(e) => setGenre(e.target.value)} placeholder="Genre filter" /><select aria-label="Sort screenplays" value={sort} onChange={(e) => setSort(e.target.value)}><option value="modified">Recently edited</option><option value="created">Created date</option><option value="title">Title</option><option value="genre">Genre</option><option value="pages">Draft length</option></select></div>
    {libraryError && <div className="error-box">{libraryError}</div>}
    {loading && <div className="panel loading-library">Loading screenplays...</div>}
    {!loading && !libraryError && saved.length === 0 && <div className="panel empty-results" style={{ height: 300 }}><Library size={28} /><strong>{search || genre ? 'No matching screenplays' : 'You haven’t created a screenplay yet'}</strong><p>{search || genre ? 'Try a different title or genre.' : 'Start with your story idea, or upload a screenplay you already have.'}</p>{!search && !genre && <button className="primary" onClick={() => navigate('AI Writer')}>Create screenplay</button>}</div>}
    {!loading && sortedSaved.length > 0 && <div className="panel library">{sortedSaved.map((script) => {
      const words = script.screenplay?.trim().split(/\s+/).filter(Boolean).length || 0
      const savedHeadings = (script.editor_blocks || []).filter((block: ScreenplayBlock) => block.type === 'scene_heading').length
      const scenes = savedHeadings || (script.screenplay?.match(/^(?:INT\.|EXT\.|I\/E\.|INT\/EXT\.)/gim) || []).length
      const pages = Math.ceil(words / 250)
      return <article className="library-card" key={script.id}>
        <div className="library-cover"><Film /></div>
        <div className="library-card-main">
          {renameId === script.id
            ? <div className="library-rename"><input aria-label="New screenplay title" value={renameTitle} autoFocus onChange={(event) => setRenameTitle(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void saveRename(script); if (event.key === 'Escape') setRenameId(null) }} /><button className="secondary" onClick={() => void saveRename(script)}>Save</button><button className="secondary" onClick={() => setRenameId(null)}>Cancel</button></div>
            : <button className="library-open" onClick={() => openSaved(script.id)}><strong>{script.title}</strong><span>{script.genre} · {script.tone}</span></button>}
          <small>Edited {new Date(script.updated_at).toLocaleDateString()}</small>
          <div className="library-progress" aria-label={`${scenes} scenes and ${pages} estimated pages`}>
            <span>Draft progress</span><strong>{scenes} {scenes === 1 ? 'scene' : 'scenes'} · {pages} {pages === 1 ? 'page' : 'pages'}</strong>
          </div>
          <div className="library-card-actions">
            <button className="secondary" onClick={() => openSaved(script.id)}><FileText size={14} /> Open</button>
            <button className="secondary" aria-label={`Rename ${script.title}`} onClick={() => { setRenameId(script.id); setRenameTitle(script.title); setLibraryError('') }}><Pencil size={14} /> Rename</button>
            <button className="secondary" aria-label={`Duplicate ${script.title}`} onClick={() => void duplicateScript(script)}><Copy size={14} /> Duplicate</button>
            <button className="secondary danger" aria-label={`Delete ${script.title}`} onClick={() => void deleteScript(script)}><Trash2 size={14} /> Delete</button>
          </div>
        </div>
      </article>
    })}</div>}
  </div>
}

function ToolPage({ kind, tool, icon, initialText, title, genre, tone, navigate }: { kind: string; tool: string; icon: React.ReactNode; initialText: string; title: string; genre: string; tone: string; navigate: (p: Page) => void }) {
  const [text, setText] = useState(initialText)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<any>(null)
  const [error, setError] = useState('')

  async function runTool() {
    if (text.trim().length < 20) { setError('Paste at least a short screenplay excerpt before running analysis.'); return }
    setLoading(true); setError(''); setResult(null)
    try {
      const res = await fetch(`/api/tools/${tool}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: title || 'Untitled screenplay', screenplay: text, genre, tone, focus: kind }),
      })
      if (!res.ok) throw new Error((await res.json()).detail || 'Tool analysis failed')
      setResult(await res.json())
    } catch (e: any) { setError(e.message) }
    finally { setLoading(false) }
  }

  async function uploadToolFile(file?: File) {
    if (!file) return
    setLoading(true); setError('')
    const data = new FormData(); data.append('file', file)
    try {
      const res = await fetch('/api/upload', { method: 'POST', body: data })
      if (!res.ok) throw new Error((await res.json()).detail || 'Upload failed')
      setText((await res.json()).text)
    } catch (e: any) { setError(e.message) }
    finally { setLoading(false) }
  }

  return <div className="page"><div className="page-heading"><div><p className="eyebrow">AI WORKSPACE</p><h1>{kind}</h1><p>Targeted analysis that keeps the writer’s original vision intact.</p></div></div>
    <GuidePanel title="What to do next">{`Paste the screenplay or scene you want reviewed. Click Run ${kind} to receive feedback. Review suggestions before changing your draft.`}</GuidePanel>
    <div className="analysis-layout">
      <section className="panel editor-panel"><label>Screenplay or scene text <HelpTip label="Scene text">For a focused review, paste only the scene you want to improve. For a full story tool, provide the complete screenplay.</HelpTip></label><textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste the screenplay excerpt or scene here..." style={{ height: 420 }} /><div className="editor-actions"><label className="upload-button"><Upload size={16} /> Load PDF / DOCX<input type="file" accept=".pdf,.docx" onChange={(e) => uploadToolFile(e.target.files?.[0])} /></label><button className="primary" disabled={loading} onClick={runTool}>{loading ? 'Analyzing...' : <><Sparkles size={16} /> Run {kind}</>}</button></div></section>
      <aside className="panel results-panel"><div className="panel-heading"><div><p className="eyebrow">SPECIALIST FINDINGS</p><h2>{kind}</h2></div></div>
        {error && <div className="error-box">{error}<button className="text-button retry-button" onClick={runTool}>Retry analysis</button></div>}
        {!result && !error && !loading && <div className="empty-results"><div className="tool-icon">{icon}</div><strong>No feedback yet</strong><p>Paste a screenplay or scene, then click Run {kind} to get started.</p><button className="secondary" onClick={() => navigate('My Screenplays')}>Open a saved screenplay</button></div>}
        {loading && <div className="loading-card" role="status"><span className="spinner" /><strong>Reviewing your writing…</strong><p>This can take a moment. Your original text is not being changed.</p></div>}
        {result && <div className="findings"><div className="finding-score"><span>{result.overall_score ?? '—'}</span><div><strong>{kind} score</strong><p>{result.summary}</p></div></div>{typeof result.screenplay === 'string' && <pre className="generated-screenplay">{result.screenplay}</pre>}{(result.scenes || []).map((scene: any, i: number) => <div className="finding" key={`scene-${i}`}><strong>{scene.heading || scene.title || `Scene ${i + 1}`}</strong><p>{scene.action}</p>{(scene.dialogue || []).map((line: any, j: number) => <div key={j}><strong>{typeof line === 'string' ? '' : line.character}</strong><p>{typeof line === 'string' ? line : line.text}</p></div>)}</div>)}
          {(result.findings || []).map((f: any, i: number) => <div className="finding" key={i}><div className="severity subjective">{f.type || 'finding'}</div><strong>{f.title}</strong><p>{f.description}</p><small>{f.recommendation}</small>{f.original_excerpt && <pre className="excerpt">{f.original_excerpt}</pre>}</div>)}
          {(result.alternatives || []).map((a: any, i: number) => <div className="finding" key={`a-${i}`}><div className="severity subjective">alternative</div><strong>{a.title}</strong><p>{a.text}</p><small>{a.rationale}</small></div>)}
        </div>}
      </aside>
    </div>
  </div>
}

function ComparisonPage() {
  const [original, setOriginal] = useState('')
  const [improved, setImproved] = useState('')
  const [result, setResult] = useState<any>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [decisions, setDecisions] = useState<Record<string, 'accepted' | 'rejected'>>({})
  const [screenplays, setScreenplays] = useState<any[]>([])
  const [screenplayId, setScreenplayId] = useState<number | ''>('')
  const [revisionId, setRevisionId] = useState<number | null>(null)
  const [revisions, setRevisions] = useState<any[]>([])
  const [saveStatus, setSaveStatus] = useState('No unsaved comparison')
  const [dirty, setDirty] = useState(false)

  async function loadRevisions(id: number) {
    try {
      const res = await fetch(`/api/screenplays/${id}/revisions`)
      if (res.ok) setRevisions(await res.json())
    } catch { setRevisions([]) }
  }

  useEffect(() => {
    fetch('/api/screenplays').then(async (res) => {
      if (res.ok) {
        const items = await res.json()
        setScreenplays(items)
        if (items.length && screenplayId === '') setScreenplayId(items[0].id)
      }
    }).catch(() => setScreenplays([]))
  }, [])

  useEffect(() => {
    if (typeof screenplayId === 'number') loadRevisions(screenplayId)
  }, [screenplayId])

  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (!dirty) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])

  async function decide(id: string, decision: 'accepted' | 'rejected') {
    setDecisions((current) => ({ ...current, [id]: decision }))
    setSaveStatus('Saving decision...')
    setDirty(true)
    const mod = (result?.modifications || []).find((item: any) => item.id === id)
    try {
      if (!revisionId) throw new Error('Save a comparison revision before recording decisions.')
      const res = await fetch(`/api/revisions/${revisionId}/decisions`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modification_id: id,
          decision,
          original: mod?.original || '',
          improved: mod?.improved || '',
          reason: mod?.reason || '',
        }),
      })
      if (!res.ok) throw new Error((await res.json()).detail || 'Could not save decision')
      setSaveStatus('Decision saved')
      setDirty(false)
    } catch (e: any) {
      setSaveStatus(e.message)
      setError(e.message)
    }
  }

  async function bulkDecide(decision: 'accepted' | 'rejected') {
    const mods = result?.modifications || []
    const next = Object.fromEntries(mods.map((mod: any) => [mod.id, decision]))
    setDecisions(next)
    setSaveStatus(`Saving ${decision}-all...`)
    setDirty(true)
    try {
      if (!revisionId) throw new Error('Save a comparison revision before recording decisions.')
      const res = await fetch(`/api/revisions/${revisionId}/decisions/bulk`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      })
      if (!res.ok) throw new Error((await res.json()).detail || 'Could not save decisions')
      setSaveStatus(`${decision === 'accepted' ? 'Accepted' : 'Rejected'} all decisions`)
      setDirty(false)
    } catch (e: any) {
      setSaveStatus(e.message)
      setError(e.message)
    }
  }

  function reopenRevision(revision: any) {
    setOriginal(revision.original_text)
    setImproved(revision.improved_text)
    setRevisionId(revision.id)
    setResult({
      summary: revision.summary,
      modifications: revision.modifications || [],
    })
    const next: Record<string, 'accepted' | 'rejected'> = {}
    for (const decision of revision.decisions || []) {
      next[decision.modification_id] = decision.decision
    }
    setDecisions(next)
    setSaveStatus('Revision reopened')
    setDirty(false)
  }

  async function restoreRevision(revisionIdToRestore: number, version: 'original' | 'improved') {
    setSaveStatus('Restoring revision...')
    try {
      const res = await fetch(`/api/revisions/${revisionIdToRestore}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version }),
      })
      if (!res.ok) throw new Error((await res.json()).detail || 'Could not restore revision')
      const screenplay = await res.json()
      setOriginal(screenplay.screenplay)
      setImproved(screenplay.screenplay)
      setSaveStatus('Revision restored')
      setDirty(false)
      if (typeof screenplayId === 'number') loadRevisions(screenplayId)
    } catch (e: any) {
      setSaveStatus(e.message)
      setError(e.message)
    }
  }

  async function compare() {
    if (original.trim().length < 20 || improved.trim().length < 20) {
      setError('Add both the original and improved screenplay text.')
      return
    }
    setLoading(true); setError(''); setResult(null)
    try {
      const res = await fetch('/api/compare', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ original, improved }),
      })
      if (!res.ok) throw new Error((await res.json()).detail || 'Comparison failed')
      const comparison = await res.json()
      setResult(comparison)
      setRevisionId(null)
      setDecisions({})
      setDirty(false)
      if (typeof screenplayId === 'number') {
        setSaveStatus('Saving revision...')
        const revisionRes = await fetch(`/api/screenplays/${screenplayId}/revisions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            label: 'Script comparison',
            original,
            improved,
            summary: comparison.summary || '',
            modifications: comparison.modifications || [],
          }),
        })
        if (revisionRes.ok) {
          const revision = await revisionRes.json()
          setRevisionId(revision.id)
          setSaveStatus('Revision saved')
          loadRevisions(screenplayId)
        } else {
          setSaveStatus('Comparison completed; revision save failed')
          setDirty(true)
        }
      } else {
        setSaveStatus('Comparison completed; save a screenplay to persist it')
      }
    } catch (e: any) { setError(e.message) }
    finally { setLoading(false) }
  }

  return <div className="page"><div className="page-heading"><div><p className="eyebrow">REVISION REVIEW</p><h1>Script comparison</h1><p>Compare real versions and accept or reject each modification.</p></div><div className="comparison-header-actions"><select className="revision-screenplay-select" value={screenplayId} onChange={(e) => setScreenplayId(e.target.value ? Number(e.target.value) : '')}><option value="">No screenplay selected</option>{screenplays.map((screenplay) => <option key={screenplay.id} value={screenplay.id}>{screenplay.title}</option>)}</select><button className="primary" disabled={loading} onClick={compare}>{loading ? 'Comparing...' : 'Compare versions'}</button></div></div>
    <div className={`save-status ${dirty ? 'dirty' : ''}`}><span>{saveStatus}</span></div>
    {error && <div className="error-box">{error}<button className="text-button retry-button" onClick={compare}>Retry comparison</button></div>}
    <div className="comparison"><section className="panel compare-column"><div className="compare-heading"><span>ORIGINAL</span><strong>Current draft</strong></div><textarea className="compare-editor" value={original} onChange={(e) => setOriginal(e.target.value)} placeholder="Paste the original screenplay..." /></section>
      <section className="panel compare-column improved"><div className="compare-heading"><span>IMPROVED</span><strong>Proposed draft</strong></div><textarea className="compare-editor" value={improved} onChange={(e) => setImproved(e.target.value)} placeholder="Paste the improved screenplay..." /></section></div>
    {result && <div className="panel modifications"><div className="panel-heading"><div><p className="eyebrow">MODIFICATIONS</p><h2>{result.summary}</h2></div>{(result.modifications || []).length > 0 && <div className="bulk-actions"><button className="reject" onClick={() => bulkDecide('rejected')}>Reject all</button><button className="accept" onClick={() => bulkDecide('accepted')}>Accept all</button></div>}</div>
      {(result.modifications || []).length === 0 && <div className="empty-results" style={{ height: 180 }}><strong>No meaningful textual changes found</strong></div>}
      {(result.modifications || []).map((mod: any) => <div className="modification" key={mod.id}>
        <div><span>{mod.category}</span><p><strong>Original:</strong> {mod.original}</p><p><strong>Improved:</strong> {mod.improved}</p><small>{mod.reason}</small></div>
        <div className="compare-actions"><button className="reject" onClick={() => decide(mod.id, 'rejected')}>{decisions[mod.id] === 'rejected' ? 'Rejected' : 'Reject'}</button><button className="accept" onClick={() => decide(mod.id, 'accepted')}>{decisions[mod.id] === 'accepted' ? 'Accepted' : 'Accept change'}</button></div>
      </div>)}
    </div>}
    {typeof screenplayId === 'number' && <section className="panel revision-history"><div className="panel-heading"><div><p className="eyebrow">VERSION HISTORY</p><h2>Saved revisions</h2></div></div>
      {revisions.length === 0 && <div className="empty-results" style={{ height: 130 }}><strong>No revisions saved yet</strong></div>}
      {revisions.map((revision) => <div className="revision-row" key={revision.id}>
        <div><strong>{revision.label}</strong><small>{new Date(revision.created_at).toLocaleString()}</small><p>{revision.summary || 'Screenplay comparison revision'}</p></div>
        <div className="revision-actions"><button className="secondary" onClick={() => reopenRevision(revision)}>Reopen</button><button className="secondary" onClick={() => restoreRevision(revision.id, 'original')}>Restore original</button><button className="accept" onClick={() => restoreRevision(revision.id, 'improved')}>Restore improved</button></div>
      </div>)}
    </section>}
  </div>
}

function SettingsPage() {
  const [provider, setProvider] = useState('Gemini')
  const [model, setModel] = useState('gemini-flash-latest')
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    fetch('/api/health').then(async (res) => {
      if (res.ok) {
        const health = await res.json()
        if (health.model) setModel(health.model)
      }
    }).catch(() => undefined)
  }, [])
  function save() {
    localStorage.setItem('cinemind-settings', JSON.stringify({ provider, model }))
    setSaved(true)
  }
  return <div className="page"><div className="page-heading"><div><p className="eyebrow">WORKSPACE</p><h1>Settings</h1><p>Configure analysis and API behavior.</p></div></div>
    <div className="settings-grid"><section className="panel settings-card"><h2>AI provider</h2><label>Provider</label><select value={provider} onChange={(e) => setProvider(e.target.value)}><option>Gemini</option><option disabled>OpenAI-compatible (not configured)</option></select><label>Model</label><input value={model} onChange={(e) => setModel(e.target.value)} /><p className="form-note">API keys are read only by the backend from environment variables.</p></section>
      <section className="panel settings-card"><h2>Analysis preferences</h2><label>Default genre</label><select><option>Drama</option><option>Thriller</option><option>Comedy</option><option>Science Fiction</option></select><label>Recommendation style</label><select><option>Balanced</option><option>Production-focused</option><option>Story-focused</option></select></section></div>
    <button className="primary" style={{ marginTop: 12 }} onClick={save}>{saved ? 'Preferences saved' : 'Save preferences'}</button>
  </div>
}
