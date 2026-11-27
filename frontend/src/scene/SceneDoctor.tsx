import { useEffect, useMemo, useState } from 'react'
import { Bot, Clapperboard, RefreshCw } from 'lucide-react'
import { GuidePanel, HelpTip } from '../components/Guidance'

interface Props {
  screenplayId: number | null
  screenplayTitle: string
  initialSceneReference?: string
  initialSceneText?: string
  onOpenScreenplays: () => void
}

export default function SceneDoctor(props: Props) {
  const [analysisType, setAnalysisType] = useState<'scene' | 'dialogue' | 'sequence' | 'emotional'>('scene')
  const [sceneReference, setSceneReference] = useState(props.initialSceneReference || '')
  const [sceneText, setSceneText] = useState(props.initialSceneText || '')
  const [sequenceText, setSequenceText] = useState('')
  const [history, setHistory] = useState<any[]>([])
  const [current, setCurrent] = useState<any>(null)
  const [loading, setLoading] = useState(false)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')

  useEffect(() => {
    if (props.initialSceneReference) setSceneReference(props.initialSceneReference)
    if (props.initialSceneText) setSceneText(props.initialSceneText)
  }, [props.initialSceneReference, props.initialSceneText])

  async function loadHistory() {
    if (!props.screenplayId) { setHistory([]); return }
    setLoading(true); setError('')
    try {
      const res = await fetch(`/api/screenplays/${props.screenplayId}/scene-analysis`, {})
      if (!res.ok) throw new Error((await res.json()).detail || 'Could not load scene analysis')
      const records = await res.json()
      setHistory(records)
      if (!current && records.length) setCurrent(records[0])
    } catch (e: any) { setError(e.message) }
    finally { setLoading(false) }
  }

  useEffect(() => { loadHistory() }, [props.screenplayId])

  async function runAnalysis() {
    if (!props.screenplayId) { setError('Save or open a screenplay before scene analysis.') ; return }
    setRunning(true); setError(''); setStatus('')
    try {
      const res = await fetch(`/api/screenplays/${props.screenplayId}/scene-analysis`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          analysis_type: analysisType,
          scene_reference: sceneReference,
          scene_text: sceneText,
          sequence_text: sequenceText,
        }),
      })
      if (!res.ok) throw new Error((await res.json()).detail || 'Scene analysis failed')
      const record = await res.json()
      setCurrent(record)
      await loadHistory()
      setStatus('Analysis complete. Review the findings and decide what, if anything, to change.')
    } catch (e: any) { setError(e.message) }
    finally { setRunning(false) }
  }

  async function decideSuggestion(databaseId: number, decision: 'accepted' | 'rejected') {
    setError('')
    try {
      const res = await fetch(`/api/scene-suggestions/${databaseId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      })
      if (!res.ok) throw new Error((await res.json()).detail || 'Could not save suggestion decision')
      setCurrent((value: any) => value ? ({
        ...value,
        suggestions: value.suggestions.map((suggestion: any) =>
          suggestion.database_id === databaseId ? { ...suggestion, decision } : suggestion
        ),
      }) : value)
      await loadHistory()
    } catch (e: any) { setError(e.message) }
  }

  const findingCount = useMemo(() => current?.findings?.length || 0, [current])

  return (
    <div className="page scene-doctor">
      <div className="page-heading">
        <div><p className="eyebrow">SCENE & SEQUENCE DOCTOR</p><h1>{props.screenplayTitle || 'Scene Improvement Studio'}</h1><p>Get focused feedback on a scene or connected sequence. Your original stays unchanged.</p></div>
      </div>
      {!props.screenplayId && <div className="panel empty-results scene-no-script"><Clapperboard /><strong>Choose a screenplay first</strong><p>Scene analysis needs a saved screenplay. Open one from your library, then come back here.</p><button className="primary" onClick={props.onOpenScreenplays}>Open my screenplays</button></div>}
      {props.screenplayId && <>
        {error && <div className="error-box">{error}</div>}
        {status && <div className="success-message" role="status">{status}</div>}
        <GuidePanel title="What to do next">Choose what you want feedback on, select a scene or paste its text, then click Analyze. Review suggestions before making any changes in your editor.</GuidePanel>
        <div className="scene-doctor-layout">
          <aside className="panel scene-input-panel">
            <div className="panel-heading"><div><p className="eyebrow">INPUT</p><h2>Analyze</h2></div></div>
            <label>What would you like reviewed? <HelpTip label="Analysis type">Choose scene feedback, dialogue, a connected group of scenes, or emotional impact.</HelpTip><select value={analysisType} onChange={(e) => setAnalysisType(e.target.value as any)}><option value="scene">Scene Doctor</option><option value="dialogue">Dialogue Doctor</option><option value="sequence">Sequence Analyzer</option><option value="emotional">Emotional Impact</option></select></label>
            <label>Scene reference <HelpTip label="Scene reference">A scene heading or number helps identify where this text appears.</HelpTip><input value={sceneReference} onChange={(e) => setSceneReference(e.target.value)} placeholder="Scene 1 or INT. ROOM - NIGHT" /></label>
            <label>{analysisType === 'sequence' ? 'Connected sequence' : 'Scene text'}<textarea value={analysisType === 'sequence' ? sequenceText : sceneText} onChange={(e) => analysisType === 'sequence' ? setSequenceText(e.target.value) : setSceneText(e.target.value)} placeholder="Paste or select the exact scene text..." /></label>
            <button className="primary" disabled={running} onClick={runAnalysis}>{running ? 'Analyzing...' : 'Analyze'}</button>
          </aside>

          <section className="panel scene-results">
            <div className="panel-heading"><div><p className="eyebrow">ANALYSIS</p><h2>{current?.scene_reference || 'No result selected'}</h2></div><button className="editor-icon" onClick={loadHistory}><RefreshCw /></button></div>
            {loading && <div className="scene-loading" role="status">Loading saved feedback…</div>}
            {running && <div className="scene-loading" role="status">Reviewing the scene… This can take a moment.</div>}
            {!loading && !running && !current && <div className="empty-results" style={{ height: 420 }}><Bot /><strong>No feedback yet</strong><p>Choose an analysis type, add a scene, then click Analyze to get started.</p></div>}
            {current && <div className="scene-result-content">
              <div className="scene-summary"><strong>{current.summary}</strong><span>{findingCount} findings</span></div>
              <div className="scene-metrics">
                {['scene_purpose','conflict','pacing','emotional_impact','story_advancement','sequence_objective','tension_progression'].map((key) => current[key] ? <article key={key}><span>{key.replaceAll('_',' ')}</span><p>{current[key]}</p></article> : null)}
              </div>
              {current.findings?.length > 0 && <section><h3>Findings</h3>{current.findings.map((finding: any, index: number) => <article className="scene-finding" key={index}><div>{finding.type || 'finding'}</div><strong>{finding.title}</strong><p>{finding.explanation}</p><small>{finding.recommendation}</small>{finding.scene_reference && <b>{finding.scene_reference}</b>}</article>)}</section>}
              {current.suggestions?.length > 0 && <section><h3>Alternative versions</h3>{current.suggestions.map((suggestion: any) => <article className="scene-alternative" key={suggestion.database_id || suggestion.id}>
                <div className="alternative-heading"><span>{suggestion.category}</span><strong>{suggestion.decision || 'pending'}</strong></div>
                <div className="alternative-comparison"><div><small>ORIGINAL</small><p>{suggestion.original || 'No exact original excerpt identified'}</p></div><div><small>SUGGESTED</small><p>{suggestion.suggested}</p></div></div>
                <b>{suggestion.explanation}</b>
                {suggestion.database_id && suggestion.decision === 'pending' && <div className="alternative-actions"><button className="reject" onClick={() => decideSuggestion(suggestion.database_id, 'rejected')}>Reject</button><button className="accept" onClick={() => decideSuggestion(suggestion.database_id, 'accepted')}>Accept</button></div>}
              </article>)}</section>}
            </div>}
          </section>

          <aside className="panel scene-history"><div className="panel-heading"><div><p className="eyebrow">HISTORY</p><h2>Saved analyses</h2></div></div>{history.length === 0 && <div className="character-empty">Your completed scene analyses will be saved here.</div>}<div className="scene-history-list">{history.map((record) => <button className={current?.id === record.id ? 'active' : ''} key={record.id} onClick={() => setCurrent(record)}><span>{record.analysis_type}</span><strong>{record.scene_reference || 'Scene analysis'}</strong><small>{new Date(record.created_at).toLocaleString()}</small></button>)}</div></aside>
        </div>
      </>}
    </div>
  )
}
