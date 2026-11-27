import { useEffect, useMemo, useState } from 'react'
import { Bot, Plus, RefreshCw, Trash2, UserRound } from 'lucide-react'
import { GuidePanel, HelpTip } from '../components/Guidance'

interface Character {
  id: number
  name: string
  age: string
  gender: string
  occupation: string
  backstory: string
  personality_traits: string[]
  goals: string
  motivations: string
  strengths: string
  weaknesses: string
  fears: string
  internal_conflict: string
  external_conflict: string
  role: string
  arc_beginning: string
  arc_middle: string
  arc_ending: string
  first_scene: string
  last_scene: string
}

interface Relationship {
  id: number
  source_character_id: number
  target_character_id: number
  relationship_type: string
  description: string
}

const emptyCharacter = {
  name: '',
  age: '',
  gender: '',
  occupation: '',
  backstory: '',
  personality_traits: [] as string[],
  goals: '',
  motivations: '',
  strengths: '',
  weaknesses: '',
  fears: '',
  internal_conflict: '',
  external_conflict: '',
  role: 'Supporting',
  arc_beginning: '',
  arc_middle: '',
  arc_ending: '',
  first_scene: '',
  last_scene: '',
}

export default function CharacterStudio({ screenplayId, onOpenScreenplays }: { screenplayId: number | null; onOpenScreenplays: () => void }) {
  const [characters, setCharacters] = useState<Character[]>([])
  const [relationships, setRelationships] = useState<Relationship[]>([])
  const [detected, setDetected] = useState<any[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [form, setForm] = useState(emptyCharacter)
  const [relationshipSource, setRelationshipSource] = useState<number | ''>('')
  const [relationshipTarget, setRelationshipTarget] = useState<number | ''>('')
  const [relationshipType, setRelationshipType] = useState('Friendship')
  const [relationshipDescription, setRelationshipDescription] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [aiResult, setAiResult] = useState<any>(null)
  const [aiLoading, setAiLoading] = useState(false)
  const [status, setStatus] = useState('')

  const selected = useMemo(
    () => characters.find((character) => character.id === selectedId) || null,
    [characters, selectedId],
  )

  async function load() {
    if (!screenplayId) {
      setCharacters([]); setRelationships([]); setDetected([]); return
    }
    setLoading(true); setError('')
    try {
            const [charactersRes, relationshipsRes, detectedRes] = await Promise.all([
        fetch(`/api/screenplays/${screenplayId}/characters`, {}),
        fetch(`/api/screenplays/${screenplayId}/relationships`, {}),
        fetch(`/api/screenplays/${screenplayId}/characters/detect`, {}),
      ])
      if (!charactersRes.ok || !relationshipsRes.ok || !detectedRes.ok) throw new Error('Could not load Character Studio data')
      setCharacters(await charactersRes.json())
      setRelationships(await relationshipsRes.json())
      setDetected((await detectedRes.json()).detected || [])
    } catch (e: any) { setError(e.message) }
    finally { setLoading(false) }
  }

  useEffect(() => { load() }, [screenplayId])

  useEffect(() => {
    if (selected) setForm({
      name: selected.name,
      age: selected.age,
      gender: selected.gender,
      occupation: selected.occupation,
      backstory: selected.backstory,
      personality_traits: selected.personality_traits,
      goals: selected.goals,
      motivations: selected.motivations,
      strengths: selected.strengths,
      weaknesses: selected.weaknesses,
      fears: selected.fears,
      internal_conflict: selected.internal_conflict,
      external_conflict: selected.external_conflict,
      role: selected.role,
      arc_beginning: selected.arc_beginning,
      arc_middle: selected.arc_middle,
      arc_ending: selected.arc_ending,
      first_scene: selected.first_scene,
      last_scene: selected.last_scene,
    })
  }, [selected])

  async function saveCharacter() {
    if (!screenplayId) { setError('Save or open a screenplay before creating characters.') ; return }
    if (!form.name.trim()) { setError('Character name is required.') ; return }
    setLoading(true); setError(''); setStatus('')
    try {
      const headers = { 'Content-Type': 'application/json' }
      const res = await fetch(
        selectedId ? `/api/characters/${selectedId}` : `/api/screenplays/${screenplayId}/characters`,
        {
          method: selectedId ? 'PATCH' : 'POST',
          headers,
          body: JSON.stringify(form),
        },
      )
      if (!res.ok) throw new Error((await res.json()).detail || 'Could not save character')
      const saved = await res.json()
      setSelectedId(saved.id)
      await load()
      setStatus(selectedId ? 'Character changes saved.' : 'Character added to this screenplay.')
    } catch (e: any) { setError(e.message) }
    finally { setLoading(false) }
  }

  async function deleteCharacter() {
    if (!selectedId) return
    if (!window.confirm(`Delete ${form.name || 'this character'} from this screenplay? This cannot be undone.`)) return
    setLoading(true); setError('')
    try {
      const res = await fetch(`/api/characters/${selectedId}`, { method: 'DELETE' })
      if (!res.ok) throw new Error((await res.json()).detail || 'Could not delete character')
      setSelectedId(null); setForm(emptyCharacter); await load()
      setStatus('Character deleted.')
    } catch (e: any) { setError(e.message) }
    finally { setLoading(false) }
  }

  async function importCharacter(detectedCharacter: any) {
    if (!screenplayId) return
    setLoading(true); setError('')
    try {
      const res = await fetch(`/api/screenplays/${screenplayId}/characters/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...emptyCharacter,
          name: detectedCharacter.name,
          first_scene: detectedCharacter.scene_headings[0] || '',
          last_scene: detectedCharacter.scene_headings[detectedCharacter.scene_headings.length - 1] || '',
        }),
      })
      if (!res.ok) throw new Error((await res.json()).detail || 'Could not import character')
      const character = await res.json()
      setSelectedId(character.id)
      await load()
      setStatus(`${character.name} was imported into the character list.`)
    } catch (e: any) { setError(e.message) }
    finally { setLoading(false) }
  }

  async function saveRelationship() {
    if (!screenplayId || !relationshipSource || !relationshipTarget) {
      setError('Select two characters before saving a relationship.')
      return
    }
    setLoading(true); setError('')
    try {
      const res = await fetch(`/api/screenplays/${screenplayId}/relationships`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source_character_id: relationshipSource,
          target_character_id: relationshipTarget,
          relationship_type: relationshipType,
          description: relationshipDescription,
        }),
      })
      if (!res.ok) throw new Error((await res.json()).detail || 'Could not save relationship')
      setRelationshipDescription('')
      await load()
      setStatus('Relationship added.')
    } catch (e: any) { setError(e.message) }
    finally { setLoading(false) }
  }

  async function deleteRelationship(id: number) {
    if (!window.confirm('Delete this character relationship? This cannot be undone.')) return
    setLoading(true); setError('')
    try {
      const res = await fetch(`/api/relationships/${id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error((await res.json()).detail || 'Could not delete relationship')
      await load()
      setStatus('Relationship deleted.')
    } catch (e: any) { setError(e.message) }
    finally { setLoading(false) }
  }

  async function runAI(analysisType: 'personality' | 'arc' | 'consistency') {
    if (!selectedId) { setError('Select a character before running AI analysis.') ; return }
    setAiLoading(true); setError(''); setAiResult(null)
    try {
      const res = await fetch(`/api/characters/${selectedId}/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ analysis_type: analysisType }),
      })
      if (!res.ok) throw new Error((await res.json()).detail || 'Character analysis failed')
      setAiResult(await res.json())
    } catch (e: any) { setError(e.message) }
    finally { setAiLoading(false) }
  }

  const relationshipCharacters = useMemo(() => {
    const map = new Map(characters.map((character) => [character.id, character.name]))
    return relationships.map((relationship) => ({
      ...relationship,
      sourceName: map.get(relationship.source_character_id) || 'Character',
      targetName: map.get(relationship.target_character_id) || 'Character',
    }))
  }, [characters, relationships])

  return (
    <div className="page character-studio">
      <div className="page-heading">
        <div><p className="eyebrow">CHARACTER INTELLIGENCE</p><h1>Character Studio</h1><p>Develop, connect and analyze every character in your screenplay.</p></div>
        <button className="primary" onClick={() => { setSelectedId(null); setForm(emptyCharacter) }}><Plus /> New Character</button>
      </div>

      {!screenplayId && <div className="panel empty-results character-no-script"><UserRound /><strong>Choose a screenplay first</strong><p>Character profiles belong to a screenplay. Open one from your library to begin.</p><button className="primary" onClick={onOpenScreenplays}>Open my screenplays</button></div>}

      {screenplayId && <>
        {error && <div className="error-box">{error}</div>}
        {status && <div className="success-message" role="status">{status}</div>}
        <GuidePanel title="A good next step">Add or import a character, then fill in what they want and what gets in their way. Select a character to run an optional AI review.</GuidePanel>
        <div className="character-workspace">
          <aside className="panel character-list-panel">
            <div className="panel-heading"><div><p className="eyebrow">CAST</p><h2>Characters</h2></div><button className="editor-icon" onClick={load}><RefreshCw /></button></div>
            {loading && <div className="character-loading">Loading...</div>}
            {!loading && characters.length === 0 && <div className="character-empty">No profiles yet. Add a character, or import a detected name below.</div>}
            {characters.map((character) => <button className={`character-card ${selectedId === character.id ? 'active' : ''}`} key={character.id} onClick={() => setSelectedId(character.id)}>
              <div className="character-avatar">{character.name.slice(0, 2).toUpperCase()}</div>
              <div><strong>{character.name}</strong><span>{character.role}</span></div>
            </button>)}
            {detected.length > 0 && <div className="detected-characters"><strong>Detected in screenplay</strong>{detected.filter((item) => !item.imported).map((item) => <button key={item.name} onClick={() => importCharacter(item)}>{item.name}<Plus /></button>)}</div>}
          </aside>

          <section className="panel character-detail">
            <div className="panel-heading"><div><p className="eyebrow">PROFILE</p><h2>{form.name || 'Character profile'}</h2></div>{selectedId && <button className="editor-icon danger" onClick={deleteCharacter}><Trash2 /></button>}</div>
            <div className="character-form">
              <label>Name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
              <label>Age<input value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} /></label>
              <label>Gender<input value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })} /></label>
              <label>Occupation<input value={form.occupation} onChange={(e) => setForm({ ...form, occupation: e.target.value })} /></label>
              <label>Role<select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}><option>Protagonist</option><option>Antagonist</option><option>Supporting</option><option>Other</option></select></label>
              <label className="wide">Personality traits <HelpTip label="Personality traits">Use a few words that describe how this character usually behaves.</HelpTip><input value={form.personality_traits.join(', ')} onChange={(e) => setForm({ ...form, personality_traits: e.target.value.split(',').map((trait) => trait.trim()).filter(Boolean) })} placeholder="Reserved, ambitious, protective" /></label>
              {[
                ['backstory', 'Backstory'],
                ['goals', 'Goals'],
                ['motivations', 'Motivations'],
                ['strengths', 'Strengths'],
                ['weaknesses', 'Weaknesses'],
                ['fears', 'Biggest fears'],
                ['internal_conflict', 'Internal conflict'],
                ['external_conflict', 'External conflict'],
                ['arc_beginning', 'Arc: beginning'],
                ['arc_middle', 'Arc: middle'],
                ['arc_ending', 'Arc: ending'],
              ].map(([field, label]) => <label className="wide" key={field}>{label}<textarea value={(form as any)[field]} onChange={(e) => setForm({ ...form, [field]: e.target.value })} /></label>)}
              <div className="character-form-actions"><button className="primary" onClick={saveCharacter}>{selectedId ? 'Save changes' : 'Create character'}</button></div>
            </div>
          </section>

          <aside className="panel character-tools">
            <div className="panel-heading"><div><p className="eyebrow">ANALYSIS</p><h2>AI tools <HelpTip label="Character review">Select a character, then choose the kind of feedback you want.</HelpTip></h2></div><Bot /></div>
            <div className="ai-character-actions"><button disabled={!selectedId || aiLoading} onClick={() => runAI('personality')}>Review personality</button><button disabled={!selectedId || aiLoading} onClick={() => runAI('arc')}>Review character arc</button><button disabled={!selectedId || aiLoading} onClick={() => runAI('consistency')}>Check consistency</button></div>
            {aiLoading && <div className="character-loading" role="status">Reviewing this character…</div>}
            {aiResult && <div className="ai-character-result"><strong>{aiResult.summary}</strong>{(aiResult.findings || []).map((finding: any, index: number) => <div key={index}><b>{finding.title}</b><p>{finding.description}</p><small>{finding.recommendation}</small></div>)}</div>}

            <div className="relationships"><h3>Relationships</h3>
              <select value={relationshipSource} onChange={(e) => setRelationshipSource(Number(e.target.value))}><option value="">Source character</option>{characters.map((character) => <option key={character.id} value={character.id}>{character.name}</option>)}</select>
              <select value={relationshipTarget} onChange={(e) => setRelationshipTarget(Number(e.target.value))}><option value="">Target character</option>{characters.map((character) => <option key={character.id} value={character.id}>{character.name}</option>)}</select>
              <label className="relationship-type-label">Relationship type <HelpTip label="Relationship type">Choose the main connection between these two characters.</HelpTip><select value={relationshipType} onChange={(e) => setRelationshipType(e.target.value)}>{['Family','Friendship','Romance','Rivalry','Enemy','Mentor'].map((type) => <option key={type}>{type}</option>)}</select></label>
              <input value={relationshipDescription} onChange={(e) => setRelationshipDescription(e.target.value)} placeholder="Relationship description" />
              <button className="primary" onClick={saveRelationship}>Add relationship</button>
            </div>
            <div className="relationship-list">{relationshipCharacters.map((relationship) => <div key={relationship.id}><strong>{relationship.sourceName} — {relationship.targetName}</strong><span>{relationship.relationship_type}</span><p>{relationship.description}</p><button onClick={() => deleteRelationship(relationship.id)}><Trash2 /></button></div>)}</div>
          </aside>
        </div>

        {relationshipCharacters.length > 0 && <section className="panel relationship-map"><div className="panel-heading"><div><p className="eyebrow">RELATIONSHIP MAPPER</p><h2>Character connections</h2></div></div><div className="relationship-graph">{relationshipCharacters.map((relationship) => <div key={relationship.id} className="relationship-node"><span>{relationship.sourceName}</span><i>{relationship.relationship_type}</i><span>{relationship.targetName}</span></div>)}</div></section>}
      </>}
    </div>
  )
}
