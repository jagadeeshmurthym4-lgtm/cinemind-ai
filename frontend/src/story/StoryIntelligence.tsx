import { useEffect, useMemo, useState } from 'react'
import { Activity, Bot, RefreshCw, TriangleAlert } from 'lucide-react'
import { GuidePanel, HelpTip } from '../components/Guidance'

interface Props {
  screenplayId: number | null
  screenplayTitle: string
  onOpenScreenplays: () => void
}

const scoreLabels: Record<string, string> = {
  plot_coherence: 'Plot coherence',
  conflict: 'Conflict',
  stakes: 'Stakes',
  pacing: 'Pacing',
  emotional_impact: 'Emotional impact',
  story_structure: 'Story structure',
}

export default function StoryIntelligence({ screenplayId, screenplayTitle, onOpenScreenplays }: Props) {
  const [analyses, setAnalyses] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')

  async function loadAnalyses() {
    if (!screenplayId) { setAnalyses([]); return }
    setLoading(true); setError('')
    try {
      const res = await fetch(`/api/screenplays/${screenplayId}/story-analysis`, {})
      if (!res.ok) throw new Error((await res.json()).detail || 'Could not load story analysis')
      setAnalyses(await res.json())
    } catch (e: any) { setError(e.message) }
    finally { setLoading(false) }
  }

  useEffect(() => { loadAnalyses() }, [screenplayId])

  async function runAnalysis() {
    if (!screenplayId) { setError('Save or open a screenplay before running Story Intelligence.') ; return }
    setRunning(true); setError('')
    try {
      const res = await fetch(`/api/screenplays/${screenplayId}/story-analysis`, {
        method: 'POST',
      })
      if (!res.ok) throw new Error((await res.json()).detail || 'Story analysis failed')
      await res.json()
      await loadAnalyses()
    } catch (e: any) { setError(e.message) }
    finally { setRunning(false) }
  }

  const analysis = analyses[0] || null
  const structure = analysis?.structure || {}
  const plotIssues = analysis?.plot_issues || []
  const timeline = analysis?.timeline || []
  const pacing = analysis?.pacing || []
  const scores = analysis?.scores || {}
  const scenes = analysis?.scenes || []

  const structureMilestones = useMemo(() => [
    ['Setup', structure.setup],
    ['Inciting incident', structure.inciting_incident],
    ['First plot point', structure.first_plot_point],
    ['Midpoint', structure.midpoint],
    ['Second plot point', structure.second_plot_point],
    ['Climax', structure.climax],
    ['Resolution', structure.resolution],
  ], [structure])

  return (
    <div className="page story-intelligence">
      <div className="page-heading">
        <div><p className="eyebrow">STORY INTELLIGENCE</p><h1>{screenplayTitle || 'Story analysis'}</h1><p>Understand story structure, continuity, pacing and plot development.</p></div>
        <button className="primary" disabled={!screenplayId || running} onClick={runAnalysis}><Bot /> {running ? 'Analyzing...' : 'Run story analysis'}</button>
      </div>

      {!screenplayId && <div className="panel empty-results story-no-script"><Activity /><strong>Choose a screenplay first</strong><p>Story Intelligence reviews a saved screenplay. Open one from your library to begin.</p><button className="primary" onClick={onOpenScreenplays}>Open my screenplays</button></div>}
      {screenplayId && <>
        {error && <div className="error-box">{error}</div>}
        <GuidePanel title="What happens next">Choose Run story analysis. CineMind will review your full screenplay and show structure, plot, timeline and pacing notes here. Nothing in your draft is changed.</GuidePanel>
        {loading && <div className="panel story-loading">Loading story intelligence...</div>}
        {running && <div className="panel story-loading" role="status">Reading the full story… This can take a moment.</div>}
        {!loading && !running && !analysis && <div className="panel empty-results" style={{ height: 320 }}><Bot /><strong>No story analysis yet</strong><p>Choose “Run story analysis” above. Your draft will remain unchanged.</p></div>}
        {analysis && <div className="story-dashboard">
          <section className="panel story-summary"><div className="panel-heading"><div><p className="eyebrow">LATEST ANALYSIS</p><h2>Story overview</h2></div><button className="editor-icon" onClick={runAnalysis} disabled={running}><RefreshCw /></button></div><p>{analysis.summary}</p>{new Date(analysis.created_at).toLocaleString()}</section>

          <section className="panel story-timeline-panel"><div className="panel-heading"><div><p className="eyebrow">STORY STRUCTURE</p><h2>Three-act timeline <HelpTip label="Three-act structure">A simple way to view the beginning, middle and end of a story.</HelpTip></h2></div></div><div className="story-timeline">{structureMilestones.map(([label, value], index) => <div className="story-milestone" key={label}><span>{index + 1}</span><strong>{label}</strong><p>{value || 'Not identified'}</p></div>)}</div>{(structure.missing_or_weak || []).length > 0 && <div className="weak-elements"><strong>Missing or weak</strong>{structure.missing_or_weak.map((item: string, index: number) => <p key={index}>{item}</p>)}</div>}</section>

          <section className="panel plot-issues-panel"><div className="panel-heading"><div><p className="eyebrow">PLOT INTELLIGENCE</p><h2>Plot issues</h2></div></div>{plotIssues.length === 0 && <div className="empty-results" style={{ height: 180 }}><strong>No plot issues identified</strong></div>}<div className="plot-issue-list">{plotIssues.map((issue: any, index: number) => <article className="plot-issue" key={index}><div className={`issue-certainty ${issue.certainty}`}>{issue.certainty}</div><strong>{issue.title}</strong><p>{issue.explanation}</p>{issue.scene_references?.length > 0 && <small>{issue.scene_references.join(' · ')}</small>}<b>Suggested solution: {issue.solution}</b></article>)}</div></section>

          <section className="panel pacing-panel"><div className="panel-heading"><div><p className="eyebrow">PACING</p><h2>Tension progression</h2></div></div>{pacing.length === 0 && <div className="empty-results" style={{ height: 180 }}><strong>No pacing points identified</strong></div>}<div className="pacing-chart">{pacing.map((point: any, index: number) => <div className="pacing-point" key={index}><span>{point.scene_reference}</span><div className="pacing-bar"><i style={{ height: `${Math.max(5, point.tension)}%` }} /></div><small>{point.length_assessment}</small></div>)}</div><div className="pacing-observations">{pacing.map((point: any, index: number) => <div key={index}><TriangleAlert /><p><strong>{point.scene_reference}</strong> {point.observation}</p>{point.improvement && <small>{point.improvement}</small>}</div>)}</div></section>

          <section className="panel scores-panel"><div className="panel-heading"><div><p className="eyebrow">STORY STRENGTH</p><h2>Evidence-based scores</h2></div></div><div className="score-grid">{Object.entries(scores).map(([key, value]: [string, any]) => <article className="score-card" key={key}><div><strong>{scoreLabels[key] || key}</strong><span>{value.score}/100</span></div><div className="score-track"><i style={{ width: `${value.score}%` }} /></div><p>{value.explanation}</p>{value.evidence?.length > 0 && <small>Evidence: {value.evidence.join(' · ')}</small>}{value.suggestions?.length > 0 && <b>{value.suggestions.join(' ')}</b>}</article>)}</div></section>

          <section className="panel scene-breakdown"><div className="panel-heading"><div><p className="eyebrow">SCENE-BY-SCENE</p><h2>Story breakdown</h2></div></div>{scenes.length === 0 && <div className="empty-results" style={{ height: 180 }}><strong>No scene breakdown identified</strong></div>}<div className="scene-breakdown-list">{scenes.map((scene: any, index: number) => <article key={index}><span>{scene.scene_reference}</span><div><strong>{scene.summary}</strong><p><b>Conflict:</b> {scene.conflict}</p><p><b>Emotional progression:</b> {scene.emotional_progression}</p></div></article>)}</div></section>

          {timeline.length > 0 && <section className="panel chronological-timeline"><div className="panel-heading"><div><p className="eyebrow">CONTINUITY</p><h2>Chronological timeline</h2></div></div><div className="timeline-events">{timeline.map((event: any, index: number) => <article key={index}><span>{event.scene_reference || `Event ${index + 1}`}</span><div><strong>{event.label}</strong><p>{event.time_reference}</p><small>{event.certainty}</small></div></article>)}</div></section>}
        </div>}
      </>}
    </div>
  )
}
