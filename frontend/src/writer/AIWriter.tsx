import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, FilePlus2, WandSparkles } from 'lucide-react'
import type { ScreenplayBlock } from '../editor/types'
import { blocksToScreenplayText, screenplayTextToBlocks } from '../editor/parser'
import { GuidePanel, HelpTip } from '../components/Guidance'

interface Props {
  screenplayId: number | null
  screenplayTitle: string
  initialText: string
  initialBlocks: ScreenplayBlock[]
  initialGenre: string
  initialTone: string
  onDraftCreated: (screenplay: any) => void
  onInsertBlocks: (blocks: ScreenplayBlock[], mode: 'append' | 'replace') => void
  onOpenScreenplay: () => void
}

export default function AIWriter(props: Props) {
  const [idea, setIdea] = useState('')
  const [premise, setPremise] = useState('')
  const [characterNotes, setCharacterNotes] = useState('')
  const [genre, setGenre] = useState(props.initialGenre)
  const [tone, setTone] = useState(props.initialTone)
  const [language, setLanguage] = useState('English')
  const [length, setLength] = useState<'Short film'|'Feature film'|'Limited series'>('Short film')
  const [story, setStory] = useState<any>(null)
  const [storyJson, setStoryJson] = useState('')
  const [sceneObjective, setSceneObjective] = useState('')
  const [emotionalIntensity, setEmotionalIntensity] = useState<'Low'|'Moderate'|'High'|'Peak'>('Moderate')
  const [rewriteAction, setRewriteAction] = useState<'Generate'|'Regenerate'|'Rewrite'|'Expand'|'Shorten'|'Improve dialogue'|'Continue'>('Generate')
  const [sceneText, setSceneText] = useState('')
  const [generatedScene, setGeneratedScene] = useState<any>(null)
  const [previousSummaries, setPreviousSummaries] = useState('')
  const [timelineContext, setTimelineContext] = useState('')
  const [unresolvedConflicts, setUnresolvedConflicts] = useState('')
  const [loadingStory, setLoadingStory] = useState(false)
  const [loadingScene, setLoadingScene] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [activeStep, setActiveStep] = useState(1)

  useEffect(() => {
    if (story) setStoryJson(JSON.stringify(story, null, 2))
  }, [story])

  const progress = useMemo(() => Math.round(((activeStep - 1) / 5) * 100), [activeStep])

  async function createDraft(blocks: ScreenplayBlock[] = []) {
    setError(''); setStatus('')
    const title = story?.title || props.screenplayTitle || 'Untitled screenplay'
    if (!title.trim()) { setError('Add a title or generate a story plan first.'); return null }
    try {
      const existing = props.screenplayId
      const screenplay = blocks.length
        ? blocksToScreenplayText(blocks)
        : story?.synopsis || idea
      const body = {
        title,
        screenplay,
        genre,
        tone,
        editor_blocks: blocks,
      }
      const res = await fetch(existing ? `/api/screenplays/${existing}` : '/api/screenplays', {
        method: existing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!res.ok) throw new Error((await res.json()).detail || 'Could not save screenplay draft')
      const saved = await res.json()
      props.onDraftCreated(saved)
      setStatus('Screenplay draft saved')
      return saved
    } catch (e: any) { setError(e.message); return null }
  }

  async function openScreenplay() {
    if (!props.screenplayId) {
      const saved = await createDraft()
      if (!saved) return
    }
    setActiveStep(6)
    props.onOpenScreenplay()
  }

  async function generateStory() {
    if (idea.trim().length < 20) { setError('Enter at least a short film idea.') ; return }
    setLoadingStory(true); setError(''); setStatus('Generating story plan...')
    try {
      const res = await fetch('/api/writer/story', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idea, premise, genre, tone, language, length, character_notes: characterNotes }),
      })
      if (!res.ok) throw new Error((await res.json()).detail || 'Story generation failed')
      const result = await res.json()
      setStory(result)
      setStatus('Story plan ready for review')
      setActiveStep(4)
    } catch (e: any) { setError(e.message); setStatus('') }
    finally { setLoadingStory(false) }
  }

  function applyStoryEdit(field: string, value: any) {
    setStory((current: any) => ({ ...current, [field]: value }))
  }

  function applyCharacterEdit(role: 'protagonist' | 'antagonist', field: string, value: string) {
    setStory((current: any) => ({ ...current, [role]: { ...current[role], [field]: value } }))
  }

  function applySupportingCharacterEdit(index: number, field: string, value: string) {
    setStory((current: any) => ({
      ...current,
      supporting_characters: current.supporting_characters.map((character: any, characterIndex: number) =>
        characterIndex === index ? { ...character, [field]: value } : character,
      ),
    }))
  }

  function applyPlotPointEdit(index: number, field: string, value: string) {
    setStory((current: any) => ({
      ...current,
      plot_points: current.plot_points.map((point: any, pointIndex: number) =>
        pointIndex === index ? { ...point, [field]: value } : point,
      ),
    }))
  }

  function applyStructureEdit(field: string, value: string) {
    setStory((current: any) => ({
      ...current,
      three_act_structure: { ...current.three_act_structure, [field]: value },
    }))
  }

  async function generateScene() {
    if (sceneObjective.trim().length < 1) { setError('Add a scene objective.') ; return }
    const title = story?.title || props.screenplayTitle || 'Untitled screenplay'
    const storyBrief = storyJson || premise || idea
    setLoadingScene(true); setError(''); setStatus('Generating scene...')
    try {
      const res = await fetch('/api/writer/scene', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          genre,
          tone,
          language,
          story_brief: storyBrief,
          scene_objective: sceneObjective,
          emotional_intensity: emotionalIntensity,
          rewrite_action: rewriteAction,
          previous_scene_summaries: previousSummaries.split('\n').map((item) => item.trim()).filter(Boolean),
          character_context: story?.protagonist || story?.supporting_characters ? [
            story?.protagonist,
            story?.antagonist,
            ...(story?.supporting_characters || []),
          ].filter(Boolean) : [],
          timeline_context: timelineContext.split('\n').map((item) => item.trim()).filter(Boolean),
          unresolved_conflicts: unresolvedConflicts.split('\n').map((item) => item.trim()).filter(Boolean),
          existing_scene_text: sceneText,
        }),
      })
      if (!res.ok) throw new Error((await res.json()).detail || 'Scene generation failed')
      const result = await res.json()
      setGeneratedScene(result)
      setStatus('Scene ready for review')
      setActiveStep(5)
    } catch (e: any) { setError(e.message); setStatus('') }
    finally { setLoadingScene(false) }
  }

  function convertGeneratedBlocks(): ScreenplayBlock[] {
    if (!generatedScene?.blocks) return []
    return generatedScene.blocks.map((block: any, index: number) => ({
      id: `writer-${Date.now()}-${index}`,
      type: block.type,
      text: block.text,
    }))
  }

  async function insertGenerated(mode: 'append' | 'replace') {
    const blocks = convertGeneratedBlocks()
    if (!blocks.length) { setError('Generate a scene before inserting it.') ; return }
    if (mode === 'replace' && !window.confirm('Replace all current screenplay content with this generated scene? This cannot be undone from this screen.')) return
    const existing = props.screenplayId
    const existingBlocks = props.initialBlocks.length
      ? props.initialBlocks
      : screenplayTextToBlocks(props.initialText)
    if (existing) {
      try {
        const snapshot = await fetch(`/api/screenplays/${existing}/snapshots`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            label: mode === 'append' ? 'Before appended AI scene' : 'Before replaced AI scene',
            reason: 'AI Writer checkpoint',
          }),
        })
        if (!snapshot.ok) throw new Error((await snapshot.json()).detail || 'Could not create revision snapshot')
      } catch (e: any) {
        setError(e.message)
        return
      }
    }
    const nextBlocks = mode === 'append' && existing ? [...existingBlocks, ...blocks] : blocks
    const saved = await createDraft(nextBlocks)
    if (!saved) return
    props.onInsertBlocks(blocks, mode)
    setStatus(mode === 'append' ? 'Generated scene appended to editor' : 'Generated scene placed for replacement')
  }

  return (
    <div className="page ai-writer">
      <div className="page-heading">
        <div><p className="eyebrow">CREATE SCREENPLAY</p><h1>Let’s build your story</h1><p>Move through each step at your own pace. You can revise your story before writing scenes.</p></div>
      </div>

      <nav className="writer-stepper" aria-label="Screenplay creation steps">
        {[
          'Your idea', 'Story setup', 'Build your story', 'Review', 'Generate scenes', 'Open screenplay',
        ].map((label, index) => {
          const number = index + 1
          const available = number <= activeStep
          return <button key={label} className={`writer-step ${activeStep === number ? 'active' : ''} ${number < activeStep ? 'complete' : ''}`} disabled={!available} onClick={() => setActiveStep(number)}>
            <span>{number < activeStep ? '✓' : number}</span><strong>{label}</strong>
          </button>
        })}
      </nav>
      <div className="writer-progress" aria-label={`${progress}% workflow complete`}><div><i style={{ width: `${progress}%` }} /></div><span>Step {activeStep} of 6</span></div>
      {error && <div className="error-box">{error}</div>}
      {status && <div className="writer-status">{status}</div>}

      <section className="panel writer-stage">
        {activeStep === 1 && <>
          <div className="writer-stage-heading"><span>STEP 1</span><h2>Your idea</h2><p>Describe the story you want to tell in your own words. It can be a single sentence.</p></div>
          <label className="writer-field">What is your screenplay about?<textarea autoFocus value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="For example: A lighthouse keeper discovers a rescue boat drifting toward the rocks during a storm." /></label>
          <label className="writer-field">Anything else you already know? <span className="optional">Optional</span><textarea value={premise} onChange={(e) => setPremise(e.target.value)} placeholder="Add a theme, a twist, or a detail you want to keep." /></label>
          <div className="writer-stage-actions"><span>{idea.trim().length < 20 ? 'A little more detail helps us shape your story.' : 'Good start. You can refine the story plan later.'}</span><button className="primary" disabled={idea.trim().length < 20} onClick={() => setActiveStep(2)}>Next: Story setup <ArrowRight size={16} /></button></div>
        </>}

        {activeStep === 2 && <>
          <div className="writer-stage-heading"><span>STEP 2</span><h2>Story setup</h2><p>Choose a few creative guidelines. You can change these later.</p></div>
          <div className="writer-setup-grid">
            <label>Genre <HelpTip label="Genre">The broad kind of story, such as drama, comedy or thriller.</HelpTip><select value={genre} onChange={(e) => setGenre(e.target.value)}><option>Drama</option><option>Thriller</option><option>Comedy</option><option>Science Fiction</option><option>Horror</option><option>Romance</option></select></label>
            <label>Tone <HelpTip label="Tone">The feeling or mood you want the story to have.</HelpTip><select value={tone} onChange={(e) => setTone(e.target.value)}><option>Cinematic</option><option>Dark</option><option>Hopeful</option><option>Comedic</option><option>Intimate</option></select></label>
            <label>Language <HelpTip label="Language">Choose the language for the story plan and generated scenes.</HelpTip><select value={language} onChange={(e) => setLanguage(e.target.value)}><option>English</option><option>Spanish</option><option>French</option><option>Hindi</option></select></label>
            <label>Length <HelpTip label="Screenplay length">Choose a short film, feature film or limited series as a guide for the story’s size.</HelpTip><select value={length} onChange={(e) => setLength(e.target.value as any)}><option>Short film</option><option>Feature film</option><option>Limited series</option></select></label>
          </div>
          <label className="writer-field">Character ideas <span className="optional">Optional</span><textarea value={characterNotes} onChange={(e) => setCharacterNotes(e.target.value)} placeholder="Names, motivations, or relationships you want included." /></label>
          <div className="writer-stage-actions"><button className="secondary" onClick={() => setActiveStep(1)}>Back</button><button className="primary" onClick={() => setActiveStep(3)}>Next: Build your story <ArrowRight size={16} /></button></div>
        </>}

        {activeStep === 3 && <>
          <div className="writer-stage-heading"><span>STEP 3</span><h2>Build your story</h2><p>CineMind will turn your idea and choices into a story plan. Nothing is added to your screenplay until you choose to continue.</p></div>
          <div className="writer-idea-summary"><strong>Your idea</strong><p>{idea}</p><small>{genre} · {tone} · {length} · {language}</small></div>
          <div className="writer-stage-actions"><button className="secondary" onClick={() => setActiveStep(2)}>Back</button><button className="primary" disabled={loadingStory} onClick={generateStory}><WandSparkles size={16} /> {loadingStory ? 'Building your story…' : 'Generate story plan'}</button></div>
        </>}

        {activeStep === 4 && story && <>
          <div className="writer-stage-heading"><span>STEP 4</span><h2>Review your story</h2><p>Edit anything that doesn’t feel right. Your screenplay is not created until you choose to open it.</p></div>
          <GuidePanel title="What to review">Check the characters, story summary and key turning points. A logline is a one-sentence summary of the central story. Edit any field before moving on.</GuidePanel>
          <div className="story-plan-form">
            <label>Screenplay title<input value={story.title || ''} onChange={(e) => applyStoryEdit('title', e.target.value)} /></label>
            <label>Logline <HelpTip label="Logline">A short, one-sentence description of the main character, their goal and the central challenge.</HelpTip><textarea value={story.logline || ''} onChange={(e) => applyStoryEdit('logline', e.target.value)} /></label>
            <label>Story summary<textarea value={story.synopsis || ''} onChange={(e) => applyStoryEdit('synopsis', e.target.value)} /></label>
            <label>Main conflict<textarea value={story.main_conflict || ''} onChange={(e) => applyStoryEdit('main_conflict', e.target.value)} /></label>
            <div className="story-character-edit">
              {(['protagonist', 'antagonist'] as const).map((role) => <article key={role}><h3>{role === 'protagonist' ? 'Protagonist' : 'Antagonist'} <HelpTip label={role === 'protagonist' ? 'Protagonist' : 'Antagonist'}>{role === 'protagonist' ? 'The main character whose choices drive the story.' : 'The person or force creating the main opposition.'}</HelpTip></h3>
                <label>Name<input value={story[role]?.name || ''} onChange={(e) => applyCharacterEdit(role, 'name', e.target.value)} /></label>
                <label>Motivation<textarea value={story[role]?.motivation || ''} onChange={(e) => applyCharacterEdit(role, 'motivation', e.target.value)} /></label>
                <label>Character change<textarea value={story[role]?.arc || ''} onChange={(e) => applyCharacterEdit(role, 'arc', e.target.value)} /></label>
              </article>)}
            </div>
            {(story.supporting_characters || []).length > 0 && <div className="story-supporting"><h3>Supporting characters</h3>{story.supporting_characters.map((character: any, index: number) => <article key={`${character.name}-${index}`}><label>Name<input value={character.name || ''} onChange={(e) => applySupportingCharacterEdit(index, 'name', e.target.value)} /></label><label>Motivation<textarea value={character.motivation || ''} onChange={(e) => applySupportingCharacterEdit(index, 'motivation', e.target.value)} /></label></article>)}</div>}
            <div className="story-structure-edit"><h3>Three-act structure</h3>{Object.entries(story.three_act_structure || {}).map(([key, value]) => <label key={key}>{key.replaceAll('_', ' ')}<textarea value={String(value)} onChange={(e) => applyStructureEdit(key, e.target.value)} /></label>)}</div>
            {(story.plot_points || []).length > 0 && <div className="story-structure-edit"><h3>Major plot points</h3>{story.plot_points.map((point: any, index: number) => <article key={`${point.name}-${index}`}><label>Moment<input value={point.name || ''} onChange={(e) => applyPlotPointEdit(index, 'name', e.target.value)} /></label><label>What happens<textarea value={point.description || ''} onChange={(e) => applyPlotPointEdit(index, 'description', e.target.value)} /></label></article>)}</div>}
            <label>Midpoint <HelpTip label="Midpoint">A major event near the middle that changes the direction of the story.</HelpTip><textarea value={story.midpoint || ''} onChange={(e) => applyStoryEdit('midpoint', e.target.value)} /></label>
            <label>Climax <HelpTip label="Climax">The decisive, most intense moment when the main conflict comes to a head.</HelpTip><textarea value={story.climax || ''} onChange={(e) => applyStoryEdit('climax', e.target.value)} /></label>
            <label>Ending <HelpTip label="Ending">Show what changes after the main conflict and where the characters end up.</HelpTip><textarea value={story.ending || ''} onChange={(e) => applyStoryEdit('ending', e.target.value)} /></label>
          </div>
          <div className="writer-stage-actions"><button className="secondary" onClick={() => setActiveStep(3)}>Back</button><button className="primary" onClick={() => setActiveStep(5)}>Looks good — generate scenes <ArrowRight size={16} /></button></div>
        </>}

        {activeStep === 5 && story && <>
          <div className="writer-stage-heading"><span>STEP 5</span><h2>Generate scenes</h2><p>Describe what should happen next. Each scene is generated for you to review before it is added.</p></div>
          <GuidePanel title="One scene at a time">Describe the scene’s purpose in your own words. The preview appears below; choose “Add scene &amp; open screenplay” only when you are ready to put it in your draft.</GuidePanel>
          <label className="writer-field">What should happen in this scene?<textarea value={sceneObjective} onChange={(e) => setSceneObjective(e.target.value)} placeholder="For example: Mara spots the boat and must decide whether to risk the only radio." /></label>
          <div className="writer-setup-grid">
            <label>Scene approach <HelpTip label="Scene approach">Choose whether to create a new scene or change the scene text you provide.</HelpTip><select value={rewriteAction} onChange={(e) => setRewriteAction(e.target.value as any)}><option>Generate</option><option>Regenerate</option><option>Rewrite</option><option>Expand</option><option>Shorten</option><option>Improve dialogue</option><option>Continue</option></select></label>
            <label>Emotional intensity <HelpTip label="Emotional intensity">Set how strongly the scene’s feelings should come across.</HelpTip><select value={emotionalIntensity} onChange={(e) => setEmotionalIntensity(e.target.value as any)}><option>Low</option><option>Moderate</option><option>High</option><option>Peak</option></select></label>
          </div>
          <details className="writer-continuity"><summary>Continuity details <span>Optional — add story facts to help keep scenes consistent</span></summary>
            <label className="writer-field">Previous scene summaries<textarea value={previousSummaries} onChange={(e) => setPreviousSummaries(e.target.value)} placeholder="One summary per line" /></label>
            <label className="writer-field">Timeline and established events<textarea value={timelineContext} onChange={(e) => setTimelineContext(e.target.value)} placeholder="One story fact per line" /></label>
            <label className="writer-field">Unresolved conflicts<textarea value={unresolvedConflicts} onChange={(e) => setUnresolvedConflicts(e.target.value)} placeholder="One conflict per line" /></label>
            {rewriteAction !== 'Generate' && <label className="writer-field">Existing scene text<textarea value={sceneText} onChange={(e) => setSceneText(e.target.value)} placeholder="Paste the scene to rewrite, expand or shorten" /></label>}
          </details>
          <div className="writer-stage-actions"><button className="secondary" onClick={() => setActiveStep(4)}>Back to story</button><div className="writer-next-actions"><button className="secondary" onClick={() => setActiveStep(6)}>Next: Open screenplay</button><button className="primary" disabled={loadingScene || !sceneObjective.trim()} onClick={generateScene}><WandSparkles size={16} /> {loadingScene ? 'Generating scene…' : generatedScene ? 'Generate another scene' : 'Generate scene'}</button></div></div>
          {generatedScene && <section className="writer-preview"><div className="writer-preview-heading"><div><span>SCENE PREVIEW</span><h3>{generatedScene.scene_heading}</h3></div><div className="writer-preview-actions"><button className="primary" onClick={() => insertGenerated('append')}>Add scene &amp; open screenplay</button></div></div><div className="generated-blocks">{generatedScene.blocks.map((block: any, index: number) => <div className={`generated-block ${block.type}`} key={index}><span>{block.type.replace('_',' ')}</span><p>{block.text}</p></div>)}</div>{generatedScene.continuity_notes?.length > 0 && <div className="continuity-notes"><strong>Continuity notes</strong>{generatedScene.continuity_notes.map((note: string, index: number) => <p key={index}>{note}</p>)}</div>}</section>}
        </>}

        {activeStep === 6 && <>
          <div className="writer-stage-heading"><span>STEP 6</span><h2>Open your screenplay</h2><p>Your approved story plan will be saved as a screenplay draft. Continue writing or use the editor to shape it further.</p></div>
          <div className="writer-open-summary"><FilePlus2 size={26} /><div><strong>{story?.title || props.screenplayTitle || 'New screenplay draft'}</strong><span>{props.screenplayId ? 'This existing screenplay will be reopened. No duplicate is created.' : 'A new screenplay draft will be created from your approved story plan.'}</span></div></div>
          <div className="writer-stage-actions"><button className="secondary" onClick={() => setActiveStep(5)}>Back to scenes</button><button className="primary" onClick={openScreenplay}>Open screenplay editor <ArrowRight size={16} /></button></div>
        </>}
      </section>
    </div>
  )
}
