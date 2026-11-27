import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDown, ArrowUp, Bot, Check, Expand, Plus, Redo2, Replace, Sparkles, Trash2, Undo2, WandSparkles, X
} from 'lucide-react'
import type { ScreenplayBlock, ScreenplayBlockType } from './types'
import { blocksToScreenplayText, createBlock, normalizeSceneNumbers, screenplayTextToBlocks } from './parser'
import { GuidePanel, HelpTip } from '../components/Guidance'

interface Props {
  screenplayId: number | null
  initialSavedAt?: string
  title: string
  genre: string
  tone: string
  initialText: string
  initialBlocks?: ScreenplayBlock[]
  onSaved: (screenplay: any) => void
  onExit: () => void
  onAnalyzeScene?: (sceneReference: string, sceneText: string) => void
}

const blockLabels: Record<ScreenplayBlockType, string> = {
  scene_heading: 'Scene Heading',
  action: 'Action',
  character: 'Character',
  dialogue: 'Dialogue',
  parenthetical: 'Parenthetical',
  transition: 'Transition',
}

export default function ScreenplayEditor(props: Props) {
  const { genre, tone, onSaved } = props
  const [title, setTitle] = useState(props.title)
  const [blocks, setBlocks] = useState<ScreenplayBlock[]>(() => (
    props.initialBlocks?.length ? normalizeSceneNumbers(props.initialBlocks) : screenplayTextToBlocks(props.initialText)
  ))
  const [history, setHistory] = useState<ScreenplayBlock[][]>([])
  const [future, setFuture] = useState<ScreenplayBlock[][]>([])
  const [saveStatus, setSaveStatus] = useState(props.screenplayId ? 'Saved' : 'Unsaved')
  const [fullscreen, setFullscreen] = useState(false)
  const [findOpen, setFindOpen] = useState(false)
  const [findText, setFindText] = useState('')
  const [replaceText, setReplaceText] = useState('')
  const [dirty, setDirty] = useState(false)
  const [author, setAuthor] = useState('')
  const [lastSavedAt, setLastSavedAt] = useState(props.initialSavedAt
    ? new Date(props.initialSavedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
    : props.screenplayId ? 'Saved previously' : 'Not saved yet')
  const [activeSceneId, setActiveSceneId] = useState<string>('')
  const [assistantOpen, setAssistantOpen] = useState(false)
  const [assistantMode, setAssistantMode] = useState<'continue' | 'dialogue' | 'rewrite' | 'expand' | 'shorten' | 'emotion' | 'motivation'>('continue')
  const [assistantObjective, setAssistantObjective] = useState('')
  const [assistantLoading, setAssistantLoading] = useState(false)
  const [assistantError, setAssistantError] = useState('')
  const [assistantSuggestion, setAssistantSuggestion] = useState<any>(null)
  const [assistantReview, setAssistantReview] = useState<any>(null)
  const [selectedText, setSelectedText] = useState<{ blockId: string; start: number; end: number; text: string } | null>(null)
  const [exportFormat, setExportFormat] = useState<'pdf'|'fountain'|'fdx'|'docx'|'txt' | null>(null)
  const [exporting, setExporting] = useState(false)
  const latestDraft = useRef({ title, blocks })
  const screenplayId = useRef(props.screenplayId)
  const autosaveTimer = useRef<number | null>(null)
  const draftVersion = useRef(0)
  const savePromise = useRef<Promise<any> | null>(null)
  const saveDraftRef = useRef<() => Promise<any>>(async () => null)

  const numberedBlocks = useMemo(() => normalizeSceneNumbers(blocks), [blocks])
  const wordCount = useMemo(
    () => blocksToScreenplayText(blocks).trim().split(/\s+/).filter(Boolean).length,
    [blocks],
  )
  const pageCount = Math.ceil(wordCount / 250)
  const sceneRanges = useMemo(() => {
    const starts = blocks.map((block, index) => block.type === 'scene_heading' ? index : -1).filter((index) => index >= 0)
    return starts.map((start, index) => ({
      id: blocks[start].id,
      start,
      end: starts[index + 1] ?? blocks.length,
      heading: blocks[start].text || 'Untitled scene',
      blocks: blocks.slice(start, starts[index + 1] ?? blocks.length),
    }))
  }, [blocks])
  const activeScene = sceneRanges.find((scene) => scene.id === activeSceneId) || sceneRanges[0]

  function commit(next: ScreenplayBlock[]) {
    draftVersion.current += 1
    setHistory((value) => [...value.slice(-49), blocks])
    setFuture([])
    setBlocks(normalizeSceneNumbers(next))
    setDirty(true)
  }

  function undo() {
    if (!history.length) return
    draftVersion.current += 1
    const previous = history[history.length - 1]
    setHistory((value) => value.slice(0, -1))
    setFuture((value) => [blocks, ...value])
    setBlocks(previous)
    setDirty(true)
  }

  function redo() {
    if (!future.length) return
    draftVersion.current += 1
    const next = future[0]
    setFuture((value) => value.slice(1))
    setHistory((value) => [...value, blocks])
    setBlocks(next)
    setDirty(true)
  }

  function updateBlock(id: string, patch: Partial<ScreenplayBlock>) {
    commit(blocks.map((block) => block.id === id ? { ...block, ...patch } : block))
  }

  function autoFormatBlock(id: string) {
    const block = blocks.find((item) => item.id === id)
    if (!block || block.type !== 'action' || !block.text.trim() || block.text.includes('\n')) return
    const inferred = screenplayTextToBlocks(block.text.trim())[0]?.type
    if (inferred && inferred !== 'action') updateBlock(id, { type: inferred })
  }

  function addBlock(type: ScreenplayBlockType = 'action') {
    commit([...blocks, createBlock(type, type === 'scene_heading' ? 'INT. LOCATION - DAY' : '')])
  }

  function removeBlock(id: string) {
    commit(blocks.length === 1 ? [createBlock('action')] : blocks.filter((block) => block.id !== id))
  }

  function moveBlock(id: string, direction: -1 | 1) {
    const index = blocks.findIndex((block) => block.id === id)
    const nextIndex = index + direction
    if (index < 0 || nextIndex < 0 || nextIndex >= blocks.length) return
    const next = [...blocks]
    const [block] = next.splice(index, 1)
    next.splice(nextIndex, 0, block)
    commit(next)
  }

  function moveScene(id: string, direction: -1 | 1) {
    const sceneIndex = sceneRanges.findIndex((scene) => scene.id === id)
    const nextIndex = sceneIndex + direction
    if (sceneIndex < 0 || nextIndex < 0 || nextIndex >= sceneRanges.length) return
    const prefix = blocks.slice(0, sceneRanges[0].start)
    const scenes = sceneRanges.map((scene) => scene.blocks)
    const currentScene = scenes[sceneIndex]
    scenes[sceneIndex] = scenes[nextIndex]
    scenes[nextIndex] = currentScene
    commit([...prefix, ...scenes.flat()])
  }

  function findAndReplace() {
    if (!findText) return
    commit(blocks.map((block) => ({
      ...block,
      text: block.text.split(findText).join(replaceText),
    })))
  }

  function analyzeSceneHeading(block: ScreenplayBlock) {
    if (!props.onAnalyzeScene) return
    const start = blocks.findIndex((item) => item.id === block.id)
    let end = blocks.length
    for (let index = start + 1; index < blocks.length; index++) {
      if (blocks[index].type === 'scene_heading') { end = index; break }
    }
    const sceneText = blocks.slice(start, end).map((item) => item.text.trim()).filter(Boolean).join('\n\n')
    props.onAnalyzeScene(`Scene ${block.sceneNumber || start + 1}: ${block.text}`, sceneText)
  }

  async function exportScreenplay(format: 'pdf'|'fountain'|'fdx'|'docx'|'txt', targetId = props.screenplayId) {
    if (!targetId) {
      setSaveStatus('Save the screenplay before exporting')
      return
    }
    setSaveStatus('Preparing export...')
    try {
      const res = await fetch(`/api/screenplays/${targetId}/export`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format, title, author }),
      })
      if (!res.ok) throw new Error((await res.json()).detail || 'Export failed')
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${title.replace(/[^A-Za-z0-9._-]+/g, '_') || 'screenplay'}.${format === 'fountain' ? 'fountain' : format}`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
      setSaveStatus('Export downloaded')
    } catch (error: any) {
      setSaveStatus(error.message || 'Export failed')
    }
  }

  const saveDraftWork = useCallback(async () => {
    setSaveStatus('Saving...')
    let saved: any = null
    try {
      while (true) {
        const savingVersion = draftVersion.current
        const current = latestDraft.current
        const text = blocksToScreenplayText(current.blocks)
        if (!current.title.trim() || text.trim().length < 20) {
          setSaveStatus('Draft needs a title and 20 characters')
          return null
        }
        const payload = {
          title: current.title,
          screenplay: text,
          genre,
          tone,
          editor_blocks: current.blocks,
        }
        const existing = screenplayId.current
        const res = await fetch(existing ? `/api/screenplays/${existing}` : '/api/screenplays', {
          method: existing ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
        if (!res.ok) throw new Error((await res.json()).detail || 'Save failed')
        saved = await res.json()
        screenplayId.current = saved.id
        onSaved(saved)
        setLastSavedAt(new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }))
        if (draftVersion.current === savingVersion) break
      }
      setSaveStatus('Saved')
      setDirty(false)
      return saved
    } catch (error: any) {
      setSaveStatus(error.message || 'Save Failed')
      return null
    }
  }, [genre, tone, onSaved])

  const saveDraft = useCallback(async () => {
    if (savePromise.current) return savePromise.current
    const pending = saveDraftWork()
    savePromise.current = pending
    try { return await pending }
    finally { if (savePromise.current === pending) savePromise.current = null }
  }, [saveDraftWork])

  useLayoutEffect(() => {
    latestDraft.current = { title, blocks }
    saveDraftRef.current = saveDraft
  }, [title, blocks, saveDraft])

  async function closeEditor() {
    if (dirty && !await saveDraft() && !window.confirm('This draft could not be saved. Close the editor anyway and risk losing the latest changes?')) return
    props.onExit()
  }

  async function confirmExport() {
    if (!exportFormat || exporting) return
    setExporting(true)
    try {
      const needsSave = dirty || !props.screenplayId
      const saved = needsSave ? await saveDraft() : null
      if (needsSave && !saved) return
      await exportScreenplay(exportFormat, saved?.id || props.screenplayId)
      setExportFormat(null)
    } finally { setExporting(false) }
  }

  async function generateAssistantSuggestion() {
    const target = activeScene || sceneRanges.find((scene) => scene.id === selectedText?.blockId)
    if (assistantMode !== 'motivation' && !target && !selectedText?.text.trim()) {
      setAssistantError('Add a scene heading or select text before asking for a writing suggestion.')
      return
    }
    if (assistantMode !== 'motivation' && !assistantObjective.trim()) {
      setAssistantError('Describe what you want the assistant to help with.')
      return
    }

    setAssistantLoading(true)
    setAssistantError('')
    setAssistantSuggestion(null)
    setAssistantReview(null)
    try {
      const screenplay = blocksToScreenplayText(blocks)
      if (assistantMode === 'motivation') {
        if (screenplay.trim().length < 20) throw new Error('Write at least a short scene before reviewing character motivation.')
        const res = await fetch('/api/tools/character', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title, screenplay, genre: props.genre, tone: props.tone, focus: 'character motivation review' }),
        })
        if (!res.ok) throw new Error((await res.json()).detail || 'Character review failed.')
        setAssistantReview(await res.json())
        return
      }

      const baseBlocks = selectedText?.text.trim()
        ? [{ type: 'action', text: selectedText.text.trim() }]
        : target?.blocks || []
      const modeDetails = {
        continue: ['Continue', 'Continue this scene naturally without changing established events.'],
        dialogue: ['Improve dialogue', 'Improve the dialogue while preserving each character’s voice and intent.'],
        rewrite: ['Rewrite', 'Rewrite the supplied passage while preserving its meaning and story facts.'],
        expand: ['Expand', 'Expand the supplied scene with purposeful action and character detail.'],
        shorten: ['Shorten', 'Shorten the supplied scene while preserving its essential meaning and beats.'],
        emotion: ['Rewrite', 'Strengthen the emotional impact without changing established events or motivations.'],
      } as const
      const [rewriteAction, instruction] = modeDetails[assistantMode as keyof typeof modeDetails]
      const res = await fetch('/api/writer/scene', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title || 'Untitled screenplay',
          genre: props.genre,
          tone: props.tone,
          language: 'English',
          story_brief: screenplay.length >= 20 ? screenplay.slice(0, 30_000) : `${title}\n${screenplay || 'Screenplay draft in progress.'}`,
          scene_objective: `${instruction} ${assistantObjective.trim()}`,
          emotional_intensity: assistantMode === 'emotion' ? 'High' : 'Moderate',
          rewrite_action: rewriteAction,
          existing_scene_text: baseBlocks.map((block) => block.text).join('\n\n'),
        }),
      })
      if (!res.ok) throw new Error((await res.json()).detail || 'The writing assistant could not create a suggestion.')
      setAssistantSuggestion(await res.json())
    } catch (error: any) {
      setAssistantError(error.message || 'The writing assistant is unavailable. Try again.')
    } finally { setAssistantLoading(false) }
  }

  async function applyAssistantSuggestion(mode: 'replace' | 'append') {
    const generated = assistantSuggestion?.blocks as ScreenplayBlock[] | undefined
    if (!generated?.length) return
    let targetId = screenplayId.current
    if (dirty) {
      const saved = await saveDraft()
      if (!saved) {
        setAssistantError('Save the current draft successfully before applying a suggestion.')
        return
      }
      targetId = saved.id
    }
    if (targetId) {
      try {
        const snapshot = await fetch(`/api/screenplays/${targetId}/snapshots`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ label: 'Before AI assistant suggestion', reason: 'Writer-approved assistant edit' }),
        })
        if (!snapshot.ok) throw new Error((await snapshot.json()).detail || 'Could not preserve a revision before applying this suggestion.')
      } catch (error: any) { setAssistantError(error.message); return }
    }

    if (mode === 'append') {
      commit([...blocks, ...generated.map((block) => createBlock(block.type, block.text))])
    } else if (selectedText?.text.trim()) {
      const replacement = generated.filter((block) => block.type !== 'scene_heading').map((block) => block.text).join('\n')
      const original = blocks.find((block) => block.id === selectedText.blockId)
      if (!original) { setAssistantError('The selected passage no longer exists. Nothing was changed.'); return }
      const updated = `${original.text.slice(0, selectedText.start)}${replacement}${original.text.slice(selectedText.end)}`
      commit(blocks.map((block) => block.id === original.id ? { ...block, text: updated } : block))
    } else if (activeScene) {
      const replacement = generated.map((block) => createBlock(block.type, block.text))
      commit([...blocks.slice(0, activeScene.start), ...replacement, ...blocks.slice(activeScene.end)])
    }
    setAssistantSuggestion(null)
    setAssistantReview(null)
    setAssistantError('')
    setSaveStatus('Suggestion applied; saving…')
  }

  useEffect(() => {
    if (!dirty) return
    if (autosaveTimer.current) window.clearTimeout(autosaveTimer.current)
    autosaveTimer.current = window.setTimeout(() => { void saveDraftRef.current() }, 1200)
    return () => {
      if (autosaveTimer.current) window.clearTimeout(autosaveTimer.current)
    }
  }, [blocks, dirty, title])

  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (!dirty) return
      event.preventDefault()
      event.returnValue = ''
    }
    const keyboard = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.altKey && /^[1-6]$/.test(event.key)) {
        event.preventDefault()
        const type = (['scene_heading', 'action', 'character', 'dialogue', 'parenthetical', 'transition'] as ScreenplayBlockType[])[Number(event.key) - 1]
        addBlock(type)
      } else if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault()
        addBlock('action')
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        saveDraft()
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        if (event.shiftKey) redo()
        else undo()
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        setFindOpen(true)
      } else if (event.key === 'Escape') {
        setFullscreen(false)
      }
    }
    window.addEventListener('beforeunload', handler)
    window.addEventListener('keydown', keyboard)
    return () => {
      window.removeEventListener('beforeunload', handler)
      window.removeEventListener('keydown', keyboard)
    }
  })

  return (
    <div className={`screenplay-editor ${fullscreen ? 'fullscreen' : ''}`}>
      <div className="editor-topbar">
        <input className="editor-title" value={title} onChange={(event) => { draftVersion.current += 1; setTitle(event.target.value); setDirty(true) }} aria-label="Screenplay title" />
        <input className="editor-author" value={author} onChange={(event) => setAuthor(event.target.value)} aria-label="Author" placeholder="Author" />
        <button className="editor-icon" aria-label="Undo" onClick={undo} disabled={!history.length}><Undo2 /></button>
        <button className="editor-icon" aria-label="Redo" onClick={redo} disabled={!future.length}><Redo2 /></button>
        <HelpTip label="Screenplay blocks">Choose a block to add a scene heading, action, character name, dialogue, a parenthetical direction, or a transition.</HelpTip>
        <div className="format-select">
          {Object.entries(blockLabels).map(([type, label]) => (
            <button key={type} onClick={() => addBlock(type as ScreenplayBlockType)}>{label}</button>
          ))}
        </div>
        <button className="editor-icon" aria-label="Find and replace" onClick={() => setFindOpen(true)}><Replace /></button>
        <button className={`editor-icon ${assistantOpen ? 'active' : ''}`} aria-label="Open AI writing assistant" aria-pressed={assistantOpen} onClick={() => setAssistantOpen((open) => !open)}><WandSparkles /></button>
        {props.onAnalyzeScene && <button className="editor-analyze" onClick={() => {
          const firstScene = numberedBlocks.find((block) => block.type === 'scene_heading')
          if (firstScene) analyzeSceneHeading(firstScene)
        }}>Analyze scene</button>}
        <button className="editor-icon" aria-label="Fullscreen" onClick={() => setFullscreen((value) => !value)}><Expand /></button>
        <select className="export-select" aria-label="Export screenplay" value="" onChange={(event) => {
          if (event.target.value) setExportFormat(event.target.value as typeof exportFormat)
        }}><option value="" disabled>Export</option><option value="pdf">PDF</option><option value="fountain">Fountain</option><option value="fdx">Final Draft</option><option value="docx">DOCX</option><option value="txt">TXT</option></select>
        <HelpTip label="Export screenplay">Choose a format to download this saved draft. Changes must be saved before export.</HelpTip>
        <span className={`editor-save-status ${saveStatus.includes('Failed') || saveStatus.includes('needs') ? 'error' : ''}`} role="status" aria-live="polite">{saveStatus === 'Saved' && dirty ? 'Unsaved changes' : saveStatus}</span>
        <button className="editor-exit" onClick={() => void closeEditor()}><X /> Close</button>
      </div>

      {findOpen && <div className="find-replace"><input value={findText} onChange={(e) => setFindText(e.target.value)} placeholder="Find" /><input value={replaceText} onChange={(e) => setReplaceText(e.target.value)} placeholder="Replace" /><button onClick={findAndReplace}>Replace all</button><button className="editor-icon" onClick={() => setFindOpen(false)}><X /></button></div>}

      {exportFormat && <div className="export-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !exporting) setExportFormat(null) }}>
        <section className="export-dialog" role="dialog" aria-modal="true" aria-labelledby="export-dialog-title">
          <button className="guide-close" aria-label="Close export preview" disabled={exporting} onClick={() => setExportFormat(null)}><X size={18} /></button>
          <p className="eyebrow">EXPORT PREVIEW</p><h2 id="export-dialog-title">Review your screenplay export</h2>
          <p className="export-description">Check the title, author and format. Your current draft will be saved before it downloads.</p>
          <div className="export-settings"><label>Title<input value={title} onChange={(event) => { draftVersion.current += 1; setTitle(event.target.value); setDirty(true) }} /></label><label>Author<input value={author} onChange={(event) => setAuthor(event.target.value)} placeholder="Optional" /></label><label>Format<select value={exportFormat} onChange={(event) => setExportFormat(event.target.value as typeof exportFormat)}><option value="pdf">PDF</option><option value="docx">DOCX</option><option value="fdx">Final Draft (FDX)</option><option value="fountain">Fountain</option><option value="txt">Plain text (TXT)</option></select></label></div>
          <div className="export-page-preview"><div className="export-page-title">{title || 'Untitled screenplay'}<small>{author}</small></div>{numberedBlocks.slice(0, 8).map((block, index) => <p className={block.type} key={`${block.id}-${index}`}>{block.text || ' '}</p>)}{numberedBlocks.length > 8 && <small className="export-more">Preview shows the opening of your screenplay.</small>}</div>
          <div className="export-summary"><span>{sceneRanges.length} scenes</span><span>{wordCount} words</span><span>About {pageCount} pages</span><span>{exportFormat.toUpperCase()}</span></div>
          <div className="export-dialog-actions"><button className="secondary" disabled={exporting} onClick={() => setExportFormat(null)}>Cancel</button><button className="primary" disabled={exporting || !title.trim()} onClick={() => void confirmExport()}>{exporting ? 'Preparing download…' : 'Save and download'}</button></div>
        </section>
      </div>}

      <GuidePanel title="Writing in the editor">Select any text block to edit it. Use the toolbar to format blocks; unformatted scene headings, character cues and transitions are recognized when you leave a block. Changes save automatically. Shortcuts: Ctrl/Cmd+S save, Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z redo, Ctrl/Cmd+F find, and Ctrl/Cmd+Alt+1–6 add a formatted block.</GuidePanel>
      <div className="editor-workspace">
        <aside className="scene-navigator">
          <div className="navigator-heading"><strong>Scenes <small>{sceneRanges.length}</small></strong><button aria-label="Add scene" onClick={() => addBlock('scene_heading')}><Plus /></button></div>
          {!sceneRanges.length && <div className="scene-manager-empty">Add a scene heading to start organizing your screenplay.</div>}
          {sceneRanges.map((scene, index) => (
            <div className={`scene-manager-item ${activeScene?.id === scene.id ? 'active' : ''}`} key={scene.id}>
                  <button className="scene-link" onClick={() => {
              setActiveSceneId(scene.id)
              const element = document.getElementById(`script-block-${scene.id}`)
              element?.scrollIntoView({ behavior: 'smooth', block: 'center' })
            }}><span>{index + 1}</span><div><strong>{scene.heading}</strong><small>{scene.blocks.slice(1).find((block) => block.type === 'action' && block.text.trim())?.text.slice(0, 78) || 'Add action or dialogue to develop this scene.'}</small></div></button>
              <div className="scene-manager-actions"><button aria-label={`Move scene ${index + 1} up`} disabled={index === 0} onClick={() => moveScene(scene.id, -1)}><ArrowUp /></button><button aria-label={`Move scene ${index + 1} down`} disabled={index === sceneRanges.length - 1} onClick={() => moveScene(scene.id, 1)}><ArrowDown /></button><button aria-label={`Analyze scene ${index + 1}`} onClick={() => analyzeSceneHeading(blocks[scene.start])}><Sparkles /></button></div>
            </div>
          ))}
        </aside>

        <section className="script-paper">
          {!numberedBlocks.length && <div className="editor-empty"><strong>Your screenplay is ready to write</strong><p>Add a scene heading to begin. You can also add action or dialogue blocks from the toolbar.</p><button className="primary" onClick={() => addBlock('scene_heading')}><Plus /> Add first scene</button></div>}
          {numberedBlocks.map((block) => (
            <div id={`script-block-${block.id}`} className={`script-block-row ${block.type}`} key={block.id}>
              {block.type === 'scene_heading' && block.sceneNumber && <span className="scene-number">{block.sceneNumber}.</span>}
              <textarea
                aria-label={blockLabels[block.type]}
                value={block.text}
                onChange={(event) => updateBlock(block.id, { text: event.target.value })}
                onFocus={(event) => {
                  const containingScene = sceneRanges.find((scene) => scene.blocks.some((sceneBlock) => sceneBlock.id === block.id))
                  if (containingScene) setActiveSceneId(containingScene.id)
                  const target = event.currentTarget
                  setSelectedText({ blockId: block.id, start: target.selectionStart, end: target.selectionEnd, text: target.value.slice(target.selectionStart, target.selectionEnd) })
                }}
                onSelect={(event) => {
                  const target = event.currentTarget
                  const containingScene = sceneRanges.find((scene) => scene.blocks.some((sceneBlock) => sceneBlock.id === block.id))
                  if (containingScene) setActiveSceneId(containingScene.id)
                  setSelectedText({ blockId: block.id, start: target.selectionStart, end: target.selectionEnd, text: target.value.slice(target.selectionStart, target.selectionEnd) })
                }}
                onBlur={() => autoFormatBlock(block.id)}
                rows={Math.max(1, block.text.split('\n').length)}
              />
              <div className="block-actions">
                <select
                  aria-label="Block type"
                  value={block.type}
                  onChange={(event) => updateBlock(block.id, { type: event.target.value as ScreenplayBlockType })}
                >
                  {Object.entries(blockLabels).map(([type, label]) => (
                    <option key={type} value={type}>{label}</option>
                  ))}
                </select>
                <button aria-label="Move block up" onClick={() => moveBlock(block.id, -1)}><ArrowUp /></button>
                <button aria-label="Move block down" onClick={() => moveBlock(block.id, 1)}><ArrowDown /></button>
                <button aria-label="Delete block" onClick={() => {
                  if (window.confirm('Delete this screenplay block? This change can be undone with Undo.')) removeBlock(block.id)
                }}><Trash2 /></button>
              </div>
            </div>
          ))}
          <button className="add-block" onClick={() => addBlock('action')}><Plus /> Add block</button>
        </section>

        <aside className={`editor-info ${assistantOpen ? 'assistant-open' : ''}`}>
          <strong>Writing progress</strong>
          <div><span>Words</span><b>{wordCount}</b></div>
          <div><span>Est. pages</span><b>{pageCount}</b></div>
          <div><span>Scenes</span><b>{numberedBlocks.filter((block) => block.type === 'scene_heading').length}</b></div>
          <div><span>Last saved</span><b>{lastSavedAt}</b></div>
          <div className="assistant-heading"><strong><Bot size={15} /> Writing assistant</strong><button aria-label="Close writing assistant" onClick={() => setAssistantOpen(false)}><X size={15} /></button></div>
          <label className="assistant-field">Help me…<select value={assistantMode} onChange={(event) => { setAssistantMode(event.target.value as typeof assistantMode); setAssistantSuggestion(null); setAssistantReview(null); setAssistantError('') }}>
            <option value="continue">Continue a scene</option><option value="dialogue">Improve dialogue</option><option value="rewrite">Rewrite selected text</option><option value="expand">Expand a scene</option><option value="shorten">Shorten a scene</option><option value="emotion">Improve emotional impact</option><option value="motivation">Review character motivation</option>
          </select></label>
          {assistantMode !== 'motivation' && <>
            <label className="assistant-field">Scene to work on<select value={activeScene?.id || ''} onChange={(event) => setActiveSceneId(event.target.value)}>{sceneRanges.map((scene, index) => <option value={scene.id} key={scene.id}>Scene {index + 1}: {scene.heading}</option>)}</select></label>
            <label className="assistant-field">What should change?<textarea value={assistantObjective} onChange={(event) => setAssistantObjective(event.target.value)} placeholder="Describe the effect you want…" /></label>
            {selectedText?.text.trim() && <p className="assistant-selection">Selected text will be used as the source.</p>}
          </>}
          <button className="primary assistant-generate" disabled={assistantLoading || (!sceneRanges.length && !selectedText?.text.trim() && assistantMode !== 'motivation')} onClick={() => void generateAssistantSuggestion()}>{assistantLoading ? 'Preparing suggestion…' : <><Sparkles size={14} /> {assistantMode === 'motivation' ? 'Review motivation' : 'Create suggestion'}</>}</button>
          {assistantError && <p className="assistant-error" role="alert">{assistantError}</p>}
          {assistantReview && <div className="assistant-review" role="status"><strong>{assistantReview.summary || 'Character review ready'}</strong>{(assistantReview.findings || []).slice(0, 4).map((item: any, index: number) => <article key={index}><b>{item.title}</b><p>{item.description}</p>{item.recommendation && <small>{item.recommendation}</small>}</article>)}</div>}
          {assistantSuggestion && <div className="assistant-preview"><strong>Suggestion preview</strong><p>{assistantSuggestion.scene_summary}</p><div className="assistant-preview-text">{assistantSuggestion.blocks.map((block: ScreenplayBlock, index: number) => <p className={block.type} key={`${block.type}-${index}`}>{block.text}</p>)}</div><small>Your screenplay stays unchanged until you choose an action.</small><div className="assistant-preview-actions">{selectedText?.text.trim() ? <button className="primary" onClick={() => void applyAssistantSuggestion('replace')}><Check size={14} /> Replace selection</button> : <button className="primary" onClick={() => void applyAssistantSuggestion('replace')}><Check size={14} /> Replace scene</button>}<button className="secondary" onClick={() => void applyAssistantSuggestion('append')}>Add as new scene</button><button className="secondary" onClick={() => setAssistantSuggestion(null)}>Dismiss</button></div></div>}
        </aside>
      </div>
    </div>
  )
}
